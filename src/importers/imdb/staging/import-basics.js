import { readTsv } from '../read-tsv.js';
import {
    toNullableString,
    toNullableNumber,
    toNullableBoolean,
    toArray,
} from '../utils.js';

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
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            original_title,
            is_adult,
            start_year,
            end_year,
            runtime_minutes
        )
        SELECT *
        FROM UNNEST(
            $1::text[],
            $2::text[],
            $3::text[],
            $4::text[],
            $5::boolean[],
            $6::smallint[],
            $7::smallint[],
            $8::integer[]
        )
    `, [
        batch.map(title => title.imdbId),
        batch.map(title => title.titleType),
        batch.map(title => title.primaryTitle),
        batch.map(title => title.originalTitle),
        batch.map(title => title.isAdult),
        batch.map(title => title.startYear),
        batch.map(title => title.endYear),
        batch.map(title => title.runtimeMinutes),
    ]);
}

async function saveTitleGenres(client, batch) {
    const imdbIds = [];
    const genreNames = [];

    for (const title of batch) {
        for (const genre of title.genres) {
            imdbIds.push(title.imdbId);
            genreNames.push(genre);
        }
    }

    if (imdbIds.length === 0) {
        return;
    }

    await client.query(`
        INSERT INTO staging_title_genres (
            imdb_id,
            genre_name
        )
        SELECT *
        FROM UNNEST(
            $1::text[],
            $2::text[]
        )
    `, [imdbIds, genreNames]);
}

async function saveBatch(client, batch) {
    await saveTitles(client, batch);
    await saveTitleGenres(client, batch);
}

export async function importBasics(client, filePath) {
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
            await saveBatch(client, batch);

            saved += batch.length;
            batch = [];

            console.log(`Staged ${saved} titles`);
        }
    }

    if (batch.length > 0) {
        await saveBatch(client, batch);

        saved += batch.length;

        console.log(`Staged ${saved} titles`);
    }

    console.log(`Processed records: ${processed}`);
    console.log(`Matched titles: ${matched}`);
    console.log(`Staged titles: ${saved}`);
}