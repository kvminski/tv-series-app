CREATE MATERIALIZED VIEW title_statistics AS
WITH episode_statistics AS (
    SELECT
        e.title_id,

        COUNT(DISTINCT e.season_number)
            FILTER (
                WHERE e.season_number > 0
            ) AS season_count,

        COUNT(*) AS episode_count,

        COUNT(*) FILTER (
            WHERE e.season_number IS NULL
        ) AS unnumbered_episode_count,

        COUNT(er.episode_id) AS rated_episode_count,

        ROUND(
            AVG(er.average_rating),
            4
        ) AS average_episode_rating,

        ROUND(
            SUM(er.average_rating * er.num_votes)
                / NULLIF(SUM(er.num_votes), 0),
            4
        ) AS weighted_episode_rating,

        MIN(er.average_rating) AS min_episode_rating,

        MAX(er.average_rating) AS max_episode_rating,

        ROUND(
            STDDEV_POP(er.average_rating),
            4
        ) AS episode_rating_stddev,

        COALESCE(
            SUM(er.num_votes),
            0
        ) AS total_episode_votes,

        COUNT(*) FILTER (
            WHERE er.average_rating >= 9.0
        ) AS highly_rated_episode_count

    FROM episodes e

    LEFT JOIN episode_ratings er
        ON er.episode_id = e.id
        AND er.source = 'imdb'

    WHERE e.is_active = TRUE

    GROUP BY e.title_id
)
SELECT
    t.id AS title_id,

    COALESCE(es.season_count, 0)
        AS season_count,

    COALESCE(es.episode_count, 0)
        AS episode_count,

    COALESCE(es.unnumbered_episode_count, 0)
        AS unnumbered_episode_count,

    COALESCE(es.rated_episode_count, 0)
        AS rated_episode_count,

    ROUND(
        100.0 * es.rated_episode_count
            / NULLIF(es.episode_count, 0),
        4
    ) AS episode_rating_coverage,

    es.average_episode_rating,
    es.weighted_episode_rating,
    es.min_episode_rating,
    es.max_episode_rating,
    es.episode_rating_stddev,

    COALESCE(es.total_episode_votes, 0)
        AS total_episode_votes,

    COALESCE(es.highly_rated_episode_count, 0)
        AS highly_rated_episode_count,

    NOW() AS updated_at

FROM titles t

LEFT JOIN episode_statistics es
    ON es.title_id = t.id

WHERE t.is_active = TRUE

WITH NO DATA;


CREATE UNIQUE INDEX title_statistics_title_id_idx
    ON title_statistics (title_id);
