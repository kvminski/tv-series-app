import { loadTitleIds } from './load-title-ids.js';
import pool from '../../db.js';
import { readTsv } from './read-tsv.js';
import {
    toNullableString,
    toNullableBoolean,
    toArray,
} from './utils.js';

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

const BATCH_SIZE = 1000;

function normalizeAlias(record, titleId) {
    return {
        titleId,
        ordering: Number(record.ordering),
        title: record.title,
        region: toNullableString(record.region),
        language: toNullableString(record.language),
        types: toArray(record.types, ARRAY_SEPARATOR),
        attributes: toArray(record.attributes, ARRAY_SEPARATOR),
        isOriginalTitle: toNullableBoolean(record.isOriginalTitle),
    };
}

async function saveAliases(batch) {
    const values = [];

    const placeholders = batch.map((alias, index) => {
        const offset = index * 8;

        values.push(
            alias.titleId,
            alias.ordering,
            alias.title,
            alias.region,
            alias.language,
            alias.types,
            alias.attributes,
            alias.isOriginalTitle
        );

        return `(
            $${offset + 1},
            'imdb',
            $${offset + 2},
            $${offset + 3},
            $${offset + 4},
            $${offset + 5},
            $${offset + 6},
            $${offset + 7},
            $${offset + 8}
        )`;
    });

    await pool.query(`
        INSERT INTO title_aliases (
            title_id,
            source,
            ordering,
            title,
            region,
            language,
            types,
            attributes,
            is_original_title
        )
        VALUES ${placeholders.join(',')}
        ON CONFLICT (title_id, source, ordering)
        DO UPDATE SET
            title = EXCLUDED.title,
            region = EXCLUDED.region,
            language = EXCLUDED.language,
            types = EXCLUDED.types,
            attributes = EXCLUDED.attributes,
            is_original_title = EXCLUDED.is_original_title
    `, values);
}

export async function importAliases(filePath) {
    const titleIds = await loadTitleIds();

    console.log(`Known titles: ${titleIds.size}`);

    let batch = [];
    let processed = 0;
    let matched = 0;
    let saved = 0;

    for await (const record of readTsv(filePath)) {
        processed++;

        if (
            !REGIONS.has(record.region) &&
            !LANGUAGES.has(record.language)
        ) {
            continue;
        }

        const titleId = titleIds.get(record.titleId);

        if (titleId === undefined) {
            continue;
        }

        batch.push(normalizeAlias(record, titleId));

        matched++;

        if (batch.length >= BATCH_SIZE) {
            await saveAliases(batch);

            saved += batch.length;
            batch = [];

            console.log(`Saved ${saved} aliases`);
        }
    }

    if (batch.length > 0) {
        await saveAliases(batch);

        saved += batch.length;

        console.log(`Saved ${saved} aliases`);
    }

    console.log(`Processed records: ${processed}`);
    console.log(`Matched aliases: ${matched}`);
    console.log(`Saved aliases: ${saved}`);
}