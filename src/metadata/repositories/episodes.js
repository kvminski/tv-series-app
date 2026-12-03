
export async function getEpisodeMetadata(
    client,
    seasonId,
    episodeNumber
) {
    const { rows } = await client.query(`
        SELECT *
        FROM episode_metadata
        WHERE season_id = $1
          AND episode_number = $2
    `, [seasonId, episodeNumber]);

    return rows[0] ?? null;
}

export async function listEpisodeMetadata(client, seasonId) {
    const { rows } = await client.query(`
        SELECT *
        FROM episode_metadata
        WHERE season_id = $1
        ORDER BY episode_number
    `, [seasonId]);

    return rows;
}

// Must be called inside a transaction.
export async function saveEpisodeMetadata(
    client,
    mappingId,
    expectedRevision,
    seasonId,
    episode,
    { fetchedAt = new Date() } = {}
) {
    if (
        !episode ||
        !Number.isSafeInteger(episode.providerId) ||
        episode.providerId <= 0 ||
        !Number.isSafeInteger(episode.episodeNumber) ||
        episode.episodeNumber < 0 ||
        episode.episodeNumber > 2147483647
    ) {
        throw new TypeError("Invalid episode metadata");
    }

    if (
        !(fetchedAt instanceof Date) ||
        !Number.isFinite(fetchedAt.getTime())
    ) {
        throw new TypeError("Invalid metadata fetch timestamp");
    }

    const runtimeMinutes = episode.runtimeMinutes ?? null;

    if (
        runtimeMinutes !== null &&
        (
            !Number.isSafeInteger(runtimeMinutes) ||
            runtimeMinutes < 0 ||
            runtimeMinutes > 2147483647
        )
    ) {
        throw new TypeError("Invalid episode runtime");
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
        episode.provider !== mapping.provider_code ||
        !Number.isSafeInteger(episode.seriesProviderId) ||
        String(episode.seriesProviderId) !== mapping.external_id
    ) {
        throw new Error("Episode series identity mismatch");
    }

    const { rows: [series] } = await client.query(`
        SELECT mapping_id
        FROM series_metadata
        WHERE mapping_id = $1
        FOR UPDATE
    `, [mappingId]);

    if (!series) {
        throw new Error("Parent series metadata not found");
    }

    const { rows: [season] } = await client.query(`
        SELECT *
        FROM season_metadata
        WHERE id = $1
          AND mapping_id = $2
        FOR UPDATE
    `, [seasonId, mappingId]);

    if (!season) {
        throw new Error("Parent season metadata not found");
    }

    if (
        !Number.isSafeInteger(episode.seasonProviderId) ||
        String(episode.seasonProviderId) !== season.external_id ||
        episode.seasonNumber !== season.season_number
    ) {
        throw new Error("Episode season identity mismatch");
    }

    const externalId = String(episode.providerId);

    const { rows: existing } = await client.query(`
        SELECT *
        FROM episode_metadata
        WHERE season_id = $1
          AND (
              external_id = $2
              OR episode_number = $3
          )
        FOR UPDATE
    `, [seasonId, externalId, episode.episodeNumber]);

    for (const record of existing) {
        if (
            record.external_id !== externalId ||
            record.episode_number !== episode.episodeNumber
        ) {
            throw new Error("Episode identity conflict");
        }
    }

    const { rows } = await client.query(`
        INSERT INTO episode_metadata (
            season_id,
            external_id,
            episode_number,
            name,
            overview,
            air_date,
            runtime_minutes,
            fetched_at,
            created_at,
            updated_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            LEAST(clock_timestamp(), $8::timestamptz),
            LEAST(clock_timestamp(), $8::timestamptz)
        )
        ON CONFLICT (season_id, external_id)
        DO UPDATE SET
            name = EXCLUDED.name,
            overview = EXCLUDED.overview,
            air_date = EXCLUDED.air_date,
            runtime_minutes = EXCLUDED.runtime_minutes,
            fetched_at = EXCLUDED.fetched_at,

            updated_at = CASE
                WHEN ROW(
                    episode_metadata.name,
                    episode_metadata.overview,
                    episode_metadata.air_date,
                    episode_metadata.runtime_minutes
                ) IS DISTINCT FROM ROW(
                    EXCLUDED.name,
                    EXCLUDED.overview,
                    EXCLUDED.air_date,
                    EXCLUDED.runtime_minutes
                )
                THEN GREATEST(
                    episode_metadata.updated_at,
                    EXCLUDED.updated_at
                )
                ELSE episode_metadata.updated_at
            END

        WHERE EXCLUDED.fetched_at > episode_metadata.fetched_at

        RETURNING *
    `, [
        seasonId,
        externalId,
        episode.episodeNumber,
        episode.name ?? null,
        episode.overview ?? null,
        episode.airDate ?? null,
        runtimeMinutes,
        fetchedAt,
    ]);

    return rows[0] ?? getEpisodeMetadata(
        client,
        seasonId,
        episode.episodeNumber
    );
}
