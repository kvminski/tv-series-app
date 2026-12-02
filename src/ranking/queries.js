import pool from '../db.js';

import {
    RANKING_ALGORITHM_VERSION,
    RANKING_PRESETS,
} from './config.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const SORT_ORDERS = Object.freeze({
    rankingScore: `
        ranking_score DESC,
        num_votes DESC,
        imdb_id ASC
    `,

    numVotes: `
        num_votes DESC,
        ranking_score DESC,
        imdb_id ASC
    `,
});

function validatePagination(limit, offset) {
    if (
        !Number.isSafeInteger(limit)
        || limit < 1
        || limit > MAX_LIMIT
    ) {
        throw new RangeError(
            `limit must be an integer between 1 and ${MAX_LIMIT}.`
        );
    }

    if (
        !Number.isSafeInteger(offset)
        || offset < 0
    ) {
        throw new RangeError(
            'offset must be a non-negative safe integer.'
        );
    }
}

function getRankingPreset(ranking) {
    if (!Object.hasOwn(RANKING_PRESETS, ranking)) {
        throw new RangeError(
            `Unknown ranking: ${ranking}.`
        );
    }

    return RANKING_PRESETS[ranking];
}

export async function getRanking(
    ranking = 'overall',
    {
        limit = DEFAULT_LIMIT,
        offset = 0,
    } = {},
    client = pool
) {
    const preset = getRankingPreset(ranking);

    validatePagination(limit, offset);

    const sortOrder = SORT_ORDERS[preset.sortBy];

    const filterSql = `
        num_votes >= $1::integer
        AND season_count >= $2::integer
        AND (
            $3::text IS NULL
            OR title_type = $3::text
        )
    `;

    const sql = `
        WITH reference AS (
            SELECT
                population_count,
                reference_rating,
                algorithm_version
            FROM title_rankings
            LIMIT 1
        ),
        total AS (
            SELECT COUNT(*) AS total_count
            FROM title_rankings
            WHERE ${filterSql}
        ),
        paginated_titles AS (
            SELECT
                title_id::text AS id,
                imdb_id,
                primary_title,
                original_title,
                title_type,
                start_year,
                end_year,
                average_rating,
                num_votes,
                season_count,
                episode_count,
                bayesian_rating,
                popularity_bonus,
                length_bonus,
                ranking_score
            FROM title_rankings
            WHERE ${filterSql}
            ORDER BY ${sortOrder}
            LIMIT $4::integer
            OFFSET $5::bigint
        ),
        ranked_titles AS (
            SELECT
                *,
                $5::bigint + ROW_NUMBER() OVER (
                    ORDER BY ${sortOrder}
                ) AS rank
            FROM paginated_titles
        )
        SELECT
            COALESCE(
                ref.population_count,
                0
            ) AS population_count,

            ref.reference_rating,

            ref.algorithm_version,

            total.total_count,

            COALESCE(
                (
                    SELECT JSONB_AGG(
                        TO_JSONB(r)
                        ORDER BY r.rank
                    )
                    FROM ranked_titles r
                ),
                '[]'::jsonb
            ) AS items

        FROM total
        LEFT JOIN reference ref ON TRUE;
    `;

    const parameters = [
        preset.minVotes,
        preset.minSeasons,
        preset.titleType,
        limit,
        offset,
    ];

    const { rows } = await client.query(
        sql,
        parameters
    );

    const result = rows[0];

    if (
        result.algorithm_version !== null
        && result.algorithm_version !== RANKING_ALGORITHM_VERSION
    ) {
        throw new Error(
            'Ranking algorithm version mismatch. '
            + `Expected ${RANKING_ALGORITHM_VERSION}, `
            + `received ${result.algorithm_version}.`
        );
    }

    return {
        ranking,

        algorithmVersion: RANKING_ALGORITHM_VERSION,

        referenceRating:
            result.reference_rating === null
                ? null
                : Number(result.reference_rating),

        populationCount: Number(
            result.population_count
        ),

        totalCount: Number(result.total_count),

        limit,
        offset,

        items: result.items,
    };
}