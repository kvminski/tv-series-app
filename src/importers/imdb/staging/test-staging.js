import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import pool from '../../../db.js';
import { withLock } from '../lock.js';
import { createStagingTables } from './create-tables.js';
import { importBasics } from './import-basics.js';
import { importRatings } from './import-ratings.js';
import { importAliases } from './import-aliases.js';
import { validateStaging } from './validate.js';

try {
    console.time('Staging test');

    await withLock('test-staging', async () => {
        const snapshotPath = await realpath('data/current');

        console.log(`Using IMDb snapshot: ${snapshotPath}`);

        const client = await pool.connect();

        try {
            console.log('Creating staging tables...');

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

            const result = await client.query(`
                SELECT
                    'staging_titles' AS table_name,
                    COUNT(*) AS row_count
                FROM staging_titles

                UNION ALL

                SELECT
                    'staging_title_genres',
                    COUNT(*)
                FROM staging_title_genres

                UNION ALL

                SELECT
                    'staging_ratings',
                    COUNT(*)
                FROM staging_ratings

                UNION ALL

                SELECT
                    'staging_title_aliases',
                    COUNT(*)
                FROM staging_title_aliases
            `);

            console.table(result.rows);

            console.log('Staging test completed successfully.');
        } finally {
            client.release(true);
        }
    });
} catch (error) {
    console.error('Staging test failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('Staging test');
    await pool.end();
}