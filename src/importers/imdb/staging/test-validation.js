import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import pool from '../../../db.js';
import { withLock } from '../lock.js';
import { createStagingTables } from './create-tables.js';
import { createTestTables } from './test-helpers/database.js';

import {
    validateStaging,
    validateMissingTitles,
    validateSampleTitles,
} from './validate.js';

const SAMPLE_TITLES = [
    'tt0903747',
    'tt0944947',
    'tt7366338',
    'tt11280740',
    'tt0306414',
];

async function withTestDatabase(callback) {
    return withLock('test-validation', async () => {
        const client = await pool.connect();

        try {
            await createTestTables(client);
            await createStagingTables(client);

            return await callback(client);
        } finally {
            client.release(true);
        }
    });
}

async function insertCurrentTitles(
    client,
    count,
    isActive = true
) {
    await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            is_active
        )
        SELECT
            'tt-test-' || number,
            'tvSeries',
            'Test Title ' || number,
            $2::boolean
        FROM generate_series(1, $1::integer) AS number
    `, [count, isActive]);
}

async function insertStagingTitles(client, count) {
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        SELECT
            'tt-test-' || number,
            'tvSeries',
            'Test Title ' || number,
            FALSE
        FROM generate_series(1, $1::integer) AS number
    `, [count]);
}

async function insertSampleTitles(client) {
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        SELECT
            imdb_id,
            'tvSeries',
            'Sample Title ' || imdb_id,
            FALSE
        FROM UNNEST($1::text[]) AS imdb_id
    `, [SAMPLE_TITLES]);

    await client.query(`
        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        SELECT
            imdb_id,
            9.0,
            100000
        FROM UNNEST($1::text[]) AS imdb_id
    `, [SAMPLE_TITLES]);
}

// Full staging validation

test('Validation: empty staging is rejected', async () => {
    await withTestDatabase(async client => {
        await assert.rejects(
            () => validateStaging(client),
            {
                message: 'Insufficient titles: expected at least 300000, got 0',
            }
        );
    });
});

// Missing titles

test('Missing titles: all titles present is accepted', async () => {
    await withTestDatabase(async client => {
        await insertCurrentTitles(client, 100);
        await insertStagingTitles(client, 100);

        await assert.doesNotReject(
            () => validateMissingTitles(client, 100)
        );
    });
});

test('Missing titles: 4% missing is accepted', async () => {
    await withTestDatabase(async client => {
        await insertCurrentTitles(client, 100);
        await insertStagingTitles(client, 96);

        await assert.doesNotReject(
            () => validateMissingTitles(client, 100)
        );
    });
});

test('Missing titles: exactly 5% missing is accepted', async () => {
    await withTestDatabase(async client => {
        await insertCurrentTitles(client, 100);
        await insertStagingTitles(client, 95);

        await assert.doesNotReject(
            () => validateMissingTitles(client, 100)
        );
    });
});

test('Missing titles: 6% missing is rejected', async () => {
    await withTestDatabase(async client => {
        await insertCurrentTitles(client, 100);
        await insertStagingTitles(client, 94);

        await assert.rejects(
            () => validateMissingTitles(client, 100),
            {
                message: 'Too many missing active titles: 6',
            }
        );
    });
});

test('Missing titles: inactive titles are ignored', async () => {
    await withTestDatabase(async client => {
        await insertCurrentTitles(client, 100);
        await insertStagingTitles(client, 90);

        await client.query(`
            UPDATE titles
            SET is_active = FALSE
            WHERE NOT EXISTS (
                SELECT 1
                FROM staging_titles s
                WHERE s.imdb_id = titles.imdb_id
            )
        `);

        await assert.doesNotReject(
            () => validateMissingTitles(client, 90)
        );
    });
});

test('Missing titles: empty current database is accepted', async () => {
    await withTestDatabase(async client => {
        await insertStagingTitles(client, 100);

        await assert.doesNotReject(
            () => validateMissingTitles(client, 0)
        );
    });
});

// Sample titles

test('Sample titles: all titles and ratings are present', async () => {
    await withTestDatabase(async client => {
        await insertSampleTitles(client);

        await assert.doesNotReject(
            () => validateSampleTitles(client)
        );
    });
});

test('Sample titles: missing sample title is rejected', async () => {
    await withTestDatabase(async client => {
        await insertSampleTitles(client);

        const missingId = SAMPLE_TITLES[0];

        await client.query(`
            DELETE FROM staging_ratings
            WHERE imdb_id = $1
        `, [missingId]);

        await client.query(`
            DELETE FROM staging_titles
            WHERE imdb_id = $1
        `, [missingId]);

        await assert.rejects(
            () => validateSampleTitles(client),
            {
                message: `Missing sample title: ${missingId}`,
            }
        );
    });
});

test('Sample titles: missing sample rating is rejected', async () => {
    await withTestDatabase(async client => {
        await insertSampleTitles(client);

        const missingId = SAMPLE_TITLES[0];

        await client.query(`
            DELETE FROM staging_ratings
            WHERE imdb_id = $1
        `, [missingId]);

        await assert.rejects(
            () => validateSampleTitles(client),
            {
                message: `Missing sample rating: ${missingId}`,
            }
        );
    });
});

after(async () => {
    await pool.end();
});