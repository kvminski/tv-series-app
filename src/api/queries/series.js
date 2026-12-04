import pool from "../../db.js";

import {
    loadMetadataConfig,
} from "../../metadata/config.js";

import {
    buildArtworkStoragePath,
} from "../../metadata/repositories/artwork.js";

export function serializeArtwork(file, provider) {
    if (!file || !provider) {
        return null;
    }

    try {
        const expectedPath = buildArtworkStoragePath(
            provider,
            file.contentHash,
            file.mimeType
        );

        if (file.storagePath !== expectedPath) {
            return null;
        }

        return {
            url: `/artwork/${expectedPath}`,
            width: file.width,
            height: file.height,
            mimeType: file.mimeType,
        };
    } catch {
        return null;
    }
}

export function serializeRating(averageRating, numVotes) {
    if (
        averageRating === null ||
        averageRating === undefined ||
        numVotes === null ||
        numVotes === undefined
    ) {
        return null;
    }

    return {
        averageRating: Number(averageRating),
        numVotes: Number(numVotes),
    };
}

export async function getSeriesDetails(
    imdbId,
    client = pool,
    { env = process.env } = {}
) {
    const { displayProvider } = loadMetadataConfig(env);

    const { rows } = await client.query(`
        SELECT
            t.id,
            t.imdb_id,
            t.primary_title,
            t.original_title,
            t.title_type,
            t.start_year,
            t.end_year,
            t.runtime_minutes,

            ts.season_count,
            ts.episode_count,

            r.average_rating AS imdb_rating,
            r.num_votes AS imdb_votes,

            p.code AS metadata_provider,

            sm.external_id,
            sm.name,
            sm.original_name,
            sm.overview,
            sm.original_language,
            sm.spoken_languages,
            sm.origin_countries,
            sm.production_countries,
            sm.first_air_date::text,
            sm.last_air_date::text,
            sm.status,
            sm.type AS metadata_type,
            sm.in_production,
            sm.season_count AS metadata_season_count,
            sm.episode_count AS metadata_episode_count,
            sm.genres,
            sm.networks,
            sm.creators,
            sm.average_rating AS provider_rating,
            sm.num_votes AS provider_votes,
            sm.metadata_language,
            sm.fetched_at,

            CASE
                WHEN pf.id IS NOT NULL THEN
                    jsonb_build_object(
                        'contentHash', pf.content_hash,
                        'storagePath', pf.storage_path,
                        'mimeType', pf.mime_type,
                        'width', pf.width,
                        'height', pf.height
                    )
            END AS poster,

            CASE
                WHEN bf.id IS NOT NULL THEN
                    jsonb_build_object(
                        'contentHash', bf.content_hash,
                        'storagePath', bf.storage_path,
                        'mimeType', bf.mime_type,
                        'width', bf.width,
                        'height', bf.height
                    )
            END AS backdrop

        FROM titles t

        LEFT JOIN title_statistics ts
            ON ts.title_id = t.id

        LEFT JOIN ratings r
            ON r.title_id = t.id
            AND r.source = 'imdb'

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

        LEFT JOIN artwork_references pr
            ON pr.series_mapping_id = sm.mapping_id
            AND pr.artwork_type = 'series_poster'

        LEFT JOIN artwork_files pf
            ON pf.id = pr.artwork_file_id
            AND pf.provider_id = p.id

        LEFT JOIN artwork_references br
            ON br.series_mapping_id = sm.mapping_id
            AND br.artwork_type = 'series_backdrop'

        LEFT JOIN artwork_files bf
            ON bf.id = br.artwork_file_id
            AND bf.provider_id = p.id

        WHERE t.imdb_id = $1
          AND t.is_active = true
          AND t.title_type IN ('tvSeries', 'tvMiniSeries')
    `, [imdbId, displayProvider]);

    const row = rows[0];

    if (!row) {
        return null;
    }

    const metadata = row.external_id === null
        ? null
        : {
            provider: row.metadata_provider,
            externalId: row.external_id,
            name: row.name,
            originalName: row.original_name,
            overview: row.overview,
            originalLanguage: row.original_language,
            spokenLanguages: row.spoken_languages,
            originCountries: row.origin_countries,
            productionCountries: row.production_countries,
            firstAirDate: row.first_air_date,
            lastAirDate: row.last_air_date,
            status: row.status,
            type: row.metadata_type,
            inProduction: row.in_production,
            seasonCount: row.metadata_season_count,
            episodeCount: row.metadata_episode_count,
            genres: row.genres,
            networks: row.networks,
            creators: row.creators,
            language: row.metadata_language,
            fetchedAt: row.fetched_at,
        };

    return {
        id: String(row.id),
        imdbId: row.imdb_id,
        primaryTitle: row.primary_title,
        originalTitle: row.original_title,
        titleType: row.title_type,
        startYear: row.start_year,
        endYear: row.end_year,
        runtimeMinutes: row.runtime_minutes,

        seasonCount: Number(row.season_count ?? 0),
        episodeCount: Number(row.episode_count ?? 0),

        ratings: {
            imdb: serializeRating(
                row.imdb_rating,
                row.imdb_votes
            ),
            tmdb: serializeRating(
                row.provider_rating,
                row.provider_votes
            ),
        },

        metadata,

        artwork: {
            poster: serializeArtwork(
                row.poster,
                row.metadata_provider
            ),
            backdrop: serializeArtwork(
                row.backdrop,
                row.metadata_provider
            ),
        },
    };
}