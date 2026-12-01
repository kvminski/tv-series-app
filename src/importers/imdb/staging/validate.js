const MAX_ALLOWED_DROP = 0.05;

const MINIMUM_COUNTS = {
    titles: 300_000,
    titleGenres: 400_000,
    ratings: 100_000,
    aliases: 1_000_000,
};

const SAMPLE_TITLES = [
    'tt0903747',
    'tt0944947',
    'tt7366338',
    'tt11280740',
    'tt0306414',
];

async function getStagingCounts(client) {
    const result = await client.query(`
        SELECT
            (
                SELECT COUNT(*)
                FROM staging_titles
            ) AS titles,
            (
                SELECT COUNT(*)
                FROM staging_title_genres
            ) AS title_genres,
            (
                SELECT COUNT(*)
                FROM staging_ratings
            ) AS ratings,
            (
                SELECT COUNT(*)
                FROM staging_title_aliases
            ) AS aliases
    `);

    const row = result.rows[0];

    return {
        titles: Number(row.titles),
        titleGenres: Number(row.title_genres),
        ratings: Number(row.ratings),
        aliases: Number(row.aliases),
    };
}

async function getCurrentCounts(client) {
    const result = await client.query(`
        SELECT
            (
                SELECT COUNT(*)
                FROM titles
                WHERE is_active = TRUE
            ) AS titles,
            (
                SELECT COUNT(*)
                FROM title_genres tg
                JOIN titles t ON t.id = tg.title_id
                WHERE t.is_active = TRUE
            ) AS title_genres,
            (
                SELECT COUNT(*)
                FROM ratings r
                JOIN titles t ON t.id = r.title_id
                WHERE r.source = 'imdb'
                    AND t.is_active = TRUE
            ) AS ratings,
            (
                SELECT COUNT(*)
                FROM title_aliases a
                JOIN titles t ON t.id = a.title_id
                WHERE a.source = 'imdb'
                    AND t.is_active = TRUE
            ) AS aliases
    `);

    const row = result.rows[0];

    return {
        titles: Number(row.titles),
        titleGenres: Number(row.title_genres),
        ratings: Number(row.ratings),
        aliases: Number(row.aliases),
    };
}

export function validateMinimumCounts(counts) {
    for (const [key, minimum] of Object.entries(MINIMUM_COUNTS)) {
        const actual = counts[key];

        if (actual < minimum) {
            throw new Error(
                `Insufficient ${key}: expected at least ${minimum}, got ${actual}`
            );
        }
    }
}

export function validateCountsDrop(currentCounts, stagingCounts) {
    for (const key of Object.keys(MINIMUM_COUNTS)) {
        const current = currentCounts[key];
        const incoming = stagingCounts[key];

        if (current === 0) {
            continue;
        }

        const drop = (current - incoming) / current;

        if (drop > MAX_ALLOWED_DROP) {
            throw new Error(
                `Unexpected drop in ${key}: ${(drop * 100).toFixed(2)}% (current: ${current}, incoming: ${incoming})`
            );
        }
    }
}

export async function validateMissingTitles(client, currentTitleCount) {
    const result = await client.query(`
        SELECT COUNT(*) AS missing_titles
        FROM titles t
        WHERE t.is_active = TRUE
            AND NOT EXISTS (
                SELECT 1
                FROM staging_titles s
                WHERE s.imdb_id = t.imdb_id
            )
    `);

    const missingTitles = Number(
        result.rows[0].missing_titles
    );

    const missingRatio = currentTitleCount === 0
        ? 0
        : missingTitles / currentTitleCount;

    console.log(`Missing active titles: ${missingTitles}`);

    console.log(
        `Missing active titles ratio: ${(missingRatio * 100).toFixed(2)}%`
    );

    if (missingRatio > MAX_ALLOWED_DROP) {
        throw new Error(
            `Too many missing active titles: ${missingTitles}`
        );
    }
}

export async function validateSampleTitles(client) {
    const result = await client.query(`
        SELECT
            s.imdb_id,
            s.primary_title,
            r.average_rating,
            r.num_votes
        FROM staging_titles s
        LEFT JOIN staging_ratings r
            ON r.imdb_id = s.imdb_id
        WHERE s.imdb_id = ANY($1::text[])
        ORDER BY s.imdb_id
    `, [SAMPLE_TITLES]);

    const titles = new Map(
        result.rows.map(row => [row.imdb_id, row])
    );

    for (const imdbId of SAMPLE_TITLES) {
        const title = titles.get(imdbId);

        if (!title) {
            throw new Error(
                `Missing sample title: ${imdbId}`
            );
        }

        if (title.average_rating === null) {
            throw new Error(
                `Missing sample rating: ${imdbId}`
            );
        }
    }

    console.log('Sample titles:');
    console.table(result.rows);
}

export async function validateStaging(client) {
    console.log('Validating staging data...');

    const stagingCounts = await getStagingCounts(client);
    const currentCounts = await getCurrentCounts(client);

    const comparison = Object.keys(MINIMUM_COUNTS).map(key => ({
        dataset: key,
        current: currentCounts[key],
        staging: stagingCounts[key],
        difference: stagingCounts[key] - currentCounts[key],
    }));

    console.table(comparison);

    validateMinimumCounts(stagingCounts);

    validateCountsDrop(
        currentCounts,
        stagingCounts
    );

    await validateMissingTitles(
        client,
        currentCounts.titles
    );

    await validateSampleTitles(client);

    console.log('Staging validation completed successfully.');
}