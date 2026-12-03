
const MIME_EXTENSIONS = Object.freeze({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
});

function validateHash(contentHash) {
    if (
        typeof contentHash !== "string" ||
        !/^[a-f0-9]{64}$/.test(contentHash)
    ) {
        throw new TypeError("Invalid artwork content hash");
    }
}

function validateTimestamp(value) {
    if (
        !(value instanceof Date) ||
        !Number.isFinite(value.getTime())
    ) {
        throw new TypeError("Invalid artwork timestamp");
    }
}

function validateInteger(value, minimum, maximum, name) {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new TypeError(`Invalid artwork ${name}`);
    }
}

export function buildArtworkStoragePath(
    providerCode,
    contentHash,
    mimeType
) {
    if (
        typeof providerCode !== "string" ||
        !/^[a-z][a-z0-9_]{0,31}$/.test(providerCode)
    ) {
        throw new TypeError("Invalid artwork provider code");
    }

    validateHash(contentHash);

    if (!Object.hasOwn(MIME_EXTENSIONS, mimeType)) {
        throw new TypeError("Unsupported artwork MIME type");
    }

    const extension = MIME_EXTENSIONS[mimeType];
    const prefix = contentHash.slice(0, 2);

    return `${providerCode}/${prefix}/${contentHash}.${extension}`;
}

export async function getArtworkFile(client, fileId) {
    const { rows } = await client.query(`
        SELECT *
        FROM artwork_files
        WHERE id = $1
    `, [fileId]);

    return rows[0] ?? null;
}

export async function getArtworkFileByHash(
    client,
    providerId,
    contentHash
) {
    validateHash(contentHash);

    const { rows } = await client.query(`
        SELECT *
        FROM artwork_files
        WHERE provider_id = $1
          AND content_hash = $2
    `, [providerId, contentHash]);

    return rows[0] ?? null;
}

// Must be called inside a transaction.
// The caller must verify the physical file before registration.
export async function registerArtworkFile(
    client,
    providerId,
    file,
    { verifiedAt = new Date() } = {}
) {
    if (!file || typeof file !== "object") {
        throw new TypeError("Invalid artwork file");
    }

    validateHash(file.contentHash);
    validateTimestamp(verifiedAt);

    validateInteger(
        file.sizeBytes, 1, 5242880, "file size"
    );

    validateInteger(
        file.width, 1, 10000, "width"
    );

    validateInteger(
        file.height, 1, 10000, "height"
    );

    const { rows: [provider] } = await client.query(`
        SELECT id, code, is_enabled
        FROM metadata_providers
        WHERE id = $1
        FOR SHARE
    `, [providerId]);

    if (!provider) {
        throw new Error("Metadata provider not found");
    }

    if (!provider.is_enabled) {
        throw new Error("Metadata provider is disabled");
    }

    const storagePath = buildArtworkStoragePath(
        provider.code,
        file.contentHash,
        file.mimeType
    );

    if (
        file.storagePath !== undefined &&
        file.storagePath !== storagePath
    ) {
        throw new Error("Artwork storage path mismatch");
    }

    const { rows } = await client.query(`
        INSERT INTO artwork_files (
            provider_id,
            content_hash,
            storage_path,
            mime_type,
            size_bytes,
            width,
            height,
            downloaded_at,
            last_verified_at
        )
        VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $8
        )

        ON CONFLICT (provider_id, content_hash)
        DO UPDATE SET
            last_verified_at = GREATEST(
                artwork_files.last_verified_at,
                EXCLUDED.last_verified_at
            )

        WHERE ROW(
            artwork_files.storage_path,
            artwork_files.mime_type,
            artwork_files.size_bytes,
            artwork_files.width,
            artwork_files.height
        ) IS NOT DISTINCT FROM ROW(
            EXCLUDED.storage_path,
            EXCLUDED.mime_type,
            EXCLUDED.size_bytes,
            EXCLUDED.width,
            EXCLUDED.height
        )

        RETURNING *
    `, [
        providerId,
        file.contentHash,
        storagePath,
        file.mimeType,
        file.sizeBytes,
        file.width,
        file.height,
        verifiedAt,
    ]);

    if (rows.length === 0) {
        throw new Error("Artwork file identity conflict");
    }

    return rows[0];
}

// Call only after successful physical file verification.
export async function markArtworkFileVerified(
    client,
    fileId,
    verifiedAt = new Date()
) {
    validateTimestamp(verifiedAt);

    const { rows } = await client.query(`
        UPDATE artwork_files
        SET last_verified_at = GREATEST(
            last_verified_at,
            $2::timestamptz
        )
        WHERE id = $1
        RETURNING *
    `, [fileId, verifiedAt]);

    if (rows.length === 0) {
        throw new Error("Artwork file not found");
    }

    return rows[0];
}

export async function listUnreferencedArtworkFiles(
    client,
    providerId
) {
    const { rows } = await client.query(`
        SELECT f.*
        FROM artwork_files f
        WHERE f.provider_id = $1
          AND NOT EXISTS (
              SELECT 1
              FROM artwork_references r
              WHERE r.artwork_file_id = f.id
          )
        ORDER BY f.id
    `, [providerId]);

    return rows;
}

export async function getArtworkStorageStatistics(
    client,
    providerId
) {
    const { rows: [statistics] } = await client.query(`
        SELECT
            COUNT(*) AS file_count,

            COALESCE(
                SUM(f.size_bytes), 0
            ) AS total_bytes,

            COUNT(*) FILTER (
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM artwork_references r
                    WHERE r.artwork_file_id = f.id
                )
            ) AS unreferenced_file_count,

            COALESCE(
                SUM(f.size_bytes) FILTER (
                    WHERE NOT EXISTS (
                        SELECT 1
                        FROM artwork_references r
                        WHERE r.artwork_file_id = f.id
                    )
                ),
                0
            ) AS unreferenced_bytes

        FROM artwork_files f
        WHERE f.provider_id = $1
    `, [providerId]);

    return {
        fileCount: Number(statistics.file_count),
        totalBytes: Number(statistics.total_bytes),
        unreferencedFileCount:
            Number(statistics.unreferenced_file_count),
        unreferencedBytes:
            Number(statistics.unreferenced_bytes),
    };
}

import {
    ARTWORK_VARIANTS,
    DEFAULT_ARTWORK_VARIANTS,
} from "../artwork/config.js";

const OWNER_COLUMNS = Object.freeze({
    series_poster: "series_mapping_id",
    series_backdrop: "series_mapping_id",
    season_poster: "season_id",
    episode_still: "episode_id",
});

function getOwnerColumn(artworkType) {
    if (!Object.hasOwn(OWNER_COLUMNS, artworkType)) {
        throw new TypeError("Invalid artwork type");
    }

    return OWNER_COLUMNS[artworkType];
}

function validateArtworkTarget(artworkType, providerPath, variant) {
    getOwnerColumn(artworkType);

    if (
        typeof providerPath !== "string" ||
        providerPath.length > 255 ||
        !/^\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(providerPath)
    ) {
        throw new TypeError("Invalid artwork provider path");
    }

    if (!ARTWORK_VARIANTS[artworkType].includes(variant)) {
        throw new TypeError("Invalid artwork variant");
    }
}

export async function getArtworkReference(
    client,
    ownerId,
    artworkType
) {
    const ownerColumn = getOwnerColumn(artworkType);

    const { rows } = await client.query(`
        SELECT *
        FROM artwork_references
        WHERE ${ownerColumn} = $1
          AND artwork_type = $2
    `, [ownerId, artworkType]);

    return rows[0] ?? null;
}

export async function getArtworkReferenceById(
    client,
    referenceId
) {
    const { rows } = await client.query(`
        SELECT *
        FROM artwork_references
        WHERE id = $1
    `, [referenceId]);

    return rows[0] ?? null;
}

async function lockArtworkMapping(
    client,
    mappingId,
    expectedRevision
) {
    const { rows: [mapping] } = await client.query(`
        SELECT m.*, p.code AS provider_code, p.is_enabled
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

    return mapping;
}

async function requireArtworkOwner(
    client,
    mappingId,
    ownerId,
    artworkType
) {
    const ownerColumn = getOwnerColumn(artworkType);

    let query;

    switch (ownerColumn) {
        case "series_mapping_id":
            query = `
                SELECT mapping_id
                FROM series_metadata
                WHERE mapping_id = $1
                  AND mapping_id = $2
            `;
            break;

        case "season_id":
            query = `
                SELECT id
                FROM season_metadata
                WHERE id = $1
                  AND mapping_id = $2
            `;
            break;

        case "episode_id":
            query = `
                SELECT e.id
                FROM episode_metadata e
                JOIN season_metadata s
                    ON s.id = e.season_id
                WHERE e.id = $1
                  AND s.mapping_id = $2
            `;
            break;
    }

    const { rows } = await client.query(
        query,
        [ownerId, mappingId]
    );

    if (rows.length === 0) {
        throw new Error("Artwork owner does not belong to series");
    }
}

// Must be called inside a transaction.
export async function saveArtworkReference(
    client,
    mappingId,
    expectedRevision,
    ownerId,
    artworkType,
    providerPath,
    {
        variant = DEFAULT_ARTWORK_VARIANTS[artworkType],
    } = {}
) {
    validateArtworkTarget(
        artworkType, providerPath, variant
    );

    await lockArtworkMapping(
        client, mappingId, expectedRevision
    );

    await requireArtworkOwner(
        client, mappingId, ownerId, artworkType
    );

    const ownerColumn = getOwnerColumn(artworkType);

    const { rows } = await client.query(`
        WITH timestamp_value AS (
            SELECT clock_timestamp() AS value
        )
        INSERT INTO artwork_references (
            ${ownerColumn},
            artwork_type,
            provider_path,
            variant,
            created_at,
            updated_at,
            last_checked_at
        )
        SELECT
            $1, $2, $3, $4,
            value, value, value
        FROM timestamp_value

        ON CONFLICT (${ownerColumn}, artwork_type)
        WHERE ${ownerColumn} IS NOT NULL

        DO UPDATE SET
            provider_path = EXCLUDED.provider_path,
            variant = EXCLUDED.variant,

            updated_at = CASE
                WHEN ROW(
                    artwork_references.provider_path,
                    artwork_references.variant
                ) IS DISTINCT FROM ROW(
                    EXCLUDED.provider_path,
                    EXCLUDED.variant
                )
                THEN GREATEST(
                    artwork_references.updated_at,
                    EXCLUDED.updated_at
                )
                ELSE artwork_references.updated_at
            END,

            last_checked_at = GREATEST(
                artwork_references.last_checked_at,
                EXCLUDED.last_checked_at
            )

        RETURNING *
    `, [
        ownerId,
        artworkType,
        providerPath,
        variant,
    ]);

    return rows[0];
}

// Must be called inside a transaction.
// Attach only a successfully verified physical file.
export async function attachArtworkFile(
    client,
    mappingId,
    expectedRevision,
    referenceId,
    fileId,
    expectedProviderPath,
    expectedVariant
) {
    const mapping = await lockArtworkMapping(
        client, mappingId, expectedRevision
    );

    const { rows: [reference] } = await client.query(`
        SELECT *
        FROM artwork_references
        WHERE id = $1
        FOR UPDATE
    `, [referenceId]);

    if (!reference) {
        throw new Error("Artwork reference not found");
    }

    const ownerColumn = getOwnerColumn(
        reference.artwork_type
    );

    await requireArtworkOwner(
        client,
        mappingId,
        reference[ownerColumn],
        reference.artwork_type
    );

    if (
        reference.provider_path !== expectedProviderPath ||
        reference.variant !== expectedVariant
    ) {
        throw new Error("Artwork reference target changed");
    }

    const { rows: [file] } = await client.query(`
        SELECT *
        FROM artwork_files
        WHERE id = $1
        FOR SHARE
    `, [fileId]);

    if (!file) {
        throw new Error("Artwork file not found");
    }

    if (file.provider_id !== mapping.provider_id) {
        throw new Error("Artwork file provider mismatch");
    }

    const { rows } = await client.query(`
        UPDATE artwork_references
        SET
            artwork_file_id = $2,
            stored_provider_path = provider_path,
            stored_variant = variant,

            updated_at = CASE
                WHEN ROW(
                    artwork_file_id,
                    stored_provider_path,
                    stored_variant
                ) IS DISTINCT FROM ROW(
                    $2::bigint,
                    provider_path,
                    variant
                )
                THEN GREATEST(
                    updated_at,
                    clock_timestamp()
                )
                ELSE updated_at
            END,

            last_checked_at = GREATEST(
                created_at,
                last_checked_at,
                clock_timestamp()
            )

        WHERE id = $1
        RETURNING *
    `, [referenceId, fileId]);

    return rows[0];
}

export async function listArtworkReferences(
    client,
    mappingId
) {
    const { rows } = await client.query(`
        SELECT
            r.*,
            f.storage_path,
            f.content_hash,
            f.mime_type,
            f.size_bytes,
            f.width,
            f.height,

            (
                r.artwork_file_id IS NULL
                OR r.provider_path IS DISTINCT FROM
                    r.stored_provider_path
                OR r.variant IS DISTINCT FROM
                    r.stored_variant
            ) AS needs_download

        FROM artwork_references r

        LEFT JOIN artwork_files f
            ON f.id = r.artwork_file_id

        LEFT JOIN episode_metadata e
            ON e.id = r.episode_id

        LEFT JOIN season_metadata s
            ON s.id = COALESCE(r.season_id, e.season_id)

        WHERE r.series_mapping_id = $1
           OR s.mapping_id = $1

        ORDER BY r.id
    `, [mappingId]);

    return rows;
}

export async function listPendingArtworkReferences(
    client,
    mappingId
) {
    const references = await listArtworkReferences(
        client, mappingId
    );

    return references.filter(
        reference => reference.needs_download
    );
}
