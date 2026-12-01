
import { readTsv } from '../read-tsv.js';

import {
    toNullableString,
    toNullableNumber,
} from '../utils.js';

import { copyRows } from './copy.js';

const PROGRESS_INTERVAL = 1_000_000;

export async function importEpisodeBasics(client, filePath) {
    console.log('Importing episode basics...');

    let processed = 0;
    let matched = 0;
    let skipped = 0;

    let missingPrimaryTitle = 0;
    let missingOriginalTitle = 0;
    let missingStartYear = 0;
    let missingRuntime = 0;

    async function* generateRows() {
        for await (const record of readTsv(filePath)) {
            processed++;

            if (record.titleType !== 'tvEpisode') {
                skipped++;
            } else {
                const primaryTitle = toNullableString(
                    record.primaryTitle
                );

                const originalTitle = toNullableString(
                    record.originalTitle
                );

                const startYear = toNullableNumber(
                    record.startYear
                );

                const runtimeMinutes = toNullableNumber(
                    record.runtimeMinutes
                );

                matched++;

                if (primaryTitle === null) {
                    missingPrimaryTitle++;
                }

                if (originalTitle === null) {
                    missingOriginalTitle++;
                }

                if (startYear === null) {
                    missingStartYear++;
                }

                if (runtimeMinutes === null) {
                    missingRuntime++;
                }

                yield [
                    record.tconst,
                    primaryTitle,
                    originalTitle,
                    startYear,
                    runtimeMinutes,
                ];
            }

            if (processed % PROGRESS_INTERVAL === 0) {
                console.log(
                    `Processed: ${processed.toLocaleString('en-US')}, ` +
                    `matched: ${matched.toLocaleString('en-US')}`
                );
            }
        }
    }

    await copyRows(
        client,
        `
            COPY staging_episode_basics (
                imdb_id,
                primary_title,
                original_title,
                start_year,
                runtime_minutes
            )
            FROM STDIN
            WITH (FORMAT TEXT)
        `,
        generateRows()
    );

    const result = await client.query(`
        SELECT COUNT(*) AS count
        FROM staging_episode_basics
    `);

    const staged = Number(result.rows[0].count);

    if (staged !== matched) {
        throw new Error(
            `Episode basics count mismatch: ` +
            `expected ${matched}, got ${staged}`
        );
    }

    console.table({
        processed,
        matched,
        skipped,
        missingPrimaryTitle,
        missingOriginalTitle,
        missingStartYear,
        missingRuntime,
        staged,
    });

    console.log('Episode basics imported successfully.');
}
