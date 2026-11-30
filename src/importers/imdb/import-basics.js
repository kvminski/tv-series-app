import pool from '../../db.js';
import { readTsv } from './read-tsv.js';
import {
    toNullableString,
    toNullableNumber,
    toNullableBoolean,
    toArray,
} from './utils.js';

const TITLE_TYPES = new Set([
    'tvSeries',
    'tvMiniSeries',
]);

const BATCH_SIZE = 1000;

function normalizeTitle(record) {
    return {
        imdbId: record.tconst,
        titleType: record.titleType,
        primaryTitle: record.primaryTitle,
        originalTitle: toNullableString(record.originalTitle),
        isAdult: toNullableBoolean(record.isAdult),
        startYear: toNullableNumber(record.startYear),
        endYear: toNullableNumber(record.endYear),
        runtimeMinutes: toNullableNumber(record.runtimeMinutes),
        genres: toArray(record.genres),
    };
}

async function saveTitles(client, batch) {
    const values = [];

    const placeholders = batch.map((title, index) => {
        const offset = index * 8;

        values.push(
            title.imdbId,
            title.titleType,
            title.primaryTitle,
            title.originalTitle,
            title.isAdult,
            title.startYear,
            title.endYear,
            title.runtimeMinutes
        );

        return `(
            $${offset + 1},
            $${offset + 2},
            $${offset + 3},
            $${offset + 4},
            $${offset + 5},
            $${offset + 6},
            $${offset + 7},
            $${offset + 8}
        )`;
    });

    const result = await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            original_title,
            is_adult,
            start_year,
            end_year,
            runtime_minutes
        )
        VALUES ${placeholders.join(',')}
        ON CONFLICT (imdb_id) DO UPDATE SET
            title_type = EXCLUDED.title_type,
            primary_title = EXCLUDED.primary_title,
            original_title = EXCLUDED.original_title,
            is_adult = EXCLUDED.is_adult,
            start_year = EXCLUDED.start_year,
            end_year = EXCLUDED.end_year,
            runtime_minutes = EXCLUDED.runtime_minutes
            RETURNING id, imdb_id
    `, values);

    return result.rows;
}

async function saveGenres(client, batch, genreIds) {
    const newGenres = new Set();

    for (const title of batch) {
        for (const genre of title.genres) {
            if (!genreIds.has(genre)) {
                newGenres.add(genre);
            }
        }
    }

    if (newGenres.size === 0) {
        return;
    }

    await client.query(`
        INSERT INTO genres (name)
        SELECT UNNEST($1::text[])
        ON CONFLICT (name) DO NOTHING
    `, [[...newGenres]]);

    const result = await client.query(`
        SELECT id, name
        FROM genres
    `);

    for (const row of result.rows) {
        genreIds.set(row.name, row.id);
    }
}

async function saveTitleGenres(client, batch, savedTitles, genreIds) {
    const titleIds = new Map(
        savedTitles.map(row => [row.imdb_id, row.id])
    );

    const titleIdValues = [];
    const genreIdValues = [];

    for (const title of batch) {
        const titleId = titleIds.get(title.imdbId);

        for (const genre of title.genres) {
            titleIdValues.push(titleId);
            genreIdValues.push(genreIds.get(genre));
        }
    }

    await client.query(`
        DELETE FROM title_genres
        WHERE title_id = ANY($1::bigint[])
    `, [[...titleIds.values()]]);

    if (titleIdValues.length === 0) {
        return;
    }

    await client.query(`
        INSERT INTO title_genres (title_id, genre_id)
        SELECT *
        FROM UNNEST($1::bigint[], $2::smallint[])
        ON CONFLICT (title_id, genre_id) DO NOTHING
    `, [titleIdValues, genreIdValues]);
}

async function saveBatch(batch, genreIds) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const savedTitles = await saveTitles(client, batch);

        await saveGenres(client, batch, genreIds);

        await saveTitleGenres(
            client,
            batch,
            savedTitles,
            genreIds
        );

        await client.query('COMMIT');
    } catch (error) {
        genreIds.clear();

        await client.query('ROLLBACK');

        throw error;
    } finally {
        client.release();
    }
}

export async function importBasics(filePath) {
    const genreIds = new Map();

    const result = await pool.query(`
        SELECT id, name
        FROM genres
    `);

    for (const row of result.rows) {
        genreIds.set(row.name, row.id);
    }

    let batch = [];
    let processed = 0;
    let matched = 0;
    let saved = 0;

    for await (const record of readTsv(filePath)) {
        processed++;

        if (!TITLE_TYPES.has(record.titleType)) {
            continue;
        }

        batch.push(normalizeTitle(record));
        matched++;

        if (batch.length >= BATCH_SIZE) {
            await saveBatch(batch, genreIds);

            saved += batch.length;
            batch = [];

            console.log(`Saved ${saved} titles`);
        }
    }

    if (batch.length > 0) {
        await saveBatch(batch, genreIds);

        saved += batch.length;

        console.log(`Saved ${saved} titles`);
    }

    console.log(`Processed records: ${processed}`);
    console.log(`Matched titles: ${matched}`);
    console.log(`Saved titles: ${saved}`);
    console.log(`Known genres: ${genreIds.size}`);
}