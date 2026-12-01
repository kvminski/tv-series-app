import assert from 'node:assert/strict';

import pool from '../../../db.js';
import { withLock } from '../lock.js';
import { createStagingTables } from './create-tables.js';
import { synchronizeStaging } from './synchronize.js';
import { createTestTables } from './test-helpers/database.js';

async function addRollbackConstraint(client) {
    await client.query(`
        ALTER TABLE title_aliases
        ADD CONSTRAINT test_forbidden_alias
        CHECK (title <> 'FORBIDDEN_ALIAS')
    `);

    console.log('Rollback test constraint added.');
}

async function insertInitialData(client) {
    await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            start_year
        )
        VALUES (
            'tt0000001',
            'tvSeries',
            'Original Title',
            2020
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
            region
        )
        SELECT id, 'imdb', 1, 'Original Alias', 'PL'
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
            (
                'tt0000001',
                'tvSeries',
                'Updated Title',
                FALSE,
                2020
            ),
            (
                'tt0000002',
                'tvSeries',
                'New Title',
                FALSE,
                2024
            );

        INSERT INTO staging_title_genres (
            imdb_id,
            genre_name
        )
        VALUES
            ('tt0000001', 'Comedy'),
            ('tt0000002', 'Comedy');

        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt0000001', 9.0, 2000),
            ('tt0000002', 7.5, 500);

        INSERT INTO staging_title_aliases (
            imdb_id,
            ordering,
            title,
            region
        )
        VALUES
            ('tt0000001', 1, 'Updated Alias', 'PL'),
            ('tt0000002', 1, 'FORBIDDEN_ALIAS', 'PL');
    `);

    console.log('Staging test data inserted.');
}

async function getDatabaseState(client) {
    const titles = await client.query(`
        SELECT *
        FROM titles
        ORDER BY id
    `);

    const genres = await client.query(`
        SELECT *
        FROM genres
        ORDER BY id
    `);

    const titleGenres = await client.query(`
        SELECT *
        FROM title_genres
        ORDER BY title_id, genre_id
    `);

    const ratings = await client.query(`
        SELECT *
        FROM ratings
        ORDER BY title_id, source
    `);

    const aliases = await client.query(`
        SELECT *
        FROM title_aliases
        ORDER BY id
    `);

    return {
        titles: titles.rows,
        genres: genres.rows,
        titleGenres: titleGenres.rows,
        ratings: ratings.rows,
        aliases: aliases.rows,
    };
}

function verifyDatabaseState(before, after) {
    for (const tableName of Object.keys(before)) {
        assert.deepEqual(
            after[tableName],
            before[tableName],
            `Table ${tableName} changed after rollback.`
        );

        console.log(
            `PASS: ${tableName} restored to original state.`
        );
    }
}

try {
    console.time('Synchronization rollback test');

    await withLock('test-synchronize-rollback', async () => {
        const client = await pool.connect();

        try {
            await createTestTables(client);
            await addRollbackConstraint(client);
            await createStagingTables(client);

            await insertInitialData(client);
            await insertStagingData(client);

            const before = await getDatabaseState(client);

            console.log(
                'Starting intentionally failing synchronization...'
            );

            await assert.rejects(
                () => synchronizeStaging(client),
                {
                    code: '23514',
                    constraint: 'test_forbidden_alias',
                }
            );

            console.log(
                'PASS: Expected constraint violation detected.'
            );

            const after = await getDatabaseState(client);

            verifyDatabaseState(before, after);

            console.log(
                'PASS: All database changes rolled back.'
            );

            console.log(
                'Synchronization rollback test completed successfully.'
            );
        } finally {
            client.release(true);
        }
    });
} catch (error) {
    console.error(
        'Synchronization rollback test failed:',
        error
    );

    process.exitCode = 1;
} finally {
    console.timeEnd('Synchronization rollback test');

    await pool.end();
}