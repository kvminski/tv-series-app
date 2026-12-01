
import { readTsv } from '../read-tsv.js';
import { toNullableNumber } from '../utils.js';

import { loadTitleIds } from './load-title-ids.js';
import { copyRows } from './copy.js';

const PROGRESS_INTERVAL = 1_000_000;

export async function importEpisodeLinks(client, filePath) {
    console.log('Importing episode links...');

    const titleIds = await loadTitleIds(client);

    console.log(`Loaded ${titleIds.size} staging title IDs.`);

    let processed = 0;
    let matched = 0;
    let unmatched = 0;
    let missingSeason = 0;
    let missingEpisode = 0;

    async function* generateRows() {
        for await (const record of readTsv(filePath)) {
            processed++;

            if (!titleIds.has(record.parentTconst)) {
                unmatched++;
            } else {
                const seasonNumber = toNullableNumber(
                    record.seasonNumber
                );

                const episodeNumber = toNullableNumber(
                    record.episodeNumber
                );

                matched++;

                if (seasonNumber === null) {
                    missingSeason++;
                }

                if (episodeNumber === null) {
                    missingEpisode++;
                }

                yield [
                    record.tconst,
                    record.parentTconst,
                    seasonNumber,
                    episodeNumber,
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
            COPY staging_episode_links (
                imdb_id,
                parent_imdb_id,
                season_number,
                episode_number
            )
            FROM STDIN
            WITH (FORMAT TEXT)
        `,
        generateRows()
    );

    const result = await client.query(`
        SELECT COUNT(*) AS count
        FROM staging_episode_links
    `);

    const staged = Number(result.rows[0].count);

    if (staged !== matched) {
        throw new Error(
            `Episode links count mismatch: ` +
            `expected ${matched}, got ${staged}`
        );
    }

    console.table({
        processed,
        matched,
        unmatched,
        missingSeason,
        missingEpisode,
        staged,
    });

    console.log('Episode links imported successfully.');
}
