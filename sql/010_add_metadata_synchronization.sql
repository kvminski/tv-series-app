
BEGIN;

CREATE TABLE metadata_sync_runs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    provider_id SMALLINT NOT NULL
        REFERENCES metadata_providers(id)
        ON DELETE RESTRICT,

    operation TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,

    processed_count INTEGER NOT NULL DEFAULT 0,
    updated_count INTEGER NOT NULL DEFAULT 0,
    unchanged_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,

    api_request_count INTEGER NOT NULL DEFAULT 0,
    artwork_request_count INTEGER NOT NULL DEFAULT 0,
    downloaded_bytes BIGINT NOT NULL DEFAULT 0,

    error_code TEXT,
    error_message TEXT,

    summary JSONB NOT NULL DEFAULT '{}'::JSONB,

    CONSTRAINT metadata_sync_runs_provider_key
        UNIQUE (id, provider_id),

    CONSTRAINT metadata_sync_runs_operation_check
        CHECK (
            operation IN (
                'matching',
                'metadata',
                'artwork',
                'full'
            )
        ),

    CONSTRAINT metadata_sync_runs_status_check
        CHECK (
            status IN (
                'running',
                'completed',
                'partial',
                'failed',
                'interrupted'
            )
        ),

    CONSTRAINT metadata_sync_runs_completion_check
        CHECK (
            (
                status = 'running'
                AND finished_at IS NULL
            )
            OR
            (
                status <> 'running'
                AND finished_at IS NOT NULL
            )
        ),

    CONSTRAINT metadata_sync_runs_timestamps_check
        CHECK (
            finished_at IS NULL
            OR finished_at >= started_at
        ),

    CONSTRAINT metadata_sync_runs_counts_check
        CHECK (
            processed_count >= 0
            AND updated_count >= 0
            AND unchanged_count >= 0
            AND skipped_count >= 0
            AND failed_count >= 0
            AND api_request_count >= 0
            AND artwork_request_count >= 0
            AND downloaded_bytes >= 0
        ),

    CONSTRAINT metadata_sync_runs_processed_count_check
        CHECK (
            processed_count::BIGINT =
                updated_count::BIGINT
                + unchanged_count::BIGINT
                + skipped_count::BIGINT
                + failed_count::BIGINT
        ),

    CONSTRAINT metadata_sync_runs_completed_check
        CHECK (
            status <> 'completed'
            OR failed_count = 0
        ),

    CONSTRAINT metadata_sync_runs_error_code_check
        CHECK (
            error_code IS NULL
            OR error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'
        ),

    CONSTRAINT metadata_sync_runs_error_message_check
        CHECK (
            error_message IS NULL
            OR (
                CHAR_LENGTH(error_message) BETWEEN 1 AND 2000
                AND error_message ~ '[^[:space:]]'
            )
        ),

    CONSTRAINT metadata_sync_runs_summary_check
        CHECK (
            JSONB_TYPEOF(summary) = 'object'
            AND OCTET_LENGTH(summary::TEXT) <= 65536
        )
);

CREATE TABLE metadata_sync_state (
    mapping_id BIGINT NOT NULL
        REFERENCES series_provider_mappings(id)
        ON DELETE CASCADE,

    operation TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',

    last_run_id BIGINT
        REFERENCES metadata_sync_runs(id)
        ON DELETE SET NULL,

    attempt_count INTEGER NOT NULL DEFAULT 0,
    consecutive_failure_count INTEGER NOT NULL DEFAULT 0,

    last_attempt_at TIMESTAMPTZ,
    last_success_at TIMESTAMPTZ,
    last_finished_at TIMESTAMPTZ,

    last_error_code TEXT,
    last_error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (mapping_id, operation),

    CONSTRAINT metadata_sync_state_operation_check
        CHECK (
            operation IN (
                'matching',
                'metadata',
                'artwork'
            )
        ),

    CONSTRAINT metadata_sync_state_status_check
        CHECK (
            status IN (
                'pending',
                'running',
                'completed',
                'partial',
                'failed',
                'interrupted'
            )
        ),

    CONSTRAINT metadata_sync_state_counts_check
        CHECK (
            attempt_count >= 0
            AND consecutive_failure_count >= 0
            AND consecutive_failure_count <= attempt_count
        ),

    CONSTRAINT metadata_sync_state_pending_check
        CHECK (
            (
                status = 'pending'
                AND attempt_count = 0
                AND last_run_id IS NULL
                AND last_attempt_at IS NULL
                AND last_success_at IS NULL
                AND last_finished_at IS NULL
                AND last_error_code IS NULL
                AND last_error_message IS NULL
            )
            OR
            (
                status <> 'pending'
                AND attempt_count > 0
                AND last_attempt_at IS NOT NULL
            )
        ),

    CONSTRAINT metadata_sync_state_completion_check
        CHECK (
            (
                status IN ('pending', 'running')
                AND last_finished_at IS NULL
            )
            OR
            (
                status IN (
                    'completed',
                    'partial',
                    'failed',
                    'interrupted'
                )
                AND last_finished_at IS NOT NULL
            )
        ),

    CONSTRAINT metadata_sync_state_success_check
        CHECK (
            status <> 'completed'
            OR (
                last_success_at IS NOT NULL
                AND last_finished_at IS NOT NULL
                AND last_success_at = last_finished_at
                AND consecutive_failure_count = 0
                AND last_error_code IS NULL
                AND last_error_message IS NULL
            )
        ),

    CONSTRAINT metadata_sync_state_timestamps_check
        CHECK (
            updated_at >= created_at
            AND (
                last_attempt_at IS NULL
                OR last_attempt_at BETWEEN created_at AND updated_at
            )
            AND (
                last_success_at IS NULL
                OR last_success_at BETWEEN created_at AND updated_at
            )
            AND (
                last_finished_at IS NULL
                OR last_finished_at BETWEEN last_attempt_at AND updated_at
            )
            AND (
                last_finished_at IS NULL
                OR last_success_at IS NULL
                OR last_success_at <= last_finished_at
            )
        ),

    CONSTRAINT metadata_sync_state_error_code_check
        CHECK (
            last_error_code IS NULL
            OR last_error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'
        ),

    CONSTRAINT metadata_sync_state_error_message_check
        CHECK (
            last_error_message IS NULL
            OR (
                CHAR_LENGTH(last_error_message) BETWEEN 1 AND 2000
                AND last_error_message ~ '[^[:space:]]'
            )
        )
);

CREATE INDEX metadata_sync_runs_provider_started_idx
    ON metadata_sync_runs (
        provider_id,
        started_at DESC
    );

CREATE INDEX metadata_sync_runs_status_idx
    ON metadata_sync_runs (status);

CREATE UNIQUE INDEX metadata_sync_runs_active_key
    ON metadata_sync_runs (provider_id)
    WHERE status = 'running';

CREATE INDEX metadata_sync_state_status_idx
    ON metadata_sync_state (operation, status);

CREATE INDEX metadata_sync_state_last_run_idx
    ON metadata_sync_state (last_run_id);

COMMIT;
