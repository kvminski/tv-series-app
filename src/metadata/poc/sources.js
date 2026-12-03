import {
    normalizeTitle,
    collectSourceTitles
} from '../matching/titles.js';

import {
    normalizeYear
} from '../matching/years.js';

const SOURCE_QUERY = `
    SELECT
        t.imdb_id AS "imdbId",
        t.primary_title AS "primaryTitle",
        t.original_title AS "originalTitle",
        t.start_year AS "startYear",
        COALESCE(
            ARRAY_AGG(
                DISTINCT a.title COLLATE "C"
                ORDER BY a.title COLLATE "C"
            ) FILTER (
                WHERE a.title IS NOT NULL
            ),
            ARRAY[]::text[]
        ) AS "alternativeTitles"
    FROM UNNEST($1::text[])
        WITH ORDINALITY AS sample(imdb_id, position)
    JOIN titles t
        ON t.imdb_id = sample.imdb_id
    LEFT JOIN title_aliases a
        ON a.title_id = t.id
        AND a.source = $2
    WHERE t.is_active = TRUE
        AND t.is_adult = FALSE
        AND t.title_type = ANY($3::text[])
    GROUP BY
        sample.position,
        t.id
    ORDER BY sample.position
`;

function validateInput(client, imdbIds) {
    if (
        !client ||
        typeof client.query !== 'function'
    ) {
        throw new TypeError(
            'A database client is required.'
        );
    }

    if (!Array.isArray(imdbIds)) {
        throw new TypeError(
            'IMDb identifiers must be an array.'
        );
    }

    for (const imdbId of imdbIds) {
        if (
            typeof imdbId !== 'string' ||
            !/^tt\d{7,}$/.test(imdbId)
        ) {
            throw new TypeError(
                'Invalid IMDb identifier.'
            );
        }
    }

    if (
        new Set(imdbIds).size !== imdbIds.length
    ) {
        throw new Error(
            'Duplicate IMDb identifiers.'
        );
    }
}

function validateSource(source, expectedId) {
    if (
        !source ||
        source.imdbId !== expectedId
    ) {
        throw new Error(
            `Invalid source identity: ${expectedId}.`
        );
    }

    if (
        normalizeTitle(source.primaryTitle) === null
    ) {
        throw new Error(
            `Invalid primary title: ${expectedId}.`
        );
    }

    if (
        source.originalTitle !== null &&
        normalizeTitle(source.originalTitle) === null
    ) {
        throw new Error(
            `Invalid original title: ${expectedId}.`
        );
    }

    if (
        source.startYear !== null &&
        normalizeYear(source.startYear) === null
    ) {
        throw new Error(
            `Invalid release year: ${expectedId}.`
        );
    }

    if (
        !Array.isArray(source.alternativeTitles) ||
        source.alternativeTitles.some(
            (title) => normalizeTitle(title) === null
        )
    ) {
        throw new Error(
            `Invalid alternative titles: ${expectedId}.`
        );
    }

    if (
        new Set(source.alternativeTitles).size !==
        source.alternativeTitles.length
    ) {
        throw new Error(
            `Duplicate alternative titles: ${expectedId}.`
        );
    }

    if (collectSourceTitles(source).length === 0) {
        throw new Error(
            `No comparable titles: ${expectedId}.`
        );
    }
}

export async function prepareSources(client, imdbIds) {
    validateInput(client, imdbIds);

    if (imdbIds.length === 0) {
        return [];
    }

    const { rows } = await client.query(
        SOURCE_QUERY,
        [
            imdbIds,
            'imdb',
            ['tvSeries', 'tvMiniSeries']
        ]
    );

    if (
        !Array.isArray(rows) ||
        rows.length !== imdbIds.length
    ) {
        throw new Error(
            'Incomplete source data retrieval.'
        );
    }

    for (const [index, source] of rows.entries()) {
        validateSource(
            source,
            imdbIds[index]
        );
    }

    return rows;
}
