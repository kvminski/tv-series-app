
BEGIN;

CREATE TABLE metadata_providers (
    id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT metadata_providers_code_check
        CHECK (code ~ '^[a-z][a-z0-9_]{0,31}$'),

    CONSTRAINT metadata_providers_name_check
        CHECK (
            CHAR_LENGTH(name) BETWEEN 1 AND 128
            AND name = BTRIM(name)
            AND name ~ '[^[:space:]]'
        ),

    CONSTRAINT metadata_providers_timestamps_check
        CHECK (updated_at >= created_at)
);

CREATE TABLE series_provider_mappings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    title_id BIGINT NOT NULL
        REFERENCES titles(id)
        ON DELETE CASCADE,

    provider_id SMALLINT NOT NULL
        REFERENCES metadata_providers(id)
        ON DELETE RESTRICT,

    external_id TEXT,

    match_status TEXT NOT NULL DEFAULT 'pending',
    match_method TEXT,
    match_evidence JSONB NOT NULL DEFAULT '{}'::JSONB,

    last_match_status TEXT,
    last_match_evidence JSONB NOT NULL DEFAULT '{}'::JSONB,
    candidate_count INTEGER,
    last_match_attempt_at TIMESTAMPTZ,

    review_required BOOLEAN NOT NULL DEFAULT FALSE,
    revision BIGINT NOT NULL DEFAULT 0,

    matched_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT series_provider_mappings_title_provider_key
        UNIQUE (title_id, provider_id),

    CONSTRAINT series_provider_mappings_external_key
        UNIQUE (provider_id, external_id),

    CONSTRAINT series_provider_mappings_identity_key
        UNIQUE (id, provider_id, external_id),

    CONSTRAINT series_provider_mappings_external_id_check
        CHECK (
            external_id IS NULL
            OR (
                CHAR_LENGTH(external_id) BETWEEN 1 AND 128
                AND external_id !~ '[[:space:][:cntrl:]]'
            )
        ),

    CONSTRAINT series_provider_mappings_status_check
        CHECK (
            match_status IN (
                'pending',
                'matched',
                'not_found',
                'ambiguous',
                'review_required'
            )
        ),

    CONSTRAINT series_provider_mappings_method_check
        CHECK (
            match_method IS NULL
            OR match_method IN ('automatic', 'manual')
        ),

    CONSTRAINT series_provider_mappings_confirmed_state_check
        CHECK (
            (
                match_status = 'matched'
                AND external_id IS NOT NULL
                AND match_method IS NOT NULL
                AND matched_at IS NOT NULL
                AND match_evidence <> '{}'::JSONB
            )
            OR
            (
                match_status <> 'matched'
                AND external_id IS NULL
                AND match_method IS NULL
                AND matched_at IS NULL
                AND match_evidence = '{}'::JSONB
            )
        ),

    CONSTRAINT series_provider_mappings_last_status_check
        CHECK (
            last_match_status IS NULL
            OR last_match_status IN (
                'matched',
                'not_found',
                'ambiguous',
                'review_required'
            )
        ),

    CONSTRAINT series_provider_mappings_evaluation_check
        CHECK (
            (
                last_match_status IS NULL
                AND candidate_count IS NULL
                AND last_match_attempt_at IS NULL
                AND last_match_evidence = '{}'::JSONB
            )
            OR
            (
                last_match_status IS NOT NULL
                AND candidate_count IS NOT NULL
                AND last_match_attempt_at IS NOT NULL
                AND last_match_evidence <> '{}'::JSONB
            )
        ),

    CONSTRAINT series_provider_mappings_candidate_count_check
        CHECK (
            CASE last_match_status
                WHEN 'matched' THEN candidate_count = 1
                WHEN 'not_found' THEN candidate_count = 0
                WHEN 'ambiguous' THEN candidate_count >= 2
                WHEN 'review_required' THEN candidate_count >= 1
                ELSE candidate_count IS NULL
            END
        ),

    CONSTRAINT series_provider_mappings_state_consistency_check
        CHECK (
            match_status = 'matched'
            OR match_status = COALESCE(
                last_match_status,
                'pending'
            )
        ),

    CONSTRAINT series_provider_mappings_review_check
        CHECK (
            NOT review_required
            OR (
                match_status = 'matched'
                AND last_match_status IS NOT NULL
                AND last_match_status IN (
                    'not_found',
                    'ambiguous',
                    'review_required'
                )
            )
        ),

    CONSTRAINT series_provider_mappings_revision_check
        CHECK (revision >= 0),

    CONSTRAINT series_provider_mappings_evidence_check
        CHECK (
            JSONB_TYPEOF(match_evidence) = 'object'
            AND JSONB_TYPEOF(last_match_evidence) = 'object'
        ),

    CONSTRAINT series_provider_mappings_evidence_size_check
        CHECK (
            OCTET_LENGTH(match_evidence::TEXT) <= 32768
            AND OCTET_LENGTH(last_match_evidence::TEXT) <= 32768
        ),

    CONSTRAINT series_provider_mappings_timestamps_check
        CHECK (
            updated_at >= created_at
            AND (
                matched_at IS NULL
                OR matched_at BETWEEN created_at AND updated_at
            )
            AND (
                last_match_attempt_at IS NULL
                OR last_match_attempt_at BETWEEN created_at AND updated_at
            )
        )
);

INSERT INTO metadata_providers (
    code,
    name,
    is_enabled
)
VALUES (
    'tmdb',
    'The Movie Database',
    TRUE
);

COMMIT;
