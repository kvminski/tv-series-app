import { readTsv } from '../read-tsv.js';
import { loadTitleIds } from './load-title-ids.js';

const BATCH_SIZE = 1000;

async function saveRatings(client, batch) {
    const imdbIds = batch.map(rating => rating.imdbId);
    const averageRatings = batch.map(rating => rating.averageRating);
    const numVotes = batch.map(rating => rating.numVotes);

    await client.query(`
        INSERT INTO staging_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        SELECT *
        FROM UNNEST(
            $1::text[],
            $2::numeric[],
            $3::integer[]
        )
    `, [
        imdbIds,
        averageRatings,
        numVotes,
    ]);
}

export async function importRatings(client, filePath) {
    const titleIds = await loadTitleIds(client);

    let processed = 0;
    let matched = 0;
    let staged = 0;

    let batch = [];

    for await (const record of readTsv(filePath)) {
        processed++;

        if (!titleIds.has(record.tconst)) {
            continue;
        }

        matched++;

        batch.push({
            imdbId: record.tconst,
            averageRating: Number(record.averageRating),
            numVotes: Number(record.numVotes),
        });

        if (batch.length >= BATCH_SIZE) {
            await saveRatings(client, batch);

            staged += batch.length;

            console.log(`Staged ${staged} ratings`);

            batch = [];
        }
    }

    if (batch.length > 0) {
        await saveRatings(client, batch);

        staged += batch.length;
    }

    console.log('IMDb ratings staging completed.');
    console.log(`Processed: ${processed}`);
    console.log(`Matched: ${matched}`);
    console.log(`Staged: ${staged}`);
}