
BEGIN;

CREATE TABLE season_metadata (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    mapping_id BIGINT NOT NULL
        REFERENCES series_metadata(mapping_id)
        ON DELETE CASCADE,

    external_id TEXT NOT NULL,
    season_number INTEGER NOT NULL,

    name TEXT,
    overview TEXT,
    air_date DATE,
    episode_count INTEGER,

    fetched_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT season_metadata_external_key
        UNIQUE (mapping_id, external_id),

    CONSTRAINT season_metadata_number_key
        UNIQUE (mapping_id, season_number),

    CONSTRAINT season_metadata_external_id_check
        CHECK (
            CHAR_LENGTH(external_id) BETWEEN 1 AND 128
            AND external_id !~ '[[:space:][:cntrl:]]'
        ),

    CONSTRAINT season_metadata_number_check
        CHECK (season_number >= 0),

    CONSTRAINT season_metadata_name_check
        CHECK (
            name IS NULL
            OR (
                CHAR_LENGTH(name) BETWEEN 1 AND 1000
                AND name = BTRIM(name)
                AND name ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT season_metadata_overview_check
        CHECK (
            overview IS NULL
            OR (
                CHAR_LENGTH(overview) BETWEEN 1 AND 50000
                AND overview ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT season_metadata_episode_count_check
        CHECK (episode_count >= 0),

    CONSTRAINT season_metadata_timestamps_check
        CHECK (
            updated_at >= created_at
            AND fetched_at >= updated_at
        )
);

CREATE TABLE episode_metadata (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    season_id BIGINT NOT NULL
        REFERENCES season_metadata(id)
        ON DELETE CASCADE,

    external_id TEXT NOT NULL,
    episode_number INTEGER NOT NULL,

    name TEXT,
    overview TEXT,
    air_date DATE,
    runtime_minutes INTEGER,

    fetched_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT episode_metadata_external_key
        UNIQUE (season_id, external_id),

    CONSTRAINT episode_metadata_number_key
        UNIQUE (season_id, episode_number),

    CONSTRAINT episode_metadata_external_id_check
        CHECK (
            CHAR_LENGTH(external_id) BETWEEN 1 AND 128
            AND external_id !~ '[[:space:][:cntrl:]]'
        ),

    CONSTRAINT episode_metadata_number_check
        CHECK (episode_number >= 0),

    CONSTRAINT episode_metadata_name_check
        CHECK (
            name IS NULL
            OR (
                CHAR_LENGTH(name) BETWEEN 1 AND 1000
                AND name = BTRIM(name)
                AND name ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT episode_metadata_overview_check
        CHECK (
            overview IS NULL
            OR (
                CHAR_LENGTH(overview) BETWEEN 1 AND 50000
                AND overview ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT episode_metadata_runtime_check
        CHECK (runtime_minutes >= 0),

    CONSTRAINT episode_metadata_timestamps_check
        CHECK (
            updated_at >= created_at
            AND fetched_at >= updated_at
        )
);

CREATE TABLE episode_imdb_mappings (
    episode_metadata_id BIGINT PRIMARY KEY
        REFERENCES episode_metadata(id)
        ON DELETE CASCADE,

    imdb_episode_id BIGINT NOT NULL
        REFERENCES episodes(id)
        ON DELETE CASCADE,

    match_method TEXT NOT NULL,
    match_evidence JSONB NOT NULL,

    matched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT episode_imdb_mappings_method_check
        CHECK (
            match_method IN ('automatic', 'manual')
        ),

    CONSTRAINT episode_imdb_mappings_evidence_check
        CHECK (
            JSONB_TYPEOF(match_evidence) = 'object'
            AND match_evidence <> '{}'::JSONB
            AND OCTET_LENGTH(match_evidence::TEXT) <= 32768
        ),

    CONSTRAINT episode_imdb_mappings_timestamps_check
        CHECK (
            updated_at >= created_at
            AND matched_at BETWEEN created_at AND updated_at
        )
);

CREATE INDEX episode_imdb_mappings_imdb_episode_idx
    ON episode_imdb_mappings (imdb_episode_id);

COMMIT;
