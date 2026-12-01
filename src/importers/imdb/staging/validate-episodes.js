
const MAX_ALLOWED_DROP = 0.05;
const MINIMUM_BASICS_COVERAGE = 0.99;

const MINIMUM_COUNTS = {
    episodeLinks: 9_000_000,
    episodeBasics: 9_000_000,
    ratingCandidates: 1_500_000,
    ratedEpisodes: 800_000,
    titlesWithEpisodes: 220_000,
};

const COMPARABLE_COUNTS = [
    'episodeLinks',
    'ratedEpisodes',
    'titlesWithEpisodes',
];

const SAMPLE_TITLES = [
    'tt0903747', // Breaking Bad
    'tt0773262', // Dexter
    'tt1196946', // The Mentalist
    'tt0412142', // House
    'tt0944947', // Game of Thrones
    'tt7366338', // Chernobyl
    'tt0185906', // Band of Brothers
    'tt12392504', // Scam 1992
    'tt0108778', // Friends
    'tt0386676', // The Office
    'tt0306414', // The Wire
];

async function getStagingCounts(client) {
    const result = await client.query(`
        SELECT
            COUNT(*) AS episode_links,

            (
                SELECT COUNT(*)
                FROM staging_episode_basics
            ) AS episode_basics,

            (
                SELECT COUNT(*)
                FROM staging_episode_ratings
            ) AS rating_candidates,

            COUNT(b.imdb_id)
                AS matched_basics,

            COUNT(r.imdb_id)
                AS rated_episodes,

            COUNT(DISTINCT l.parent_imdb_id)
                AS titles_with_episodes

        FROM staging_episode_links l

        LEFT JOIN staging_episode_basics b
            ON b.imdb_id = l.imdb_id

        LEFT JOIN staging_episode_ratings r
            ON r.imdb_id = l.imdb_id
    `);

    const row = result.rows[0];

    return {
        episodeLinks: Number(row.episode_links),
        episodeBasics: Number(row.episode_basics),
        ratingCandidates: Number(row.rating_candidates),
        matchedBasics: Number(row.matched_basics),
        ratedEpisodes: Number(row.rated_episodes),
        titlesWithEpisodes: Number(row.titles_with_episodes),
    };
}

async function getCurrentCounts(client) {
    const result = await client.query(`
        SELECT
            COUNT(*) AS episode_links,

            COUNT(r.episode_id)
                AS rated_episodes,

            COUNT(DISTINCT e.title_id)
                AS titles_with_episodes

        FROM episodes e

        JOIN titles t
            ON t.id = e.title_id

        LEFT JOIN episode_ratings r
            ON r.episode_id = e.id
            AND r.source = 'imdb'

        WHERE e.is_active = TRUE
            AND t.is_active = TRUE
    `);

    const row = result.rows[0];

    return {
        episodeLinks: Number(row.episode_links),
        ratedEpisodes: Number(row.rated_episodes),
        titlesWithEpisodes: Number(row.titles_with_episodes),
    };
}

function validateCountValue(key, value) {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error(
            `Invalid count for ${key}: ${value}`
        );
    }
}

export function validateEpisodeMinimumCounts(counts) {
    for (const [key, minimum] of Object.entries(MINIMUM_COUNTS)) {
        const actual = counts[key];

        validateCountValue(key, actual);

        if (actual < minimum) {
            throw new Error(
                `Insufficient ${key}: expected at least ${minimum}, got ${actual}`
            );
        }
    }
}

export function validateEpisodeCountsDrop(
    currentCounts,
    stagingCounts
) {
    for (const key of COMPARABLE_COUNTS) {
        const current = currentCounts[key];
        const incoming = stagingCounts[key];

        validateCountValue(key, current);
        validateCountValue(key, incoming);

        if (current === 0) {
            continue;
        }

        const drop = (current - incoming) / current;

        if (drop > MAX_ALLOWED_DROP) {
            throw new Error(
                `Unexpected drop in ${key}: ` +
                `${(drop * 100).toFixed(2)}% ` +
                `(current: ${current}, incoming: ${incoming})`
            );
        }
    }
}

export function validateEpisodeBasicsCoverage(counts) {
    const total = counts.episodeLinks;
    const matched = counts.matchedBasics;

    validateCountValue('episodeLinks', total);
    validateCountValue('matchedBasics', matched);

    if (total === 0 || matched > total) {
        throw new Error(
            'Invalid episode basics coverage counts'
        );
    }

    const coverage = matched / total;

    console.log(
        `Episode basics coverage: ` +
        `${(coverage * 100).toFixed(4)}%`
    );

    if (coverage < MINIMUM_BASICS_COVERAGE) {
        throw new Error(
            `Insufficient episode basics coverage: ` +
            `${(coverage * 100).toFixed(4)}% ` +
            `(minimum: ${MINIMUM_BASICS_COVERAGE * 100}%)`
        );
    }
}

export async function validateMissingEpisodes(
    client,
    currentEpisodeCount
) {
    validateCountValue(
        'currentEpisodeCount',
        currentEpisodeCount
    );

    if (currentEpisodeCount === 0) {
        console.log(
            'No existing active episodes. Missing episode check skipped.'
        );

        return;
    }

    const result = await client.query(`
        SELECT COUNT(*) AS missing_episodes

        FROM episodes e

        JOIN titles t
            ON t.id = e.title_id

        WHERE e.is_active = TRUE
            AND t.is_active = TRUE

            AND NOT EXISTS (
                SELECT 1
                FROM staging_episode_links l
                WHERE l.imdb_id = e.imdb_id
            )
    `);

    const missingEpisodes = Number(
        result.rows[0].missing_episodes
    );

    const missingRatio =
        missingEpisodes / currentEpisodeCount;

    console.log(
        `Missing active episodes: ${missingEpisodes}`
    );

    console.log(
        `Missing active episodes ratio: ` +
        `${(missingRatio * 100).toFixed(4)}%`
    );

    if (missingRatio > MAX_ALLOWED_DROP) {
        throw new Error(
            `Too many missing active episodes: ${missingEpisodes}`
        );
    }
}

export async function validateSampleEpisodes(client) {
    const result = await client.query(`
        SELECT
            t.imdb_id,
            t.primary_title,

            COUNT(l.imdb_id)
                AS episodes,

            COUNT(DISTINCT l.season_number) FILTER (
                WHERE l.season_number > 0
            ) AS seasons,

            COUNT(b.imdb_id)
                AS episodes_with_basics,

            COUNT(r.imdb_id)
                AS rated_episodes

        FROM staging_titles t

        LEFT JOIN staging_episode_links l
            ON l.parent_imdb_id = t.imdb_id

        LEFT JOIN staging_episode_basics b
            ON b.imdb_id = l.imdb_id

        LEFT JOIN staging_episode_ratings r
            ON r.imdb_id = l.imdb_id

        WHERE t.imdb_id = ANY($1::text[])

        GROUP BY
            t.imdb_id,
            t.primary_title

        ORDER BY
            t.primary_title
    `, [SAMPLE_TITLES]);

    const titles = new Map(
        result.rows.map(row => [row.imdb_id, row])
    );

    for (const imdbId of SAMPLE_TITLES) {
        const title = titles.get(imdbId);

        if (!title) {
            throw new Error(
                `Missing episode sample title: ${imdbId}`
            );
        }

        if (Number(title.episodes) === 0) {
            throw new Error(
                `Missing episodes for ${title.primary_title}`
            );
        }

        if (Number(title.seasons) === 0) {
            throw new Error(
                `Missing seasons for ${title.primary_title}`
            );
        }

        if (Number(title.episodes_with_basics) === 0) {
            throw new Error(
                `Missing episode basics for ${title.primary_title}`
            );
        }

        if (Number(title.rated_episodes) === 0) {
            throw new Error(
                `Missing episode ratings for ${title.primary_title}`
            );
        }
    }

    console.log('Episode sample titles:');
    console.table(result.rows);
}

export async function validateEpisodeStaging(client) {
    console.log('Validating episode staging data...');

    const stagingCounts = await getStagingCounts(client);
    const currentCounts = await getCurrentCounts(client);

    const comparison = Object.keys(MINIMUM_COUNTS).map(key => ({
        dataset: key,
        minimum: MINIMUM_COUNTS[key],
        current: currentCounts[key] ?? null,
        staging: stagingCounts[key],
        difference: currentCounts[key] === undefined
            ? null
            : stagingCounts[key] - currentCounts[key],
    }));

    console.table(comparison);

    validateEpisodeMinimumCounts(stagingCounts);

    validateEpisodeCountsDrop(
        currentCounts,
        stagingCounts
    );

    validateEpisodeBasicsCoverage(stagingCounts);

    await validateMissingEpisodes(
        client,
        currentCounts.episodeLinks
    );

    await validateSampleEpisodes(client);

    console.log(
        'Episode staging validation completed successfully.'
    );
}
