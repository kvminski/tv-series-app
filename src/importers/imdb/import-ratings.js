import pool from '../../db.js';
import { readTsv } from './read-tsv.js';

const BATCH_SIZE = 1000;

async function loadTitleIds() {
    const result = await pool.query(`
        SELECT id, imdb_id
        FROM titles
    `);

    return new Map(
        result.rows.map(row => [row.imdb_id, row.id])
    );
}

async function saveRatings(batch) {
    const titleIds = [];
    const averageRatings = [];
    const numVotes = [];

    for (const rating of batch) {
        titleIds.push(rating.titleId);
        averageRatings.push(rating.averageRating);
        numVotes.push(rating.numVotes);
    }

    await pool.query(`
        INSERT INTO ratings (
            title_id,
            source,
            average_rating,
            num_votes
        )
        SELECT
            title_id,
            'imdb',
            average_rating,
            num_votes
        FROM UNNEST(
            $1::bigint[],
            $2::numeric[],
            $3::integer[]
        ) AS data(title_id, average_rating, num_votes)
        ON CONFLICT (title_id, source) DO UPDATE SET
            average_rating = EXCLUDED.average_rating,
            num_votes = EXCLUDED.num_votes,
            updated_at = NOW()
    `, [titleIds, averageRatings, numVotes]);
}

export async function importRatings(filePath) {
    const titleIds = await loadTitleIds();

    console.log(`Known titles: ${titleIds.size}`);

    let batch = [];
    let processed = 0;
    let matched = 0;
    let saved = 0;

    for await (const record of readTsv(filePath)) {
        processed++;

        const titleId = titleIds.get(record.tconst);

        if (titleId === undefined) {
            continue;
        }

        batch.push({
            titleId,
            averageRating: Number(record.averageRating),
            numVotes: Number(record.numVotes),
        });

        matched++;

        if (batch.length >= BATCH_SIZE) {
            await saveRatings(batch);

            saved += batch.length;
            batch = [];

            console.log(`Saved ${saved} ratings`);
        }
    }

    if (batch.length > 0) {
        await saveRatings(batch);

        saved += batch.length;

        console.log(`Saved ${saved} ratings`);
    }

    console.log(`Processed records: ${processed}`);
    console.log(`Matched ratings: ${matched}`);
    console.log(`Saved ratings: ${saved}`);
}