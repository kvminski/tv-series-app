
export async function getEpisodeImdbMapping(
    client,
    episodeMetadataId
) {
    const { rows } = await client.query(`
        SELECT *
        FROM episode_imdb_mappings
        WHERE episode_metadata_id = $1
    `, [episodeMetadataId]);

    return rows[0] ?? null;
}

function serializeEvidence(evidence) {
    if (
        !evidence ||
        typeof evidence !== "object" ||
        Array.isArray(evidence) ||
        Object.keys(evidence).length === 0
    ) {
        throw new TypeError("Match evidence is required");
    }

    const serialized = JSON.stringify(evidence);

    if (Buffer.byteLength(serialized, "utf8") > 32768) {
        throw new TypeError("Match evidence is too large");
    }

    return serialized;
}

// Must be called inside a transaction.
export async function saveEpisodeImdbMapping(
    client,
    mappingId,
    expectedRevision,
    episodeMetadataId,
    imdbEpisodeId,
    {
        method,
        evidence,
    } = {}
) {
    if (!["automatic", "manual"].includes(method)) {
        throw new TypeError("Invalid episode match method");
    }

    const serializedEvidence = serializeEvidence(evidence);

    const { rows: [mapping] } = await client.query(`
        SELECT
            m.*,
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

    const { rows: [metadata] } = await client.query(`
        SELECT
            e.id,
            e.episode_number,
            s.season_number
        FROM episode_metadata e
        JOIN season_metadata s
            ON s.id = e.season_id
        WHERE e.id = $1
          AND s.mapping_id = $2
        FOR UPDATE OF e
    `, [episodeMetadataId, mappingId]);

    if (!metadata) {
        throw new Error("Episode metadata not found in series");
    }

    const { rows: [imdbEpisode] } = await client.query(`
        SELECT
            id,
            title_id,
            imdb_id,
            season_number,
            episode_number,
            is_active
        FROM episodes
        WHERE id = $1
        FOR SHARE
    `, [imdbEpisodeId]);

    if (!imdbEpisode) {
        throw new Error("IMDb episode not found");
    }

    if (!imdbEpisode.is_active) {
        throw new Error("IMDb episode is inactive");
    }

    if (
        String(imdbEpisode.title_id) !==
        String(mapping.title_id)
    ) {
        throw new Error("IMDb episode belongs to another series");
    }

    if (
        method === "automatic" &&
        (
            imdbEpisode.season_number !== metadata.season_number ||
            imdbEpisode.episode_number !== metadata.episode_number
        )
    ) {
        throw new Error("Automatic episode numbering mismatch");
    }

    const existing = await getEpisodeImdbMapping(
        client,
        episodeMetadataId
    );

    if (
        existing &&
        String(existing.imdb_episode_id) !== String(imdbEpisodeId)
    ) {
        throw new Error("Explicit episode remapping is required");
    }

    if (
        existing &&
        existing.match_method === "manual" &&
        method === "automatic"
    ) {
        return existing;
    }

    const { rows: [duplicate] } = await client.query(`
        SELECT em.episode_metadata_id
        FROM episode_imdb_mappings em
        JOIN episode_metadata e
            ON e.id = em.episode_metadata_id
        JOIN season_metadata s
            ON s.id = e.season_id
        JOIN series_provider_mappings m
            ON m.id = s.mapping_id
        WHERE em.imdb_episode_id = $1
          AND m.provider_id = $2
          AND em.episode_metadata_id <> $3
        LIMIT 1
    `, [
        imdbEpisodeId,
        mapping.provider_id,
        episodeMetadataId,
    ]);

    if (duplicate) {
        throw new Error("IMDb episode is already mapped for this provider");
    }

    const { rows } = await client.query(`
        WITH timestamp_value AS (
            SELECT clock_timestamp() AS value
        )
        INSERT INTO episode_imdb_mappings (
            episode_metadata_id,
            imdb_episode_id,
            match_method,
            match_evidence,
            matched_at,
            created_at,
            updated_at
        )
        SELECT
            $1,
            $2,
            $3,
            $4::jsonb,
            value,
            value,
            value
        FROM timestamp_value

        ON CONFLICT (episode_metadata_id)
        DO UPDATE SET
            match_method = EXCLUDED.match_method,
            match_evidence = EXCLUDED.match_evidence,

            matched_at = GREATEST(
                episode_imdb_mappings.updated_at,
                EXCLUDED.matched_at
            ),

            updated_at = GREATEST(
                episode_imdb_mappings.updated_at,
                EXCLUDED.updated_at
            )

        WHERE episode_imdb_mappings.imdb_episode_id =
            EXCLUDED.imdb_episode_id

          AND ROW(
              episode_imdb_mappings.match_method,
              episode_imdb_mappings.match_evidence
          ) IS DISTINCT FROM ROW(
              EXCLUDED.match_method,
              EXCLUDED.match_evidence
          )

        RETURNING *
    `, [
        episodeMetadataId,
        imdbEpisodeId,
        method,
        serializedEvidence,
    ]);

    return rows[0] ?? getEpisodeImdbMapping(
        client,
        episodeMetadataId
    );
}
