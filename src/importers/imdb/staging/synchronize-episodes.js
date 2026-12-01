
export async function synchronizeEpisodes(client) {
    console.log('Synchronizing episodes...');

    const inserted = await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            primary_title,
            original_title,
            start_year,
            runtime_minutes,
            is_active
        )
        SELECT
            t.id,
            l.imdb_id,
            l.season_number,
            l.episode_number,
            b.primary_title,
            b.original_title,
            b.start_year,
            b.runtime_minutes,
            TRUE
        FROM staging_episode_links l
        JOIN titles t
            ON t.imdb_id = l.parent_imdb_id
        LEFT JOIN staging_episode_basics b
            ON b.imdb_id = l.imdb_id
        WHERE NOT EXISTS (
            SELECT 1
            FROM episodes e
            WHERE e.imdb_id = l.imdb_id
        )
    `);

    console.log(`Episodes inserted: ${inserted.rowCount}`);

    const updated = await client.query(`
        UPDATE episodes e
        SET
            title_id = t.id,
            season_number = l.season_number,
            episode_number = l.episode_number,
            primary_title = b.primary_title,
            original_title = b.original_title,
            start_year = b.start_year,
            runtime_minutes = b.runtime_minutes,
            is_active = TRUE
        FROM staging_episode_links l
        JOIN titles t
            ON t.imdb_id = l.parent_imdb_id
        LEFT JOIN staging_episode_basics b
            ON b.imdb_id = l.imdb_id
        WHERE e.imdb_id = l.imdb_id
            AND (
                e.title_id,
                e.season_number,
                e.episode_number,
                e.primary_title,
                e.original_title,
                e.start_year,
                e.runtime_minutes,
                e.is_active
            ) IS DISTINCT FROM (
                t.id,
                l.season_number,
                l.episode_number,
                b.primary_title,
                b.original_title,
                b.start_year,
                b.runtime_minutes,
                TRUE
            )
    `);

    console.log(`Episodes updated: ${updated.rowCount}`);

    const deactivated = await client.query(`
        UPDATE episodes e
        SET is_active = FALSE
        WHERE e.is_active = TRUE
            AND NOT EXISTS (
                SELECT 1
                FROM staging_episode_links l
                WHERE l.imdb_id = e.imdb_id
            )
    `);

    console.log(
        `Episodes deactivated: ${deactivated.rowCount}`
    );
}

export async function synchronizeEpisodeRatings(client) {
    console.log('Synchronizing episode ratings...');

    const deleted = await client.query(`
        DELETE FROM episode_ratings r
        USING episodes e
        WHERE r.episode_id = e.id
            AND r.source = 'imdb'
            AND (
                e.is_active = FALSE
                OR NOT EXISTS (
                    SELECT 1
                    FROM staging_episode_ratings s
                    WHERE s.imdb_id = e.imdb_id
                )
            )
    `);

    console.log(
        `Episode ratings deleted: ${deleted.rowCount}`
    );

    const inserted = await client.query(`
        INSERT INTO episode_ratings (
            episode_id,
            source,
            average_rating,
            num_votes
        )
        SELECT
            e.id,
            'imdb',
            s.average_rating,
            s.num_votes
        FROM staging_episode_ratings s
        JOIN episodes e
            ON e.imdb_id = s.imdb_id
        WHERE e.is_active = TRUE
            AND NOT EXISTS (
                SELECT 1
                FROM episode_ratings r
                WHERE r.episode_id = e.id
                    AND r.source = 'imdb'
            )
    `);

    console.log(
        `Episode ratings inserted: ${inserted.rowCount}`
    );

    const updated = await client.query(`
        UPDATE episode_ratings r
        SET
            average_rating = s.average_rating,
            num_votes = s.num_votes,
            updated_at = NOW()
        FROM staging_episode_ratings s
        JOIN episodes e
            ON e.imdb_id = s.imdb_id
        WHERE r.episode_id = e.id
            AND r.source = 'imdb'
            AND e.is_active = TRUE
            AND (
                r.average_rating,
                r.num_votes
            ) IS DISTINCT FROM (
                s.average_rating,
                s.num_votes
            )
    `);

    console.log(
        `Episode ratings updated: ${updated.rowCount}`
    );
}
