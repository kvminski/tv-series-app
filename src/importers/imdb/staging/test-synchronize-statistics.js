import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import pool from '../../../db.js';

import {
    verifyTestDatabase,
} from './test-helpers/database.js';

import {
    createStagingTables,
    prepareEpisodeStagingTables,
} from './create-tables.js';

import {
    synchronizeStaging,
} from './synchronize.js';


const MIGRATION_PATH = new URL(
    '../../../../sql/004_add_title_statistics.sql',
    import.meta.url
);

const TABLES = [
    'titles',
    'genres',
    'title_genres',
    'ratings',
    'title_aliases',
    'episodes',
    'episode_ratings'
];

const SYNC_OPTIONS = {
    includeEpisodes: true,
    refreshStatistics: true
};


async function createIsolatedTables(client, schemaName) {
    await client.query(`
        CREATE SCHEMA ${schemaName};
    `);

    await client.query(`
        SET search_path TO ${schemaName}, pg_catalog;
    `);

    for (const table of TABLES) {
        await client.query(`
            CREATE TABLE ${table} (
                LIKE public.${table} INCLUDING ALL
            );
        `);
    }

    await client.query(`
        ALTER TABLE ratings
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE title_genres
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE title_genres
            ADD FOREIGN KEY (genre_id)
            REFERENCES genres(id)
            ON DELETE CASCADE;

        ALTER TABLE title_aliases
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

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


async function createStatisticsView(client) {
    const migration = await readFile(
        MIGRATION_PATH,
        'utf8'
    );

    await client.query(migration);

    console.log('Created isolated materialized view.');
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
            'Series A'
        );

        INSERT INTO genres (name)
        VALUES ('Drama');

        INSERT INTO title_genres (
            title_id,
            genre_id
        )
        SELECT t.id, g.id
        FROM titles t
        CROSS JOIN genres g;

        INSERT INTO ratings (
            title_id,
            source,
            average_rating,
            num_votes
        )
        SELECT id, 'imdb', 8.0, 1000
        FROM titles;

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
            'Series A',
            'US',
            'en'
        FROM titles;

        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            primary_title
        )
        SELECT
            id,
            'tt_episode_a',
            1,
            1,
            'Episode A'
        FROM titles;

        INSERT INTO episode_ratings (
            episode_id,
            source,
            average_rating,
            num_votes
        )
        SELECT id, 'imdb', 8.0, 100
        FROM episodes;

        REFRESH MATERIALIZED VIEW title_statistics;
    `);

    console.log('Initial test data inserted.');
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
                'Series A Updated',
                FALSE
            ),
            (
                'tt_series_b',
                'tvSeries',
                'Series B',
                FALSE
            );

        INSERT INTO staging_title_genres (
            imdb_id,
            genre_name
        )
        VALUES
            ('tt_series_a', 'Crime'),
            ('tt_series_b', 'Drama');

        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt_series_a', 9.0, 2000),
            ('tt_series_b', 8.5, 500);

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
                'Series A Updated',
                'US',
                'en'
            ),
            (
                'tt_series_b',
                1,
                'Series B',
                'US',
                'en'
            );

        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        VALUES
            ('tt_episode_a', 'tt_series_a', 1, 1),
            ('tt_episode_b', 'tt_series_a', 2, 1),
            ('tt_episode_c', 'tt_series_b', 1, 1);

        INSERT INTO staging_episode_basics (
            imdb_id,
            primary_title
        )
        VALUES
            ('tt_episode_a', 'Episode A Updated'),
            ('tt_episode_b', 'Episode B'),
            ('tt_episode_c', 'Episode C');

        INSERT INTO staging_episode_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt_episode_a', 9.0, 200),
            ('tt_episode_b', 10.0, 300),
            ('tt_episode_c', 8.5, 100);
    `);

    console.log('Staging test data inserted.');
}


async function getStatistics(client) {
    const result = await client.query(`
        SELECT
            t.imdb_id,
            s.*
        FROM title_statistics s
        JOIN titles t
            ON t.id = s.title_id
        ORDER BY t.imdb_id;
    `);

    return result.rows;
}


async function getDatabaseState(client) {
    const state = {};

    for (const table of TABLES) {
        const result = await client.query(`
            SELECT *
            FROM ${table}
            ORDER BY to_jsonb(${table})::text;
        `);

        state[table] = result.rows;
    }

    return state;
}


function withoutRefreshTimestamp(rows) {
    return rows.map(({ updated_at, ...rest }) => rest);
}


function assertNumeric(actual, expected) {
    assert.notEqual(actual, null);
    assert.notEqual(actual, undefined);

    assert.equal(Number(actual), expected);
}


async function testSuccessfulSynchronization(client) {
    console.log('\nTS-01: Full synchronization');

    await synchronizeStaging(client, SYNC_OPTIONS);

    const stats = await getStatistics(client);

    assert.equal(stats.length, 2);

    const [seriesA, seriesB] = stats;

    assert.equal(seriesA.imdb_id, 'tt_series_a');
    assertNumeric(seriesA.season_count, 2);
    assertNumeric(seriesA.episode_count, 2);
    assertNumeric(seriesA.rated_episode_count, 2);
    assertNumeric(seriesA.episode_rating_coverage, 100);
    assertNumeric(seriesA.average_episode_rating, 9.5);
    assertNumeric(seriesA.weighted_episode_rating, 9.6);
    assertNumeric(seriesA.total_episode_votes, 500);
    assertNumeric(seriesA.highly_rated_episode_count, 2);

    assert.equal(seriesB.imdb_id, 'tt_series_b');
    assertNumeric(seriesB.season_count, 1);
    assertNumeric(seriesB.episode_count, 1);
    assertNumeric(seriesB.rated_episode_count, 1);
    assertNumeric(seriesB.average_episode_rating, 8.5);
    assertNumeric(seriesB.total_episode_votes, 100);

    console.log('PASS: Existing title statistics updated.');
    console.log('PASS: New title statistics created.');
}


async function testRepeatedSynchronization(client) {
    console.log('\nTS-02: Repeated synchronization');

    const before = await getDatabaseState(client);
    const statsBefore = await getStatistics(client);

    await synchronizeStaging(client, SYNC_OPTIONS);

    const after = await getDatabaseState(client);
    const statsAfter = await getStatistics(client);

    assert.deepEqual(after, before);

    assert.deepEqual(
        withoutRefreshTimestamp(statsAfter),
        withoutRefreshTimestamp(statsBefore)
    );

    console.log('PASS: Source data remains unchanged.');
    console.log('PASS: Statistical values remain unchanged.');
}


async function prepareChangedStagingData(client) {
    await client.query(`
        UPDATE staging_titles
        SET primary_title = 'Series A Changed'
        WHERE imdb_id = 'tt_series_a';

        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        VALUES (
            'tt_series_c',
            'tvSeries',
            'Series C',
            FALSE
        );

        INSERT INTO staging_title_genres (
            imdb_id,
            genre_name
        )
        VALUES ('tt_series_c', 'Mystery');

        UPDATE staging_ratings
        SET
            average_rating = 9.5,
            num_votes = 3000
        WHERE imdb_id = 'tt_series_a';

        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES ('tt_series_c', 9.0, 100);

        UPDATE staging_title_aliases
        SET title = 'Series A Changed'
        WHERE imdb_id = 'tt_series_a';

        INSERT INTO staging_title_aliases (
            imdb_id,
            ordering,
            title,
            region,
            language
        )
        VALUES (
            'tt_series_c',
            1,
            'Series C',
            'US',
            'en'
        );

        UPDATE staging_episode_basics
        SET primary_title = 'Episode A Changed'
        WHERE imdb_id = 'tt_episode_a';

        UPDATE staging_episode_ratings
        SET
            average_rating = 8.0,
            num_votes = 400
        WHERE imdb_id = 'tt_episode_a';

        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        VALUES (
            'tt_episode_d',
            'tt_series_c',
            1,
            1
        );

        INSERT INTO staging_episode_basics (
            imdb_id,
            primary_title
        )
        VALUES (
            'tt_episode_d',
            'Episode D'
        );

        INSERT INTO staging_episode_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES ('tt_episode_d', 9.0, 200);
    `);

    console.log('Prepared changed staging data.');
}


async function testRefreshFailure(client) {
    console.log('\nTS-03: Refresh failure and rollback');

    await prepareChangedStagingData(client);

    const before = await getDatabaseState(client);
    const statsBefore = await getStatistics(client);

    await client.query(`
        ALTER MATERIALIZED VIEW title_statistics
        RENAME TO title_statistics_saved;
    `);

    try {
        await assert.rejects(
            () => synchronizeStaging(client, SYNC_OPTIONS),
            {
                code: '42P01'
            }
        );

        console.log('PASS: Expected refresh failure detected.');

        const after = await getDatabaseState(client);

        for (const table of TABLES) {
            assert.deepEqual(
                after[table],
                before[table],
                `Rollback failed for ${table}.`
            );

            console.log(`PASS: ${table} restored.`);
        }

    } finally {
        await client.query(`
            ALTER MATERIALIZED VIEW title_statistics_saved
            RENAME TO title_statistics;
        `);
    }

    const statsAfter = await getStatistics(client);

    assert.deepEqual(statsAfter, statsBefore);

    console.log('PASS: Previous statistics preserved.');
}


async function testRecovery(client) {
    console.log('\nTS-04: Recovery after refresh failure');

    await synchronizeStaging(client, SYNC_OPTIONS);

    const stats = await getStatistics(client);

    assert.equal(stats.length, 3);

    const seriesA = stats.find(
        row => row.imdb_id === 'tt_series_a'
    );

    const seriesC = stats.find(
        row => row.imdb_id === 'tt_series_c'
    );

    assert.ok(seriesA);
    assert.ok(seriesC);

    assertNumeric(seriesA.episode_count, 2);
    assertNumeric(seriesA.average_episode_rating, 9);
    assertNumeric(seriesA.weighted_episode_rating, 8.8571);
    assertNumeric(seriesA.total_episode_votes, 700);

    assertNumeric(seriesC.episode_count, 1);
    assertNumeric(seriesC.average_episode_rating, 9);
    assertNumeric(seriesC.total_episode_votes, 200);

    console.log('PASS: Synchronization recovered successfully.');
    console.log('PASS: Statistics reflect recovered data.');
}


async function testInvalidConfiguration(client) {
    console.log('\nTS-05: Invalid configuration');

    const before = await getDatabaseState(client);
    const statsBefore = await getStatistics(client);

    await assert.rejects(
        () => synchronizeStaging(client, {
            includeEpisodes: false,
            refreshStatistics: true
        }),
        {
            message:
                'Refreshing title statistics requires episode synchronization.'
        }
    );

    const after = await getDatabaseState(client);
    const statsAfter = await getStatistics(client);

    assert.deepEqual(after, before);
    assert.deepEqual(statsAfter, statsBefore);

    console.log('PASS: Invalid configuration rejected.');
    console.log('PASS: Database state remains unchanged.');
}


async function testSynchronizationStatistics() {
    const client = await pool.connect();

    const schemaName = `test_statistics_sync_${
        randomUUID().replaceAll('-', '')
    }`;

    let cleanupRequired = false;

    try {
        await verifyTestDatabase(client);

        cleanupRequired = true;

        await createIsolatedTables(client, schemaName);
        await createStatisticsView(client);

        await seedInitialData(client);

        await createStagingTables(client);
        await seedStagingData(client);
        await prepareEpisodeStagingTables(client);

        await testSuccessfulSynchronization(client);
        await testRepeatedSynchronization(client);
        await testRefreshFailure(client);
        await testRecovery(client);
        await testInvalidConfiguration(client);

    } finally {
        try {
            if (cleanupRequired) {
                await client.query('ROLLBACK');

                await client.query('RESET search_path');

                await client.query(`
                    DROP SCHEMA IF EXISTS ${schemaName}
                    CASCADE;
                `);

                console.log('\nIsolated test schema removed.');
            }

        } finally {
            client.release(true);
        }
    }
}


console.time('Statistics synchronization tests');

try {
    await testSynchronizationStatistics();

    console.log(
        '\nAll statistics synchronization tests passed.'
    );

} catch (error) {
    console.error(
        '\nStatistics synchronization tests failed:'
    );

    console.error(error);

    process.exitCode = 1;

} finally {
    console.timeEnd('Statistics synchronization tests');

    await pool.end();
}
