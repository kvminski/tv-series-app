import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import pool from '../../db.js';

import {
    createStagingTables,
    prepareEpisodeStagingTables,
} from './staging/create-tables.js';

import { importBasics } from './staging/import-basics.js';
import { importRatings } from './staging/import-ratings.js';
import { importAliases } from './staging/import-aliases.js';

import { importEpisodeLinks } from './staging/import-episode-links.js';
import { importEpisodeBasics } from './staging/import-episode-basics.js';
import { importEpisodeRatings } from './staging/import-episode-ratings.js';

import { validateStaging } from './staging/validate.js';
import { validateEpisodeStaging } from './staging/validate-episodes.js';

import { synchronizeStaging } from './staging/synchronize.js';

export async function importDatasets() {
    const snapshotPath = await realpath('data/current');

    console.log(`Using IMDb snapshot: ${snapshotPath}`);

    const client = await pool.connect();

    try {
        const database = await client.query(`
            SELECT current_database() AS database_name
        `);

        console.log(
            `Target database: ${database.rows[0].database_name}`
        );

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

        console.log('Importing IMDb episode links into staging...');

        await importEpisodeLinks(
            client,
            join(snapshotPath, 'title.episode.tsv.gz')
        );

        console.log('Importing IMDb episode basics into staging...');

        await importEpisodeBasics(
            client,
            join(snapshotPath, 'title.basics.tsv.gz')
        );

        console.log('Importing IMDb episode ratings into staging...');

        await importEpisodeRatings(
            client,
            join(snapshotPath, 'title.ratings.tsv.gz')
        );

        await prepareEpisodeStagingTables(client);

        await validateStaging(client);
        await validateEpisodeStaging(client);

        await synchronizeStaging(client, {
            includeEpisodes: true,
            refreshStatistics: true,
            refreshRankings: true,
        });

        console.log('IMDb import completed successfully.');
    } finally {
        client.release(true);
    }
}
