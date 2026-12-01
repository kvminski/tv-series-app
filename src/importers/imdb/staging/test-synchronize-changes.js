import assert from 'node:assert/strict';

import pool from '../../../db.js';
import { withLock } from '../lock.js';
import { createStagingTables } from './create-tables.js';
import { synchronizeStaging } from './synchronize.js';
import { createTestTables } from './test-helpers/database.js';

async function insertInitialData(client) {
    await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            start_year,
            is_active
        )
        VALUES
            ('tt0000001', 'tvSeries', 'Test A', 2020, TRUE),
            ('tt0000002', 'tvSeries', 'Test B', 2021, TRUE),
            ('tt0000003', 'tvSeries', 'Test C', 2022, TRUE),
            ('tt0000005', 'tvSeries', 'Test E', 2023, FALSE);

        INSERT INTO genres (name)
        VALUES ('Drama'), ('Comedy');

        INSERT INTO title_genres (
            title_id,
            genre_id
        )
        SELECT t.id, g.id
        FROM titles t
        CROSS JOIN genres g
        WHERE g.name = 'Drama';

        INSERT INTO ratings (
            title_id,
            source,
            average_rating,
            num_votes
        )
        SELECT id, 'imdb', 8.0, 1000
        FROM titles;

        INSERT INTO ratings (
            title_id,
            source,
            average_rating,
            num_votes
        )
        SELECT id, 'other', 7.5, 500
        FROM titles;

        INSERT INTO title_aliases (
            title_id,
            source,
            ordering,
            title,
            region
        )
        SELECT id, 'imdb', 1, primary_title, 'PL'
        FROM titles;

        INSERT INTO title_aliases (
            title_id,
            source,
            ordering,
            title,
            region
        )
        SELECT id, 'other', 1, primary_title, 'PL'
        FROM titles;
    `);

    console.log('Initial test data inserted.');
}

async function insertStagingData(client) {
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult,
            start_year
        )
        VALUES
            ('tt0000001', 'tvSeries', 'Test A', FALSE, 2020),
            ('tt0000002', 'tvSeries', 'Test B Updated', FALSE, 2021),
            ('tt0000004', 'tvSeries', 'Test D', FALSE, 2024),
            ('tt0000005', 'tvSeries', 'Test E', FALSE, 2023);

        INSERT INTO staging_title_genres (
            imdb_id,
            genre_name
        )
        VALUES
            ('tt0000001', 'Drama'),
            ('tt0000002', 'Comedy'),
            ('tt0000004', 'Mystery'),
            ('tt0000005', 'Drama');

        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt0000001', 8.0, 1000),
            ('tt0000002', 9.0, 2000),
            ('tt0000004', 7.5, 500),
            ('tt0000005', 8.0, 1000);

        INSERT INTO staging_title_aliases (
            imdb_id,
            ordering,
            title,
            region
        )
        VALUES
            ('tt0000001', 1, 'Test A', 'PL'),
            ('tt0000002', 1, 'Test B Updated', 'PL'),
            ('tt0000002', 2, 'Test B EN', 'US'),
            ('tt0000004', 1, 'Test D', 'PL'),
            ('tt0000005', 1, 'Test E', 'PL');
    `);

    console.log('Staging test data inserted.');
}

async function loadTitles(client) {
    const result = await client.query(`
        SELECT
            id,
            imdb_id,
            primary_title,
            is_active
        FROM titles
        ORDER BY imdb_id
    `);

    return new Map(
        result.rows.map(row => [row.imdb_id, row])
    );
}

async function verifyTitles(client, before) {
    const after = await loadTitles(client);

    assert.equal(after.size, 5);

    const titleA = after.get('tt0000001');
    const titleB = after.get('tt0000002');
    const titleC = after.get('tt0000003');
    const titleD = after.get('tt0000004');
    const titleE = after.get('tt0000005');

    assert.deepEqual(
        titleA,
        before.get('tt0000001')
    );

    console.log('PASS: Unchanged title preserved.');

    assert.equal(
        titleB.primary_title,
        'Test B Updated'
    );

    assert.equal(titleB.is_active, true);

    console.log('PASS: Existing title updated.');

    assert.equal(titleC.is_active, false);

    console.log('PASS: Missing title deactivated.');

    assert.equal(titleD.primary_title, 'Test D');
    assert.equal(titleD.is_active, true);

    console.log('PASS: New title inserted.');

    assert.equal(titleE.is_active, true);

    console.log('PASS: Inactive title reactivated.');

    for (const [imdbId, title] of before) {
        assert.equal(
            after.get(imdbId).id,
            title.id,
            `Internal ID changed for ${imdbId}.`
        );
    }

    console.log('PASS: Existing internal IDs preserved.');

    console.table([...after.values()]);
}

async function verifyGenres(client) {
    const genres = await client.query(`
        SELECT name
        FROM genres
        ORDER BY name
    `);

    assert.deepEqual(
        genres.rows.map(row => row.name),
        ['Comedy', 'Drama', 'Mystery']
    );

    const result = await client.query(`
        SELECT
            t.imdb_id,
            g.name AS genre
        FROM title_genres tg
        JOIN titles t ON t.id = tg.title_id
        JOIN genres g ON g.id = tg.genre_id
        ORDER BY t.imdb_id, g.name
    `);

    assert.deepEqual(result.rows, [
        {
            imdb_id: 'tt0000001',
            genre: 'Drama',
        },
        {
            imdb_id: 'tt0000002',
            genre: 'Comedy',
        },
        {
            imdb_id: 'tt0000004',
            genre: 'Mystery',
        },
        {
            imdb_id: 'tt0000005',
            genre: 'Drama',
        },
    ]);

    console.log('PASS: Genres synchronized correctly.');
}

async function verifyRatings(client) {
    const result = await client.query(`
        SELECT
            t.imdb_id,
            r.average_rating,
            r.num_votes
        FROM ratings r
        JOIN titles t ON t.id = r.title_id
        WHERE r.source = 'imdb'
        ORDER BY t.imdb_id
    `);

    assert.deepEqual(result.rows, [
        {
            imdb_id: 'tt0000001',
            average_rating: '8.0',
            num_votes: 1000,
        },
        {
            imdb_id: 'tt0000002',
            average_rating: '9.0',
            num_votes: 2000,
        },
        {
            imdb_id: 'tt0000004',
            average_rating: '7.5',
            num_votes: 500,
        },
        {
            imdb_id: 'tt0000005',
            average_rating: '8.0',
            num_votes: 1000,
        },
    ]);

    console.log('PASS: IMDb ratings synchronized correctly.');
}

async function verifyAliases(client) {
    const result = await client.query(`
        SELECT
            t.imdb_id,
            a.ordering,
            a.title,
            a.region
        FROM title_aliases a
        JOIN titles t ON t.id = a.title_id
        WHERE a.source = 'imdb'
        ORDER BY t.imdb_id, a.ordering
    `);

    assert.deepEqual(result.rows, [
        {
            imdb_id: 'tt0000001',
            ordering: 1,
            title: 'Test A',
            region: 'PL',
        },
        {
            imdb_id: 'tt0000002',
            ordering: 1,
            title: 'Test B Updated',
            region: 'PL',
        },
        {
            imdb_id: 'tt0000002',
            ordering: 2,
            title: 'Test B EN',
            region: 'US',
        },
        {
            imdb_id: 'tt0000004',
            ordering: 1,
            title: 'Test D',
            region: 'PL',
        },
        {
            imdb_id: 'tt0000005',
            ordering: 1,
            title: 'Test E',
            region: 'PL',
        },
    ]);

    console.log('PASS: IMDb aliases synchronized correctly.');
}

async function loadOtherSources(client) {
    const ratings = await client.query(`
        SELECT *
        FROM ratings
        WHERE source <> 'imdb'
        ORDER BY title_id, source
    `);

    const aliases = await client.query(`
        SELECT *
        FROM title_aliases
        WHERE source <> 'imdb'
        ORDER BY title_id, source, ordering
    `);

    return {
        ratings: ratings.rows,
        aliases: aliases.rows,
    };
}

try {
    console.time('Synchronization changes test');

    await withLock('test-synchronize-changes', async () => {
        const client = await pool.connect();

        try {
            await createTestTables(client);
            await createStagingTables(client);

            await insertInitialData(client);
            await insertStagingData(client);

            const titlesBefore = await loadTitles(client);

            const otherSourcesBefore =
                await loadOtherSources(client);

            await synchronizeStaging(client);

            await verifyTitles(client, titlesBefore);
            await verifyGenres(client);
            await verifyRatings(client);
            await verifyAliases(client);

            const otherSourcesAfter =
                await loadOtherSources(client);

            assert.deepEqual(
                otherSourcesAfter,
                otherSourcesBefore,
                'Data from other sources changed.'
            );

            console.log('PASS: Other source data preserved.');

            console.log(
                'Synchronization changes test completed successfully.'
            );
        } finally {
            client.release(true);
        }
    });
} catch (error) {
    console.error(
        'Synchronization changes test failed:',
        error
    );

    process.exitCode = 1;
} finally {
    console.timeEnd('Synchronization changes test');

    await pool.end();
}