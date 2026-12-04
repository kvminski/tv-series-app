import pool from "../../db.js";

import {
    loadMetadataConfig,
} from "../../metadata/config.js";

import {
    serializeArtwork,
} from "./series.js";

async function findSeriesMapping(
    imdbId,
    client,
    env
) {
    const { displayProvider } = loadMetadataConfig(env);

    const { rows } = await client.query(`
        SELECT
            t.imdb_id,
            sm.mapping_id,
            p.code AS provider

        FROM titles t

        LEFT JOIN metadata_providers p
            ON p.code = $2
            AND p.is_enabled = true

        LEFT JOIN series_provider_mappings m
            ON m.title_id = t.id
            AND m.provider_id = p.id
            AND m.match_status = 'matched'
            AND m.review_required = false

        LEFT JOIN series_metadata sm
            ON sm.mapping_id = m.id

        WHERE t.imdb_id = $1
          AND t.is_active = true
          AND t.title_type IN ('tvSeries', 'tvMiniSeries')
    `, [imdbId, displayProvider]);

    return rows[0] ?? null;
}

function serializeSeason(row, provider) {
    return {
        id: String(row.id),
        externalId: row.external_id,
        seasonNumber: row.season_number,
        name: row.name,
        overview: row.overview,
        airDate: row.air_date,
        episodeCount: row.episode_count,

        artwork: {
            poster: serializeArtwork(
                row.poster,
                provider
            ),
        },
    };
}

function serializeEpisode(row, provider) {
    return {
        id: String(row.id),
        externalId: row.external_id,
        episodeNumber: row.episode_number,
        name: row.name,
        overview: row.overview,
        airDate: row.air_date,
        runtimeMinutes: row.runtime_minutes,

        artwork: {
            still: serializeArtwork(
                row.still,
                provider
            ),
        },
    };
}

async function querySeasons(
    client,
    mappingId,
    seasonNumber = null
) {
    const { rows } = await client.query(`
        SELECT
            s.id,
            s.external_id,
            s.season_number,
            s.name,
            s.overview,
            s.air_date::text,
            s.episode_count,

            CASE
                WHEN f.id IS NOT NULL THEN
                    jsonb_build_object(
                        'contentHash', f.content_hash,
                        'storagePath', f.storage_path,
                        'mimeType', f.mime_type,
                        'width', f.width,
                        'height', f.height
                    )
            END AS poster

        FROM season_metadata s

        JOIN series_metadata sm
            ON sm.mapping_id = s.mapping_id

        LEFT JOIN artwork_references ar
            ON ar.season_id = s.id
            AND ar.artwork_type = 'season_poster'

        LEFT JOIN artwork_files f
            ON f.id = ar.artwork_file_id
            AND f.provider_id = sm.provider_id

        WHERE s.mapping_id = $1
          AND s.season_number > 0
          AND ($2::integer IS NULL OR s.season_number = $2)

        ORDER BY s.season_number
    `, [mappingId, seasonNumber]);

    return rows;
}

export async function getSeriesSeasons(
    imdbId,
    client = pool,
    { env = process.env } = {}
) {
    const mapping = await findSeriesMapping(
        imdbId,
        client,
        env
    );

    if (!mapping) {
        return null;
    }

    if (!mapping.mapping_id) {
        return {
            imdbId,
            provider: null,
            seasons: [],
        };
    }

    const rows = await querySeasons(
        client,
        mapping.mapping_id
    );

    return {
        imdbId,
        provider: mapping.provider,
        seasons: rows.map(row =>
            serializeSeason(row, mapping.provider)
        ),
    };
}

export async function getSeasonDetails(
    imdbId,
    seasonNumber,
    client = pool,
    { env = process.env } = {}
) {
    if (
        !Number.isSafeInteger(seasonNumber) ||
        seasonNumber < 1 ||
        seasonNumber > 2147483647
    ) {
        throw new TypeError("Invalid season number");
    }

    const mapping = await findSeriesMapping(
        imdbId,
        client,
        env
    );

    if (!mapping?.mapping_id) {
        return null;
    }

    const seasons = await querySeasons(
        client,
        mapping.mapping_id,
        seasonNumber
    );

    const season = seasons[0];

    if (!season) {
        return null;
    }

    const { rows } = await client.query(`
        SELECT
            e.id,
            e.external_id,
            e.episode_number,
            e.name,
            e.overview,
            e.air_date::text,
            e.runtime_minutes,

            CASE
                WHEN f.id IS NOT NULL THEN
                    jsonb_build_object(
                        'contentHash', f.content_hash,
                        'storagePath', f.storage_path,
                        'mimeType', f.mime_type,
                        'width', f.width,
                        'height', f.height
                    )
            END AS still

        FROM episode_metadata e

        JOIN season_metadata s
            ON s.id = e.season_id

        JOIN series_metadata sm
            ON sm.mapping_id = s.mapping_id

        LEFT JOIN artwork_references ar
            ON ar.episode_id = e.id
            AND ar.artwork_type = 'episode_still'

        LEFT JOIN artwork_files f
            ON f.id = ar.artwork_file_id
            AND f.provider_id = sm.provider_id

        WHERE e.season_id = $1

        ORDER BY e.episode_number
    `, [season.id]);

    return {
        imdbId,
        provider: mapping.provider,

        ...serializeSeason(
            season,
            mapping.provider
        ),

        episodes: rows.map(row =>
            serializeEpisode(row, mapping.provider)
        ),
    };
}