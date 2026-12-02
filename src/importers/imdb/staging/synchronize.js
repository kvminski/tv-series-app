import {
    synchronizeEpisodes,
    synchronizeEpisodeRatings,
} from './synchronize-episodes.js';

import {
    refreshTitleStatistics,
} from '../../../statistics/refresh.js';

import {
    refreshTitleRankings,
} from '../../../ranking/refresh.js';


async function synchronizeTitles(client) {
    const inserted = await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            original_title,
            is_adult,
            start_year,
            end_year,
            runtime_minutes,
            is_active
        )
        SELECT
            s.imdb_id,
            s.title_type,
            s.primary_title,
            s.original_title,
            s.is_adult,
            s.start_year,
            s.end_year,
            s.runtime_minutes,
            TRUE
        FROM staging_titles s
        WHERE NOT EXISTS (
            SELECT 1
            FROM titles t
            WHERE t.imdb_id = s.imdb_id
        )
    `);

    const updated = await client.query(`
        UPDATE titles t
        SET
            title_type = s.title_type,
            primary_title = s.primary_title,
            original_title = s.original_title,
            is_adult = s.is_adult,
            start_year = s.start_year,
            end_year = s.end_year,
            runtime_minutes = s.runtime_minutes,
            is_active = TRUE
        FROM staging_titles s
        WHERE t.imdb_id = s.imdb_id
            AND (
                t.title_type,
                t.primary_title,
                t.original_title,
                t.is_adult,
                t.start_year,
                t.end_year,
                t.runtime_minutes,
                t.is_active
            ) IS DISTINCT FROM (
                s.title_type,
                s.primary_title,
                s.original_title,
                s.is_adult,
                s.start_year,
                s.end_year,
                s.runtime_minutes,
                TRUE
            )
    `);

    const deactivated = await client.query(`
        UPDATE titles t
        SET is_active = FALSE
        WHERE t.is_active = TRUE
            AND NOT EXISTS (
                SELECT 1
                FROM staging_titles s
                WHERE s.imdb_id = t.imdb_id
            )
    `);

    console.log(`Titles inserted: ${inserted.rowCount}`);
    console.log(`Titles updated: ${updated.rowCount}`);
    console.log(`Titles deactivated: ${deactivated.rowCount}`);
}


async function synchronizeGenres(client) {
    const inserted = await client.query(`
        INSERT INTO genres (name)
        SELECT DISTINCT s.genre_name
        FROM staging_title_genres s
        WHERE NOT EXISTS (
            SELECT 1
            FROM genres g
            WHERE g.name = s.genre_name
        )
    `);

    console.log(`Genres inserted: ${inserted.rowCount}`);
}


async function synchronizeTitleGenres(client) {
    const deleted = await client.query(`
        DELETE FROM title_genres tg
        USING titles t, genres g
        WHERE tg.title_id = t.id
            AND tg.genre_id = g.id
            AND NOT EXISTS (
                SELECT 1
                FROM staging_title_genres s
                WHERE s.imdb_id = t.imdb_id
                    AND s.genre_name = g.name
            )
    `);

    const inserted = await client.query(`
        INSERT INTO title_genres (
            title_id,
            genre_id
        )
        SELECT
            t.id,
            g.id
        FROM staging_title_genres s
        JOIN titles t
            ON t.imdb_id = s.imdb_id
        JOIN genres g
            ON g.name = s.genre_name
        WHERE NOT EXISTS (
            SELECT 1
            FROM title_genres tg
            WHERE tg.title_id = t.id
                AND tg.genre_id = g.id
        )
    `);

    console.log(`Title genres deleted: ${deleted.rowCount}`);
    console.log(`Title genres inserted: ${inserted.rowCount}`);
}


async function synchronizeRatings(client) {
    const deleted = await client.query(`
        DELETE FROM ratings r
        USING titles t
        WHERE r.title_id = t.id
            AND r.source = 'imdb'
            AND NOT EXISTS (
                SELECT 1
                FROM staging_ratings s
                WHERE s.imdb_id = t.imdb_id
            )
    `);

    const inserted = await client.query(`
        INSERT INTO ratings (
            title_id,
            source,
            average_rating,
            num_votes
        )
        SELECT
            t.id,
            'imdb',
            s.average_rating,
            s.num_votes
        FROM staging_ratings s
        JOIN titles t
            ON t.imdb_id = s.imdb_id
        WHERE NOT EXISTS (
            SELECT 1
            FROM ratings r
            WHERE r.title_id = t.id
                AND r.source = 'imdb'
        )
    `);

    const updated = await client.query(`
        UPDATE ratings r
        SET
            average_rating = s.average_rating,
            num_votes = s.num_votes,
            updated_at = NOW()
        FROM staging_ratings s
        JOIN titles t
            ON t.imdb_id = s.imdb_id
        WHERE r.title_id = t.id
            AND r.source = 'imdb'
            AND (
                r.average_rating,
                r.num_votes
            ) IS DISTINCT FROM (
                s.average_rating,
                s.num_votes
            )
    `);

    console.log(`Ratings deleted: ${deleted.rowCount}`);
    console.log(`Ratings inserted: ${inserted.rowCount}`);
    console.log(`Ratings updated: ${updated.rowCount}`);
}


async function synchronizeAliases(client) {
    const deleted = await client.query(`
        DELETE FROM title_aliases a
        USING titles t
        WHERE a.title_id = t.id
            AND a.source = 'imdb'
            AND NOT EXISTS (
                SELECT 1
                FROM staging_title_aliases s
                WHERE s.imdb_id = t.imdb_id
                    AND s.ordering = a.ordering
            )
    `);

    const inserted = await client.query(`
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
        SELECT
            t.id,
            'imdb',
            s.ordering,
            s.title,
            s.region,
            s.language,
            s.types,
            s.attributes,
            s.is_original_title
        FROM staging_title_aliases s
        JOIN titles t
            ON t.imdb_id = s.imdb_id
        WHERE NOT EXISTS (
            SELECT 1
            FROM title_aliases a
            WHERE a.title_id = t.id
                AND a.source = 'imdb'
                AND a.ordering = s.ordering
        )
    `);

    const updated = await client.query(`
        UPDATE title_aliases a
        SET
            title = s.title,
            region = s.region,
            language = s.language,
            types = s.types,
            attributes = s.attributes,
            is_original_title = s.is_original_title
        FROM staging_title_aliases s
        JOIN titles t
            ON t.imdb_id = s.imdb_id
        WHERE a.title_id = t.id
            AND a.source = 'imdb'
            AND a.ordering = s.ordering
            AND (
                a.title,
                a.region,
                a.language,
                a.types,
                a.attributes,
                a.is_original_title
            ) IS DISTINCT FROM (
                s.title,
                s.region,
                s.language,
                s.types,
                s.attributes,
                s.is_original_title
            )
    `);

    console.log(`Aliases deleted: ${deleted.rowCount}`);
    console.log(`Aliases inserted: ${inserted.rowCount}`);
    console.log(`Aliases updated: ${updated.rowCount}`);
}


async function analyzeStaging(client) {
    await client.query('ANALYZE staging_titles');
    await client.query('ANALYZE staging_title_genres');
    await client.query('ANALYZE staging_ratings');
    await client.query('ANALYZE staging_title_aliases');
}


export async function synchronizeStaging(
    client,
    {
        includeEpisodes = false,
        refreshStatistics = false,
        refreshRankings = false,
    } = {}
) {
    if (refreshStatistics && !includeEpisodes) {
        throw new Error(
            'Refreshing title statistics requires episode synchronization.'
        );
    }

    if (refreshRankings && !refreshStatistics) {
        throw new Error(
            'Refreshing title rankings requires title statistics refresh.'
        );
    }

    console.log('Preparing staging statistics...');

    await analyzeStaging(client);

    console.log('Starting database synchronization...');
    console.log(`Include episodes: ${includeEpisodes}`);
    console.log(`Refresh title statistics: ${refreshStatistics}`);
    console.log(`Refresh title rankings: ${refreshRankings}`);

    await client.query('BEGIN');

    try {
        await synchronizeTitles(client);
        await synchronizeGenres(client);
        await synchronizeTitleGenres(client);
        await synchronizeRatings(client);
        await synchronizeAliases(client);

        if (includeEpisodes) {
            await synchronizeEpisodes(client);
            await synchronizeEpisodeRatings(client);
        }

        if (refreshStatistics) {
            await refreshTitleStatistics(client);
        }

        if (refreshRankings) {
            await refreshTitleRankings(client);
        }

        await client.query('COMMIT');

        console.log('Database synchronization completed successfully.');

    } catch (error) {
        await client.query('ROLLBACK');

        console.error('Database synchronization rolled back.');

        throw error;
    }
}
