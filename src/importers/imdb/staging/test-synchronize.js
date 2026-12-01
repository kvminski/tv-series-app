import assert from 'node:assert/strict';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import pool from '../../../db.js';
import { withLock } from '../lock.js';

import { createStagingTables } from './create-tables.js';
import { importBasics } from './import-basics.js';
import { importRatings } from './import-ratings.js';
import { importAliases } from './import-aliases.js';
import { validateStaging } from './validate.js';
import { synchronizeStaging } from './synchronize.js';

import {
    verifyTestDatabase,
} from './test-helpers/database.js';

async function getDatabaseState(client) {
    const result = await client.query(`
        SELECT
            (
                SELECT COUNT(*)
                FROM titles
            ) AS titles,
            (
                SELECT COUNT(*)
                FROM genres
            ) AS genres,
            (
                SELECT COUNT(*)
                FROM title_genres
            ) AS title_genres,
            (
                SELECT COUNT(*)
                FROM ratings
            ) AS ratings,
            (
                SELECT COUNT(*)
                FROM title_aliases
            ) AS aliases,
            (
                SELECT COUNT(*)
                FROM titles
                WHERE is_active = TRUE
            ) AS active_titles,
            (
                SELECT COUNT(*)
                FROM titles
                WHERE is_active = FALSE
            ) AS inactive_titles
    `);

    return result.rows[0];
}

try {
    console.time('Synchronization test');

    await withLock('test-synchronize', async () => {
        const client = await pool.connect();

        try {
            await verifyTestDatabase(client);

            console.log('Verified test database.');

            const before = await getDatabaseState(client);

            console.log('Database state before synchronization:');
            console.table(before);

            const snapshotPath = await realpath('data/current');

            console.log(`Using IMDb snapshot: ${snapshotPath}`);

            await createStagingTables(client);

            console.log('Importing IMDb basics into staging...');

            await importBasics(
                client,
                join(snapshotPath, 'title.basics.tsv.gz')
            );

            console.log('Importing IMDb ratings into staging...');

            await importRatings(
                client,
                join(snapshotPath, 'title.ratings.tsv.gz')
            );

            console.log('Importing IMDb aliases into staging...');

            await importAliases(
                client,
                join(snapshotPath, 'title.akas.tsv.gz')
            );

            await validateStaging(client);

            console.time('Database synchronization');

            try {
                await synchronizeStaging(client);
            } finally {
                console.timeEnd('Database synchronization');
            }

            const after = await getDatabaseState(client);

            console.log('Database state after synchronization:');
            console.table(after);

            assert.deepEqual(
                after,
                before,
                'Database counts changed unexpectedly.'
            );

            console.log('PASS: Database counts remained unchanged.');
            console.log('Synchronization test completed successfully.');
        } finally {
            client.release(true);
        }
    });
} catch (error) {
    console.error('Synchronization test failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('Synchronization test');

    await pool.end();
}