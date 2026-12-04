import pool from "../../db.js";

import {
    loadMetadataConfig,
} from "../../metadata/config.js";

import {
    serializeArtwork,
    serializeRating,
} from "./series.js";

export async function enrichRanking(
    ranking,
    client = pool,
    { env = process.env } = {}
) {
    const { displayProvider } = loadMetadataConfig(env);

    if (ranking.items.length === 0) {
        return ranking;
    }

    const metadataById = new Map();

    if (displayProvider !== "none") {
        const ids = ranking.items.map(item => item.id);

        const { rows } = await client.query(`
            SELECT
                m.title_id::text AS title_id,
                p.code AS provider,

                sm.external_id,
                sm.original_language,
                sm.origin_countries,
                sm.production_countries,
                sm.status,
                sm.average_rating,
                sm.num_votes,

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

            FROM series_provider_mappings m

            JOIN titles t
                ON t.id = m.title_id
                AND t.is_active = true

            JOIN metadata_providers p
                ON p.id = m.provider_id
                AND p.code = $2
                AND p.is_enabled = true

            JOIN series_metadata sm
                ON sm.mapping_id = m.id

            LEFT JOIN artwork_references ar
                ON ar.series_mapping_id = m.id
                AND ar.artwork_type = 'series_poster'

            LEFT JOIN artwork_files f
                ON f.id = ar.artwork_file_id
                AND f.provider_id = p.id

            WHERE m.title_id = ANY($1::bigint[])
              AND m.match_status = 'matched'
              AND m.review_required = false
        `, [ids, displayProvider]);

        for (const row of rows) {
            metadataById.set(String(row.title_id), row);
        }
    }

    return {
        ...ranking,

        items: ranking.items.map(item => {
            const row = metadataById.get(String(item.id));

            return {
                ...item,

                metadata: row
                    ? {
                        provider: row.provider,
                        externalId: row.external_id,
                        originalLanguage: row.original_language,
                        originCountries: row.origin_countries,
                        productionCountries: row.production_countries,
                        status: row.status,

                        rating: serializeRating(
                            row.average_rating,
                            row.num_votes
                        ),
                    }
                    : null,

                artwork: {
                    poster: serializeArtwork(
                        row?.poster,
                        row?.provider
                    ),
                },
            };
        }),
    };
}