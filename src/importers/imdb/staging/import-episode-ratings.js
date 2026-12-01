
import { readTsv } from '../read-tsv.js';

import { copyRows } from './copy.js';

const PROGRESS_INTERVAL = 500_000;

export async function importEpisodeRatings(client, filePath) {
    console.log('Importing episode rating candidates...');

    let processed = 0;

    async function* generateRows() {
        for await (const record of readTsv(filePath)) {
            processed++;

            const averageRating = Number(
                record.averageRating
            );

            const numVotes = Number(
                record.numVotes
            );

            yield [
                record.tconst,
                averageRating,
                numVotes,
            ];

            if (processed % PROGRESS_INTERVAL === 0) {
                console.log(
                    `Processed: ${processed.toLocaleString('en-US')}`
                );
            }
        }
    }

    await copyRows(
        client,
        `
            COPY staging_episode_ratings (
                imdb_id,
                average_rating,
                num_votes
            )
            FROM STDIN
            WITH (FORMAT TEXT)
        `,
        generateRows()
    );

    const result = await client.query(`
        SELECT COUNT(*) AS count
        FROM staging_episode_ratings
    `);

    const staged = Number(result.rows[0].count);

    if (staged !== processed) {
        throw new Error(
            `Episode ratings count mismatch: ` +
            `expected ${processed}, got ${staged}`
        );
    }

    console.table({
        processed,
        staged,
    });

    console.log(
        'Episode rating candidates imported successfully.'
    );
}
