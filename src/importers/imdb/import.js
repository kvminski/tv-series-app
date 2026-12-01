import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import pool from '../../db.js';

import { createStagingTables } from './staging/create-tables.js';
import { importBasics } from './staging/import-basics.js';
import { importRatings } from './staging/import-ratings.js';
import { importAliases } from './staging/import-aliases.js';
import { validateStaging } from './staging/validate.js';
import { synchronizeStaging } from './staging/synchronize.js';

export async function importDatasets() {
    const snapshotPath = await realpath('data/current');

    console.log(`Using IMDb snapshot: ${snapshotPath}`);

    const client = await pool.connect();

    try {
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

        await synchronizeStaging(client);

        console.log('IMDb import completed successfully.');
    } finally {
        client.release(true);
    }
}