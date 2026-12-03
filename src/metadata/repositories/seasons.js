
export async function getSeasonMetadata(
    client,
    mappingId,
    seasonNumber
) {
    const { rows } = await client.query(`
        SELECT *
        FROM season_metadata
        WHERE mapping_id = $1
          AND season_number = $2
    `, [mappingId, seasonNumber]);

    return rows[0] ?? null;
}

export async function listSeasonMetadata(client, mappingId) {
    const { rows } = await client.query(`
        SELECT *
        FROM season_metadata
        WHERE mapping_id = $1
        ORDER BY season_number
    `, [mappingId]);

    return rows;
}

// Must be called inside a transaction.
export async function saveSeasonMetadata(
    client,
    mappingId,
    expectedRevision,
    season,
    { fetchedAt = new Date() } = {}
) {
    if (
        !season ||
        !Number.isSafeInteger(season.providerId) ||
        season.providerId <= 0 ||
        !Number.isSafeInteger(season.seasonNumber) ||
        season.seasonNumber < 0 ||
        season.seasonNumber > 2147483647
    ) {
        throw new TypeError("Invalid season metadata");
    }

    if (
        !(fetchedAt instanceof Date) ||
        !Number.isFinite(fetchedAt.getTime())
    ) {
        throw new TypeError("Invalid metadata fetch timestamp");
    }

    const episodeCount = season.episodeCount ?? null;

    if (
        episodeCount !== null &&
        (
            !Number.isSafeInteger(episodeCount) ||
            episodeCount < 0 ||
            episodeCount > 2147483647
        )
    ) {
        throw new TypeError("Invalid season episode count");
    }

    const { rows: [mapping] } = await client.query(`
        SELECT
            m.*,
            p.code AS provider_code,
            p.is_enabled
        FROM series_provider_mappings m
        JOIN metadata_providers p
            ON p.id = m.provider_id
        WHERE m.id = $1
        FOR UPDATE OF m
    `, [mappingId]);

    if (!mapping) {
        throw new Error("Series mapping not found");
    }

    if (String(mapping.revision) !== String(expectedRevision)) {
        throw new Error("Series mapping revision conflict");
    }

    if (
        mapping.match_status !== "matched" ||
        mapping.review_required
    ) {
        throw new Error("Series mapping is not eligible for persistence");
    }

    if (!mapping.is_enabled) {
        throw new Error("Metadata provider is disabled");
    }

    if (
        season.provider !== mapping.provider_code ||
        !Number.isSafeInteger(season.seriesProviderId) ||
        String(season.seriesProviderId) !== mapping.external_id
    ) {
        throw new Error("Season parent identity mismatch");
    }

    const { rows: [parent] } = await client.query(`
        SELECT mapping_id
        FROM series_metadata
        WHERE mapping_id = $1
        FOR UPDATE
    `, [mappingId]);

    if (!parent) {
        throw new Error("Parent series metadata not found");
    }

    const externalId = String(season.providerId);

    const { rows: existing } = await client.query(`
        SELECT *
        FROM season_metadata
        WHERE mapping_id = $1
          AND (
              external_id = $2
              OR season_number = $3
          )
        FOR UPDATE
    `, [mappingId, externalId, season.seasonNumber]);

    for (const record of existing) {
        if (
            record.external_id !== externalId ||
            record.season_number !== season.seasonNumber
        ) {
            throw new Error("Season identity conflict");
        }
    }

    const { rows } = await client.query(`
        INSERT INTO season_metadata (
            mapping_id,
            external_id,
            season_number,
            name,
            overview,
            air_date,
            episode_count,
            fetched_at,
            created_at,
            updated_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            LEAST(clock_timestamp(), $8::timestamptz),
            LEAST(clock_timestamp(), $8::timestamptz)
        )
        ON CONFLICT (mapping_id, external_id)
        DO UPDATE SET
            name = EXCLUDED.name,
            overview = EXCLUDED.overview,
            air_date = EXCLUDED.air_date,
            episode_count = EXCLUDED.episode_count,
            fetched_at = EXCLUDED.fetched_at,

            updated_at = CASE
                WHEN ROW(
                    season_metadata.name,
                    season_metadata.overview,
                    season_metadata.air_date,
                    season_metadata.episode_count
                ) IS DISTINCT FROM ROW(
                    EXCLUDED.name,
                    EXCLUDED.overview,
                    EXCLUDED.air_date,
                    EXCLUDED.episode_count
                )
                THEN GREATEST(
                    season_metadata.updated_at,
                    EXCLUDED.updated_at
                )
                ELSE season_metadata.updated_at
            END

        WHERE EXCLUDED.fetched_at > season_metadata.fetched_at

        RETURNING *
    `, [
        mappingId,
        externalId,
        season.seasonNumber,
        season.name ?? null,
        season.overview ?? null,
        season.airDate ?? null,
        episodeCount,
        fetchedAt,
    ]);

    return rows[0] ?? getSeasonMetadata(
        client,
        mappingId,
        season.seasonNumber
    );
}
