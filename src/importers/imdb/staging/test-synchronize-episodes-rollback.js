
import assert from 'node:assert/strict';

import pool from '../../../db.js';

import {
    createTestTables,
} from './test-helpers/database.js';

import {
    createStagingTables,
    prepareEpisodeStagingTables,
} from './create-tables.js';

import {
    synchronizeStaging,
} from './synchronize.js';

const TABLES = [
    'titles',
    'genres',
    'title_genres',
    'ratings',
    'title_aliases',
    'episodes',
    'episode_ratings',
];

async function addRollbackConstraint(client) {
    await client.query(`
        ALTER TABLE episode_ratings
        ADD CONSTRAINT test_forbidden_episode_rating
        CHECK (average_rating <> 9.9)
    `);

    console.log('Episode rollback test constraint added.');
}

async function seedInitialData(client) {
    await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title
        )
        VALUES (
            'tt_series_a',
            'tvSeries',
            'Original Series'
        )
    `);

    await client.query(`
        INSERT INTO genres (name)
        VALUES ('Drama')
    `);

    await client.query(`
        INSERT INTO title_genres (
            title_id,
            genre_id
        )
        SELECT t.id, g.id
        FROM titles t
        CROSS JOIN genres g
    `);

    await client.query(`
        INSERT INTO ratings (
            title_id,
            source,
            average_rating,
            num_votes
        )
        SELECT id, 'imdb', 8.0, 1000
        FROM titles
    `);

    await client.query(`
        INSERT INTO title_aliases (
            title_id,
            source,
            ordering,
            title,
            region,
            language
        )
        SELECT
            id,
            'imdb',
            1,
            'Original Alias',
            'PL',
            'pl'
        FROM titles
    `);

    await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            primary_title,
            original_title,
            start_year,
            runtime_minutes
        )
        SELECT
            id,
            'tt_episode_a',
            1,
            1,
            'Original Episode',
            'Original Episode',
            2020,
            45
        FROM titles
    `);

    await client.query(`
        INSERT INTO episode_ratings (
            episode_id,
            source,
            average_rating,
            num_votes
        )
        SELECT id, 'imdb', 8.0, 1000
        FROM episodes
    `);

    console.log('Initial rollback test data inserted.');
}

async function seedStagingData(client) {
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        VALUES
            (
                'tt_series_a',
                'tvSeries',
                'Updated Series',
                FALSE
            ),
            (
                'tt_series_b',
                'tvSeries',
                'New Series',
                FALSE
            )
    `);

    await client.query(`
        INSERT INTO staging_title_genres (
            imdb_id,
            genre_name
        )
        VALUES
            ('tt_series_a', 'Crime'),
            ('tt_series_b', 'Drama')
    `);

    await client.query(`
        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt_series_a', 9.0, 2000),
            ('tt_series_b', 8.5, 1500)
    `);

    await client.query(`
        INSERT INTO staging_title_aliases (
            imdb_id,
            ordering,
            title,
            region,
            language
        )
        VALUES
            (
                'tt_series_a',
                1,
                'Updated Alias',
                'PL',
                'pl'
            ),
            (
                'tt_series_b',
                1,
                'New Alias',
                'PL',
                'pl'
            )
    `);

    await client.query(`
        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        VALUES
            ('tt_episode_a', 'tt_series_a', 2, 5),
            ('tt_episode_b', 'tt_series_b', 1, 1)
    `);

    await client.query(`
        INSERT INTO staging_episode_basics (
            imdb_id,
            primary_title,
            original_title,
            start_year,
            runtime_minutes
        )
        VALUES
            (
                'tt_episode_a',
                'Updated Episode',
                'Updated Episode',
                2021,
                55
            ),
            (
                'tt_episode_b',
                'New Episode',
                'New Episode',
                2022,
                50
            )
    `);

    await client.query(`
        INSERT INTO staging_episode_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt_episode_a', 9.9, 2000),
            ('tt_episode_b', 8.5, 1500)
    `);

    console.log('Staging rollback test data inserted.');
}

async function readDatabaseState(client) {
    const state = {};

    for (const table of TABLES) {
        const result = await client.query(`
            SELECT *
            FROM ${table}
            ORDER BY to_jsonb(${table})
        `);

        state[table] = result.rows;
    }

    return state;
}

function verifyRollback(before, after) {
    for (const table of TABLES) {
        assert.deepEqual(
            after[table],
            before[table],
            `Rollback failed for table: ${table}`
        );

        console.log(
            `PASS: ${table} restored to original state.`
        );
    }

    console.log('PASS: All seven tables restored.');
}

async function verifyRecovery(client) {
    await client.query(`
        UPDATE staging_episode_ratings
        SET average_rating = 9.0
        WHERE imdb_id = 'tt_episode_a'
    `);

    console.log('Invalid staging rating corrected.');

    await synchronizeStaging(client, {
        includeEpisodes: true,
    });

    const state = await readDatabaseState(client);

    for (const table of TABLES) {
        assert.equal(
            state[table].length,
            2,
            `Unexpected row count in ${table}`
        );
    }

    const updatedTitle = state.titles.find(
        row => row.imdb_id === 'tt_series_a'
    );

    assert.equal(
        updatedTitle.primary_title,
        'Updated Series'
    );

    const updatedEpisode = state.episodes.find(
        row => row.imdb_id === 'tt_episode_a'
    );

    assert.equal(
        updatedEpisode.primary_title,
        'Updated Episode'
    );

    assert.equal(updatedEpisode.season_number, 2);
    assert.equal(updatedEpisode.episode_number, 5);
    assert.equal(updatedEpisode.runtime_minutes, 55);

    const updatedRating = state.episode_ratings.find(
        row =>
            row.episode_id === updatedEpisode.id &&
            row.source === 'imdb'
    );

    assert.equal(
        Number(updatedRating.average_rating),
        9.0
    );

    assert.equal(updatedRating.num_votes, 2000);

    console.log('PASS: Synchronization recovered after rollback.');
}

async function testRollback() {
    const client = await pool.connect();

    try {
        await createTestTables(client);
        await createStagingTables(client);

        await addRollbackConstraint(client);
        await seedInitialData(client);
        await seedStagingData(client);

        await prepareEpisodeStagingTables(client);

        const before = await readDatabaseState(client);

        console.log(
            'Starting intentionally failing episode synchronization...'
        );

        await assert.rejects(
            () => synchronizeStaging(client, {
                includeEpisodes: true,
            }),
            error => {
                assert.equal(error.code, '23514');

                assert.equal(
                    error.constraint,
                    'test_forbidden_episode_rating'
                );

                return true;
            }
        );

        console.log(
            'PASS: Expected episode rating constraint violation detected.'
        );

        const after = await readDatabaseState(client);

        verifyRollback(before, after);

        await verifyRecovery(client);

        console.log(
            'Episode synchronization rollback test completed successfully.'
        );
    } finally {
        client.release(true);
    }
}

console.time('Episode synchronization rollback test');

try {
    await testRollback();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
} finally {
    console.timeEnd('Episode synchronization rollback test');
    await pool.end();
}
