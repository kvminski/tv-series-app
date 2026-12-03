
const CONTENT_COLUMNS = Object.freeze([
    "name",
    "original_name",
    "overview",
    "original_language",
    "spoken_languages",
    "origin_countries",
    "production_countries",
    "first_air_date",
    "last_air_date",
    "status",
    "type",
    "in_production",
    "season_count",
    "episode_count",
    "genres",
    "networks",
    "creators",
    "average_rating",
    "num_votes",
    "metadata_language",
]);

function normalizeCodes(values, pattern) {
    if (!Array.isArray(values)) {
        throw new TypeError("Invalid metadata code collection");
    }

    for (const value of values) {
        if (typeof value !== "string" || !pattern.test(value)) {
            throw new TypeError("Invalid metadata code");
        }
    }

    return [...new Set(values)].sort();
}

function serializeCollection(values) {
    if (!Array.isArray(values)) {
        throw new TypeError("Invalid metadata collection");
    }

    return JSON.stringify(values);
}

export async function getSeriesMetadata(client, mappingId) {
    const { rows } = await client.query(`
        SELECT *
        FROM series_metadata
        WHERE mapping_id = $1
    `, [mappingId]);

    return rows[0] ?? null;
}

// Must be called inside a transaction.
export async function saveSeriesMetadata(
    client,
    mappingId,
    expectedRevision,
    series,
    {
        language = "en-US",
        fetchedAt = new Date(),
    } = {}
) {
    if (
        !series ||
        typeof series.name !== "string" ||
        series.name.trim() === ""
    ) {
        throw new TypeError("Invalid series metadata");
    }

    if (
        !(fetchedAt instanceof Date) ||
        !Number.isFinite(fetchedAt.getTime())
    ) {
        throw new TypeError("Invalid metadata fetch timestamp");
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
        series.provider !== mapping.provider_code ||
        !Number.isSafeInteger(series.providerId) ||
        series.providerId <= 0 ||
        String(series.providerId) !== mapping.external_id
    ) {
        throw new Error("Series metadata identity mismatch");
    }

    const averageRating = series.averageRating ?? null;
    const numVotes = series.numVotes ?? null;

    if (
        averageRating !== null &&
        (
            typeof averageRating !== "number" ||
            !Number.isFinite(averageRating) ||
            averageRating < 0 ||
            averageRating > 10
        )
    ) {
        throw new TypeError("Invalid provider rating");
    }

    if (
        numVotes !== null &&
        (
            !Number.isSafeInteger(numVotes) ||
            numVotes < 0 ||
            numVotes > 2147483647
        )
    ) {
        throw new TypeError("Invalid provider vote count");
    }

    if (
        averageRating !== null &&
        (numVotes === null || numVotes === 0)
    ) {
        throw new Error("Provider rating requires positive votes");
    }

    const values = [
        series.name,
        series.originalName ?? null,
        series.overview ?? null,
        series.originalLanguage ?? null,

        normalizeCodes(
            series.spokenLanguages ?? [],
            /^[a-z]{2,3}$/
        ),

        normalizeCodes(
            series.originCountries ?? [],
            /^[A-Z]{2}$/
        ),

        normalizeCodes(
            series.productionCountries ?? [],
            /^[A-Z]{2}$/
        ),

        series.firstAirDate ?? null,
        series.lastAirDate ?? null,
        series.status ?? null,
        series.type ?? null,
        series.inProduction ?? null,
        series.seasonCount ?? null,
        series.episodeCount ?? null,

        serializeCollection(series.genres ?? []),
        serializeCollection(series.networks ?? []),
        serializeCollection(series.creators ?? []),

        averageRating,
        numVotes,
        language,
    ];

    const columns = [
        "mapping_id",
        "provider_id",
        "external_id",
        ...CONTENT_COLUMNS,
        "fetched_at",
        "created_at",
        "updated_at",
    ];

    const params = [
        mapping.id,
        mapping.provider_id,
        mapping.external_id,
        ...values,
        fetchedAt,
    ];

    const fetchParameter = `$${params.length}`;

    const placeholders = [
        ...params.map((_, index) => `$${index + 1}`),
        `LEAST(clock_timestamp(), ${fetchParameter}::timestamptz)`,
        `LEAST(clock_timestamp(), ${fetchParameter}::timestamptz)`,
    ];

    const assignments = CONTENT_COLUMNS.map(
        column => `${column} = EXCLUDED.${column}`
    );

    const currentContent = CONTENT_COLUMNS.map(
        column => `series_metadata.${column}`
    ).join(", ");

    const incomingContent = CONTENT_COLUMNS.map(
        column => `EXCLUDED.${column}`
    ).join(", ");

    const { rows } = await client.query(`
        INSERT INTO series_metadata (
            ${columns.join(", ")}
        )
        VALUES (
            ${placeholders.join(", ")}
        )
        ON CONFLICT (mapping_id)
        DO UPDATE SET
            ${assignments.join(", ")},

            fetched_at = EXCLUDED.fetched_at,

            updated_at = CASE
                WHEN ROW(${currentContent})
                    IS DISTINCT FROM ROW(${incomingContent})
                THEN GREATEST(
                    series_metadata.updated_at,
                    EXCLUDED.updated_at
                )
                ELSE series_metadata.updated_at
            END

        WHERE EXCLUDED.fetched_at > series_metadata.fetched_at

        RETURNING *
    `, params);

    return rows[0] ?? getSeriesMetadata(client, mappingId);
}
