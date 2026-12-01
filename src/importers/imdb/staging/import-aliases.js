import { readTsv } from '../read-tsv.js';

import {
    toNullableString,
    toNullableBoolean,
    toArray,
} from '../utils.js';

import { loadTitleIds } from './load-title-ids.js';

const BATCH_SIZE = 1000;

const REGIONS = new Set([
    'PL',
    'US',
    'GB',
]);

const LANGUAGES = new Set([
    'pl',
    'en',
]);

const ARRAY_SEPARATOR = '\x02';

function normalizeAlias(record) {
    return {
        imdbId: record.titleId,
        ordering: Number(record.ordering),
        title: record.title,
        region: toNullableString(record.region),
        language: toNullableString(record.language),
        types: toArray(record.types, ARRAY_SEPARATOR),
        attributes: toArray(record.attributes, ARRAY_SEPARATOR),
        isOriginalTitle: toNullableBoolean(record.isOriginalTitle),
    };
}

async function saveAliases(client, batch) {
    const values = [];
    const placeholders = [];

    for (const [index, alias] of batch.entries()) {
        const offset = index * 8;

        placeholders.push(`(
            $${offset + 1},
            $${offset + 2},
            $${offset + 3},
            $${offset + 4},
            $${offset + 5},
            $${offset + 6},
            $${offset + 7},
            $${offset + 8}
        )`);

        values.push(
            alias.imdbId,
            alias.ordering,
            alias.title,
            alias.region,
            alias.language,
            alias.types,
            alias.attributes,
            alias.isOriginalTitle
        );
    }

    await client.query(`
        INSERT INTO staging_title_aliases (
            imdb_id,
            ordering,
            title,
            region,
            language,
            types,
            attributes,
            is_original_title
        )
        VALUES ${placeholders.join(', ')}
    `, values);
}

export async function importAliases(client, filePath) {
    const titleIds = await loadTitleIds(client);

    let processed = 0;
    let matched = 0;
    let staged = 0;

    let batch = [];

    for await (const record of readTsv(filePath)) {
        processed++;

        if (
            !REGIONS.has(record.region) &&
            !LANGUAGES.has(record.language)
        ) {
            continue;
        }

        if (!titleIds.has(record.titleId)) {
            continue;
        }

        matched++;

        batch.push(normalizeAlias(record));

        if (batch.length >= BATCH_SIZE) {
            await saveAliases(client, batch);

            staged += batch.length;

            console.log(`Staged ${staged} aliases`);

            batch = [];
        }
    }

    if (batch.length > 0) {
        await saveAliases(client, batch);

        staged += batch.length;
    }

    console.log('IMDb aliases staging completed.');
    console.log(`Processed: ${processed}`);
    console.log(`Matched: ${matched}`);
    console.log(`Staged: ${staged}`);
}