CREATE MATERIALIZED VIEW title_rankings AS
WITH base_population AS (
    SELECT
        t.id AS title_id,
        t.imdb_id,
        t.primary_title,
        t.original_title,
        t.title_type,
        t.start_year,
        t.end_year,
        r.average_rating,
        r.num_votes,
        s.season_count,
        s.episode_count
    FROM titles t
    JOIN ratings r
        ON r.title_id = t.id
        AND r.source = 'imdb'
    JOIN title_statistics s
        ON s.title_id = t.id
    WHERE t.is_active = TRUE
        AND t.is_adult = FALSE
        AND r.num_votes > 0
        AND NOT EXISTS (
            SELECT 1
            FROM title_genres tg
            JOIN genres g
                ON g.id = tg.genre_id
            WHERE tg.title_id = t.id
                AND g.name IN (
                    'Animation',
                    'Documentary',
                    'Reality-TV',
                    'Game-Show',
                    'Talk-Show',
                    'News'
                )
        )
),
reference AS (
    SELECT
        COUNT(*) AS population_count,
        AVG(average_rating) AS reference_rating
    FROM base_population
),
score_components AS MATERIALIZED (
    SELECT
        b.*,
        ref.population_count,
        ref.reference_rating,

        (
            b.average_rating * b.num_votes
            + ref.reference_rating * 10000::numeric
        ) / (
            b.num_votes + 10000::numeric
        ) AS bayesian_rating,

        0.50::numeric * LOG(
            1 + b.num_votes / 10000::numeric
        ) AS popularity_bonus,

        0.30::numeric * LOG(
            1 + LEAST(
                b.episode_count,
                100
            ) / 10::numeric
        ) AS length_bonus

    FROM base_population b
    CROSS JOIN reference ref
)
SELECT
    *,
    bayesian_rating
        + popularity_bonus
        + length_bonus AS ranking_score,

    '0.1.0'::text AS algorithm_version,

    NOW() AS updated_at

FROM score_components
WITH NO DATA;


CREATE UNIQUE INDEX title_rankings_title_id_idx
    ON title_rankings (title_id);


CREATE INDEX title_rankings_score_idx
    ON title_rankings (
        ranking_score DESC,
        num_votes DESC,
        imdb_id ASC
    );


CREATE INDEX title_rankings_popularity_idx
    ON title_rankings (
        num_votes DESC,
        ranking_score DESC,
        imdb_id ASC
    );


CREATE INDEX title_rankings_type_score_idx
    ON title_rankings (
        title_type,
        ranking_score DESC,
        num_votes DESC,
        imdb_id ASC
    );