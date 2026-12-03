
BEGIN;

CREATE TABLE series_metadata (
    mapping_id BIGINT PRIMARY KEY,
    provider_id SMALLINT NOT NULL,
    external_id TEXT NOT NULL,

    name TEXT NOT NULL,
    original_name TEXT,
    overview TEXT,

    original_language TEXT,
    spoken_languages TEXT[] NOT NULL DEFAULT '{}',

    origin_countries TEXT[] NOT NULL DEFAULT '{}',
    production_countries TEXT[] NOT NULL DEFAULT '{}',

    first_air_date DATE,
    last_air_date DATE,

    status TEXT,
    type TEXT,
    in_production BOOLEAN,

    season_count INTEGER,
    episode_count INTEGER,

    genres JSONB NOT NULL DEFAULT '[]'::JSONB,
    networks JSONB NOT NULL DEFAULT '[]'::JSONB,
    creators JSONB NOT NULL DEFAULT '[]'::JSONB,

    average_rating NUMERIC(5, 3),
    num_votes INTEGER,

    metadata_language TEXT NOT NULL,

    fetched_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT series_metadata_mapping_fk
        FOREIGN KEY (mapping_id, provider_id, external_id)
        REFERENCES series_provider_mappings (
            id,
            provider_id,
            external_id
        )
        ON DELETE CASCADE
        ON UPDATE RESTRICT,

    CONSTRAINT series_metadata_name_check
        CHECK (
            CHAR_LENGTH(name) BETWEEN 1 AND 1000
            AND name = BTRIM(name)
            AND name ~ '[^[:space:]]'
        ),

    CONSTRAINT series_metadata_original_name_check
        CHECK (
            original_name IS NULL
            OR (
                CHAR_LENGTH(original_name) BETWEEN 1 AND 1000
                AND original_name = BTRIM(original_name)
                AND original_name ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT series_metadata_overview_check
        CHECK (
            overview IS NULL
            OR (
                CHAR_LENGTH(overview) BETWEEN 1 AND 50000
                AND overview ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT series_metadata_original_language_check
        CHECK (
            original_language IS NULL
            OR original_language ~ '^[a-z]{2,3}$'
        ),

    CONSTRAINT series_metadata_spoken_languages_check
        CHECK (
            CARDINALITY(spoken_languages) <= 100
            AND COALESCE(ARRAY_NDIMS(spoken_languages), 1) = 1
            AND ARRAY_POSITION(spoken_languages, NULL) IS NULL
            AND ARRAY_TO_STRING(spoken_languages, ',')
                ~ '^([a-z]{2,3}(,[a-z]{2,3})*)?$'
        ),

    CONSTRAINT series_metadata_origin_countries_check
        CHECK (
            CARDINALITY(origin_countries) <= 100
            AND COALESCE(ARRAY_NDIMS(origin_countries), 1) = 1
            AND ARRAY_POSITION(origin_countries, NULL) IS NULL
            AND ARRAY_TO_STRING(origin_countries, ',')
                ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
        ),

    CONSTRAINT series_metadata_production_countries_check
        CHECK (
            CARDINALITY(production_countries) <= 100
            AND COALESCE(ARRAY_NDIMS(production_countries), 1) = 1
            AND ARRAY_POSITION(production_countries, NULL) IS NULL
            AND ARRAY_TO_STRING(production_countries, ',')
                ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
        ),

    CONSTRAINT series_metadata_dates_check
        CHECK (
            first_air_date IS NULL
            OR last_air_date IS NULL
            OR last_air_date >= first_air_date
        ),

    CONSTRAINT series_metadata_status_check
        CHECK (
            status IS NULL
            OR (
                CHAR_LENGTH(status) BETWEEN 1 AND 100
                AND status = BTRIM(status)
                AND status ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT series_metadata_type_check
        CHECK (
            type IS NULL
            OR (
                CHAR_LENGTH(type) BETWEEN 1 AND 100
                AND type = BTRIM(type)
                AND type ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT series_metadata_season_count_check
        CHECK (season_count >= 0),

    CONSTRAINT series_metadata_episode_count_check
        CHECK (episode_count >= 0),

    CONSTRAINT series_metadata_genres_check
        CHECK (
            JSONB_TYPEOF(genres) = 'array'
            AND OCTET_LENGTH(genres::TEXT) <= 32768
        ),

    CONSTRAINT series_metadata_networks_check
        CHECK (
            JSONB_TYPEOF(networks) = 'array'
            AND OCTET_LENGTH(networks::TEXT) <= 32768
        ),

    CONSTRAINT series_metadata_creators_check
        CHECK (
            JSONB_TYPEOF(creators) = 'array'
            AND OCTET_LENGTH(creators::TEXT) <= 32768
        ),

    CONSTRAINT series_metadata_rating_check
        CHECK (
            average_rating BETWEEN 0 AND 10
        ),

    CONSTRAINT series_metadata_votes_check
        CHECK (num_votes >= 0),

    CONSTRAINT series_metadata_rating_votes_check
        CHECK (
            average_rating IS NULL
            OR (
                num_votes IS NOT NULL
                AND num_votes > 0
            )
        ),

    CONSTRAINT series_metadata_language_check
        CHECK (
            metadata_language
                ~ '^[a-z]{2,3}(-[A-Z]{2})?$'
        ),

    CONSTRAINT series_metadata_timestamps_check
        CHECK (
            updated_at >= created_at
            AND fetched_at >= updated_at
        )
);

CREATE INDEX series_metadata_original_language_idx
    ON series_metadata (original_language);

CREATE INDEX series_metadata_spoken_languages_idx
    ON series_metadata USING GIN (spoken_languages);

CREATE INDEX series_metadata_origin_countries_idx
    ON series_metadata USING GIN (origin_countries);

CREATE INDEX series_metadata_production_countries_idx
    ON series_metadata USING GIN (production_countries);

COMMIT;
