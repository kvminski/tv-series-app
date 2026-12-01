import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import pool from '../db.js';

import {
    verifyTestDatabase
} from '../importers/imdb/staging/test-helpers/database.js';


const MIGRATION_PATH = new URL(
    '../../sql/004_add_title_statistics.sql',
    import.meta.url
);


async function createTestSchema(client) {
    const schemaName = `test_statistics_${
        randomUUID().replaceAll('-', '')
    }`;

    await client.query(`
        CREATE SCHEMA ${schemaName};

        SET LOCAL search_path TO ${schemaName}, public;

        CREATE TABLE titles (
            LIKE public.titles INCLUDING ALL
        );

        CREATE TABLE episodes (
            LIKE public.episodes INCLUDING ALL
        );

        CREATE TABLE episode_ratings (
            LIKE public.episode_ratings INCLUDING ALL
        );

        ALTER TABLE episodes
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE episode_ratings
            ADD FOREIGN KEY (episode_id)
            REFERENCES episodes(id)
            ON DELETE CASCADE;
    `);

    console.log(`Created isolated schema: ${schemaName}`);
}


async function createMaterializedView(client) {
    const migration = await readFile(
        MIGRATION_PATH,
        'utf8'
    );

    await client.query(migration);

    console.log('Created title_statistics materialized view.');
}


async function insertTitle(
    client,
    imdbId,
    title,
    isActive = true
) {
    const result = await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            is_active
        )
        VALUES ($1, 'tvSeries', $2, $3)
        RETURNING id;
    `, [
        imdbId,
        title,
        isActive
    ]);

    return result.rows[0].id;
}


async function insertEpisode(
    client,
    titleId,
    imdbId,
    seasonNumber,
    episodeNumber,
    isActive = true
) {
    const result = await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            is_active
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id;
    `, [
        titleId,
        imdbId,
        seasonNumber,
        episodeNumber,
        isActive
    ]);

    return result.rows[0].id;
}


async function insertRating(
    client,
    episodeId,
    rating,
    votes,
    source = 'imdb'
) {
    await client.query(`
        INSERT INTO episode_ratings (
            episode_id,
            source,
            average_rating,
            num_votes
        )
        VALUES ($1, $2, $3, $4);
    `, [
        episodeId,
        source,
        rating,
        votes
    ]);
}


async function seedTestData(client) {
    const emptyTitle = await insertTitle(
        client,
        'tt9000001',
        'Empty Series'
    );

    const unratedTitle = await insertTitle(
        client,
        'tt9000002',
        'Unrated Series'
    );

    const mixedTitle = await insertTitle(
        client,
        'tt9000003',
        'Mixed Series'
    );

    const inactiveTitle = await insertTitle(
        client,
        'tt9000004',
        'Inactive Series',
        false
    );

    const singleTitle = await insertTitle(
        client,
        'tt9000005',
        'Single Episode Series'
    );

    const zeroVotesTitle = await insertTitle(
        client,
        'tt9000006',
        'Zero Votes Series'
    );


    await insertEpisode(
        client,
        unratedTitle,
        'tt9100001',
        1,
        1
    );

    await insertEpisode(
        client,
        unratedTitle,
        'tt9100002',
        1,
        2
    );


    const episodeA = await insertEpisode(
        client,
        mixedTitle,
        'tt9200001',
        1,
        1
    );

    const episodeB = await insertEpisode(
        client,
        mixedTitle,
        'tt9200002',
        1,
        2
    );

    const episodeC = await insertEpisode(
        client,
        mixedTitle,
        'tt9200003',
        2,
        1
    );

    await insertEpisode(
        client,
        mixedTitle,
        'tt9200004',
        null,
        null
    );

    await insertEpisode(
        client,
        mixedTitle,
        'tt9200005',
        0,
        1
    );

    const inactiveEpisode = await insertEpisode(
        client,
        mixedTitle,
        'tt9200006',
        3,
        1,
        false
    );


    await insertRating(client, episodeA, 8.0, 100);
    await insertRating(client, episodeB, 9.0, 300);
    await insertRating(client, episodeC, 10.0, 600);

    await insertRating(
        client,
        inactiveEpisode,
        1.0,
        10000
    );

    await insertRating(
        client,
        episodeA,
        2.0,
        50000,
        'other_source'
    );


    const inactiveTitleEpisode = await insertEpisode(
        client,
        inactiveTitle,
        'tt9300001',
        1,
        1
    );

    await insertRating(
        client,
        inactiveTitleEpisode,
        10.0,
        1000
    );


    const singleEpisode = await insertEpisode(
        client,
        singleTitle,
        'tt9400001',
        1,
        1
    );

    await insertRating(
        client,
        singleEpisode,
        7.5,
        50
    );


    const zeroVotesEpisode = await insertEpisode(
        client,
        zeroVotesTitle,
        'tt9500001',
        1,
        1
    );

    await insertRating(
        client,
        zeroVotesEpisode,
        8.0,
        0
    );


    console.log('Inserted synthetic test data.');

    return {
        emptyTitle,
        unratedTitle,
        mixedTitle,
        inactiveTitle,
        singleTitle,
        zeroVotesTitle,
        episodeA
    };
}


async function refreshStatistics(client) {
    await client.query(`
        REFRESH MATERIALIZED VIEW title_statistics;
    `);
}


async function getStatistics(client, titleId) {
    const result = await client.query(`
        SELECT *
        FROM title_statistics
        WHERE title_id = $1;
    `, [titleId]);

    assert.ok(
        result.rows.length <= 1,
        'Expected at most one statistics row per title.'
    );

    return result.rows[0] ?? null;
}


function assertNumeric(actual, expected) {
    assert.notEqual(actual, null);
    assert.notEqual(actual, undefined);

    assert.equal(
        Number(actual),
        expected
    );
}


function assertMissingRatings(stats) {
    const nullableFields = [
        'average_episode_rating',
        'weighted_episode_rating',
        'min_episode_rating',
        'max_episode_rating',
        'episode_rating_stddev'
    ];

    for (const field of nullableFields) {
        assert.equal(
            stats[field],
            null,
            `Expected ${field} to be NULL.`
        );
    }

    assertNumeric(stats.rated_episode_count, 0);
    assertNumeric(stats.total_episode_votes, 0);
    assertNumeric(stats.highly_rated_episode_count, 0);
}


async function testEmptyTitle(client, ids) {
    const stats = await getStatistics(
        client,
        ids.emptyTitle
    );

    assert.ok(stats);

    assertNumeric(stats.season_count, 0);
    assertNumeric(stats.episode_count, 0);
    assertNumeric(stats.unnumbered_episode_count, 0);

    assert.equal(
        stats.episode_rating_coverage,
        null
    );

    assertMissingRatings(stats);

    console.log('PASS: title without episodes');
}


async function testUnratedTitle(client, ids) {
    const stats = await getStatistics(
        client,
        ids.unratedTitle
    );

    assert.ok(stats);

    assertNumeric(stats.season_count, 1);
    assertNumeric(stats.episode_count, 2);
    assertNumeric(stats.unnumbered_episode_count, 0);
    assertNumeric(stats.episode_rating_coverage, 0);

    assertMissingRatings(stats);

    console.log('PASS: title without episode ratings');
}


async function testMixedTitle(client, ids) {
    const stats = await getStatistics(
        client,
        ids.mixedTitle
    );

    assert.ok(stats);

    assertNumeric(stats.season_count, 2);
    assertNumeric(stats.episode_count, 5);
    assertNumeric(stats.unnumbered_episode_count, 1);
    assertNumeric(stats.rated_episode_count, 3);

    assertNumeric(stats.episode_rating_coverage, 60);

    assertNumeric(stats.average_episode_rating, 9);
    assertNumeric(stats.weighted_episode_rating, 9.5);

    assertNumeric(stats.min_episode_rating, 8);
    assertNumeric(stats.max_episode_rating, 10);

    assertNumeric(stats.episode_rating_stddev, 0.8165);

    assertNumeric(stats.total_episode_votes, 1000);
    assertNumeric(stats.highly_rated_episode_count, 2);

    assert.ok(stats.updated_at instanceof Date);

    console.log('PASS: distinct season counting');
    console.log('PASS: partially rated episodes');
    console.log('PASS: unnumbered episodes');
    console.log('PASS: season zero excluded');
    console.log('PASS: inactive episodes excluded');
    console.log('PASS: non-IMDb ratings excluded');
    console.log('PASS: arithmetic and weighted averages');
    console.log('PASS: minimum and maximum ratings');
    console.log('PASS: population standard deviation');
    console.log('PASS: total votes and highly rated episodes');
}


async function testInactiveTitle(client, ids) {
    const stats = await getStatistics(
        client,
        ids.inactiveTitle
    );

    assert.equal(stats, null);

    console.log('PASS: inactive title excluded');
}


async function testSingleEpisode(client, ids) {
    const stats = await getStatistics(
        client,
        ids.singleTitle
    );

    assert.ok(stats);

    assertNumeric(stats.season_count, 1);
    assertNumeric(stats.episode_count, 1);
    assertNumeric(stats.rated_episode_count, 1);
    assertNumeric(stats.episode_rating_coverage, 100);

    assertNumeric(stats.average_episode_rating, 7.5);
    assertNumeric(stats.weighted_episode_rating, 7.5);
    assertNumeric(stats.episode_rating_stddev, 0);

    console.log('PASS: single rated episode');
}


async function testZeroVotes(client, ids) {
    const stats = await getStatistics(
        client,
        ids.zeroVotesTitle
    );

    assert.ok(stats);

    assertNumeric(stats.rated_episode_count, 1);
    assertNumeric(stats.average_episode_rating, 8);
    assertNumeric(stats.total_episode_votes, 0);

    assert.equal(
        stats.weighted_episode_rating,
        null
    );

    console.log('PASS: zero votes without division by zero');
}


async function testRefresh(client, ids) {
    const before = await getStatistics(
        client,
        ids.mixedTitle
    );

    await client.query(`
        UPDATE episode_ratings
        SET average_rating = 10.0
        WHERE episode_id = $1
            AND source = 'imdb';
    `, [ids.episodeA]);

    const beforeRefresh = await getStatistics(
        client,
        ids.mixedTitle
    );

    assert.deepEqual(beforeRefresh, before);

    console.log('PASS: materialized data remains unchanged before refresh');

    await refreshStatistics(client);

    const after = await getStatistics(
        client,
        ids.mixedTitle
    );

    assertNumeric(after.average_episode_rating, 9.6667);
    assertNumeric(after.weighted_episode_rating, 9.7);
    assertNumeric(after.min_episode_rating, 9);
    assertNumeric(after.max_episode_rating, 10);
    assertNumeric(after.highly_rated_episode_count, 3);

    console.log('PASS: statistics updated after refresh');
}


async function testRollback(client, ids) {
    const before = await getStatistics(
        client,
        ids.mixedTitle
    );

    await client.query('SAVEPOINT statistics_rollback');

    await client.query(`
        UPDATE episodes
        SET is_active = FALSE
        WHERE title_id = $1;
    `, [ids.mixedTitle]);

    await refreshStatistics(client);

    const changed = await getStatistics(
        client,
        ids.mixedTitle
    );

    assertNumeric(changed.episode_count, 0);
    assertNumeric(changed.rated_episode_count, 0);

    assert.equal(
        changed.average_episode_rating,
        null
    );

    await client.query(`
        ROLLBACK TO SAVEPOINT statistics_rollback;
    `);

    const restored = await getStatistics(
        client,
        ids.mixedTitle
    );

    assert.deepEqual(restored, before);

    const result = await client.query(`
        SELECT COUNT(*) AS count
        FROM episodes
        WHERE title_id = $1
            AND is_active = TRUE;
    `, [ids.mixedTitle]);

    assertNumeric(result.rows[0].count, 5);

    await client.query(`
        RELEASE SAVEPOINT statistics_rollback;
    `);

    console.log('PASS: rollback restores materialized statistics');
    console.log('PASS: rollback restores source data');
}


async function testTitleStatistics() {
    const client = await pool.connect();

    try {
        await verifyTestDatabase(client);

        await client.query('BEGIN');

        try {
            await createTestSchema(client);
            await createMaterializedView(client);

            const ids = await seedTestData(client);

            await refreshStatistics(client);

            const result = await client.query(`
                SELECT COUNT(*) AS count
                FROM title_statistics;
            `);

            assertNumeric(result.rows[0].count, 5);

            console.log('PASS: one statistics row per active title');

            await testEmptyTitle(client, ids);
            await testUnratedTitle(client, ids);
            await testMixedTitle(client, ids);
            await testInactiveTitle(client, ids);
            await testSingleEpisode(client, ids);
            await testZeroVotes(client, ids);
            await testRefresh(client, ids);
            await testRollback(client, ids);

        } finally {
            await client.query('ROLLBACK');

            console.log('Rolled back isolated test schema.');
        }

    } finally {
        client.release(true);
    }
}


console.time('Title statistics tests');

try {
    await testTitleStatistics();

    console.log('\nAll title statistics tests passed.');

} catch (error) {
    console.error('\nTitle statistics tests failed:');
    console.error(error);

    process.exitCode = 1;

} finally {
    console.timeEnd('Title statistics tests');

    await pool.end();
}
