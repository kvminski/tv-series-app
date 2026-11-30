import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import pool from '../../db.js';
import { importBasics } from './import-basics.js';
import { importRatings } from './import-ratings.js';
import { importAliases } from './import-aliases.js';
import { withLock } from './lock.js';

try {
    console.time('IMDb import');

    await withLock('import', async () => {
        const snapshotPath = await realpath('data/current');

        console.log(`Using IMDb snapshot: ${snapshotPath}`);

        console.log('Importing IMDb basics...');
        await importBasics(
            join(snapshotPath, 'title.basics.tsv.gz')
        );

        console.log('Importing IMDb ratings...');
        await importRatings(
            join(snapshotPath, 'title.ratings.tsv.gz')
        );

        console.log('Importing IMDb aliases...');
        await importAliases(
            join(snapshotPath, 'title.akas.tsv.gz')
        );

        console.log('IMDb import completed successfully.');
    });
} catch (error) {
    console.error('IMDb import failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb import');
    await pool.end();
}