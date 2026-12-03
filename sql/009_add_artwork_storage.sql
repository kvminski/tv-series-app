
BEGIN;

CREATE TABLE artwork_files (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    provider_id SMALLINT NOT NULL
        REFERENCES metadata_providers(id)
        ON DELETE RESTRICT,

    content_hash TEXT NOT NULL,
    storage_path TEXT NOT NULL,

    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,

    downloaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT artwork_files_hash_key
        UNIQUE (provider_id, content_hash),

    CONSTRAINT artwork_files_storage_path_key
        UNIQUE (storage_path),

    CONSTRAINT artwork_files_hash_check
        CHECK (content_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT artwork_files_path_check
        CHECK (
            storage_path ~
                '^[a-z][a-z0-9_]{0,31}/[a-f0-9]{2}/[a-f0-9]{64}[.](jpg|png|webp)$'
            AND SPLIT_PART(storage_path, '/', 2)
                = LEFT(content_hash, 2)
            AND SPLIT_PART(
                SPLIT_PART(storage_path, '/', 3),
                '.',
                1
            ) = content_hash
        ),

    CONSTRAINT artwork_files_mime_type_check
        CHECK (
            mime_type IN (
                'image/jpeg',
                'image/png',
                'image/webp'
            )
        ),

    CONSTRAINT artwork_files_extension_check
        CHECK (
            (mime_type = 'image/jpeg' AND storage_path LIKE '%.jpg')
            OR
            (mime_type = 'image/png' AND storage_path LIKE '%.png')
            OR
            (mime_type = 'image/webp' AND storage_path LIKE '%.webp')
        ),

    CONSTRAINT artwork_files_size_check
        CHECK (size_bytes BETWEEN 1 AND 5242880),

    CONSTRAINT artwork_files_dimensions_check
        CHECK (
            width BETWEEN 1 AND 10000
            AND height BETWEEN 1 AND 10000
        ),

    CONSTRAINT artwork_files_timestamps_check
        CHECK (last_verified_at >= downloaded_at)
);

CREATE TABLE artwork_references (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    series_mapping_id BIGINT
        REFERENCES series_metadata(mapping_id)
        ON DELETE CASCADE,

    season_id BIGINT
        REFERENCES season_metadata(id)
        ON DELETE CASCADE,

    episode_id BIGINT
        REFERENCES episode_metadata(id)
        ON DELETE CASCADE,

    artwork_file_id BIGINT
        REFERENCES artwork_files(id)
        ON DELETE RESTRICT,

    artwork_type TEXT NOT NULL,
    provider_path TEXT NOT NULL,
    variant TEXT NOT NULL,

    stored_provider_path TEXT,
    stored_variant TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_checked_at TIMESTAMPTZ,

    CONSTRAINT artwork_references_owner_check
        CHECK (
            NUM_NONNULLS(
                series_mapping_id,
                season_id,
                episode_id
            ) = 1
        ),

    CONSTRAINT artwork_references_type_check
        CHECK (
            (
                series_mapping_id IS NOT NULL
                AND artwork_type IN (
                    'series_poster',
                    'series_backdrop'
                )
            )
            OR
            (
                season_id IS NOT NULL
                AND artwork_type = 'season_poster'
            )
            OR
            (
                episode_id IS NOT NULL
                AND artwork_type = 'episode_still'
            )
        ),

    CONSTRAINT artwork_references_provider_path_check
        CHECK (
            CHAR_LENGTH(provider_path) BETWEEN 1 AND 255
            AND provider_path ~ '^/[a-zA-Z0-9_-]+[.](jpg|jpeg|png|webp)$'
        ),

    CONSTRAINT artwork_references_variant_check
        CHECK (
            variant ~ '^[a-zA-Z0-9_-]{1,32}$'
        ),

    CONSTRAINT artwork_references_stored_state_check
        CHECK (
            (
                artwork_file_id IS NULL
                AND stored_provider_path IS NULL
                AND stored_variant IS NULL
            )
            OR
            (
                artwork_file_id IS NOT NULL
                AND stored_provider_path IS NOT NULL
                AND stored_variant IS NOT NULL
            )
        ),

    CONSTRAINT artwork_references_stored_path_check
        CHECK (
            stored_provider_path IS NULL
            OR (
                CHAR_LENGTH(stored_provider_path) BETWEEN 1 AND 255
                AND stored_provider_path ~
                    '^/[a-zA-Z0-9_-]+[.](jpg|jpeg|png|webp)$'
            )
        ),

    CONSTRAINT artwork_references_stored_variant_check
        CHECK (
            stored_variant IS NULL
            OR stored_variant ~ '^[a-zA-Z0-9_-]{1,32}$'
        ),

    CONSTRAINT artwork_references_timestamps_check
        CHECK (
            updated_at >= created_at
            AND (
                last_checked_at IS NULL
                OR last_checked_at >= created_at
            )
        )
);

CREATE UNIQUE INDEX artwork_references_series_type_key
    ON artwork_references (
        series_mapping_id,
        artwork_type
    )
    WHERE series_mapping_id IS NOT NULL;

CREATE UNIQUE INDEX artwork_references_season_type_key
    ON artwork_references (
        season_id,
        artwork_type
    )
    WHERE season_id IS NOT NULL;

CREATE UNIQUE INDEX artwork_references_episode_type_key
    ON artwork_references (
        episode_id,
        artwork_type
    )
    WHERE episode_id IS NOT NULL;

CREATE INDEX artwork_references_file_idx
    ON artwork_references (artwork_file_id);

COMMIT;
