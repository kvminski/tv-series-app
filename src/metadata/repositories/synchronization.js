
const OPERATIONS = Object.freeze([
    "matching",
    "metadata",
    "artwork",
    "full",
]);

const FINAL_STATUSES = Object.freeze([
    "completed",
    "partial",
    "failed",
    "interrupted",
]);

function validateOperation(operation, allowFull = true) {
    if (
        !OPERATIONS.includes(operation) ||
        (!allowFull && operation === "full")
    ) {
        throw new TypeError("Invalid synchronization operation");
    }
}

function validateFinalStatus(status) {
    if (!FINAL_STATUSES.includes(status)) {
        throw new TypeError("Invalid synchronization final status");
    }
}

function validateCount(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > 2147483647
    ) {
        throw new TypeError("Invalid synchronization counter");
    }

    return value;
}

function validateError(errorCode, errorMessage) {
    if (
        errorCode !== null &&
        (
            typeof errorCode !== "string" ||
            !/^[A-Z][A-Z0-9_]{0,63}$/.test(errorCode)
        )
    ) {
        throw new TypeError("Invalid synchronization error code");
    }

    if (
        errorMessage !== null &&
        (
            typeof errorMessage !== "string" ||
            errorMessage.trim().length === 0 ||
            errorMessage.length > 2000
        )
    ) {
        throw new TypeError("Invalid synchronization error message");
    }
}

function serializeSummary(summary) {
    if (
        !summary ||
        typeof summary !== "object" ||
        Array.isArray(summary)
    ) {
        throw new TypeError("Invalid synchronization summary");
    }

    const serialized = JSON.stringify(summary);

    if (Buffer.byteLength(serialized, "utf8") > 65536) {
        throw new TypeError("Synchronization summary is too large");
    }

    return serialized;
}

export async function getSyncRun(client, runId) {
    const { rows } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        WHERE id = $1
    `, [runId]);

    return rows[0] ?? null;
}

export async function getActiveSyncRun(client, providerId) {
    const { rows } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        WHERE provider_id = $1
          AND status = 'running'
    `, [providerId]);

    return rows[0] ?? null;
}

export async function listSyncRuns(
    client,
    providerId,
    { limit = 20 } = {}
) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 200
    ) {
        throw new TypeError("Invalid synchronization history limit");
    }

    const { rows } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        WHERE provider_id = $1
        ORDER BY started_at DESC, id DESC
        LIMIT $2
    `, [providerId, limit]);

    return rows;
}

// Must be called inside a transaction.
export async function startSyncRun(
    client,
    providerId,
    operation
) {
    validateOperation(operation);

    const { rows: [provider] } = await client.query(`
        SELECT id, is_enabled
        FROM metadata_providers
        WHERE id = $1
        FOR UPDATE
    `, [providerId]);

    if (!provider) {
        throw new Error("Metadata provider not found");
    }

    if (!provider.is_enabled) {
        throw new Error("Metadata provider is disabled");
    }

    const { rows } = await client.query(`
        INSERT INTO metadata_sync_runs (
            provider_id,
            operation,
            started_at
        )
        VALUES ($1, $2, clock_timestamp())

        ON CONFLICT (provider_id)
        WHERE status = 'running'
        DO NOTHING

        RETURNING *
    `, [providerId, operation]);

    if (rows.length === 0) {
        throw new Error("Synchronization is already running");
    }

    return rows[0];
}

// Must be called inside a transaction.
// Counters represent increments, not cumulative totals.
export async function recordSyncProgress(
    client,
    runId,
    {
        updatedCount = 0,
        unchangedCount = 0,
        skippedCount = 0,
        failedCount = 0,
        apiRequestCount = 0,
        artworkRequestCount = 0,
        downloadedBytes = 0,
    } = {}
) {
    const counts = [
        updatedCount,
        unchangedCount,
        skippedCount,
        failedCount,
        apiRequestCount,
        artworkRequestCount,
    ].map(validateCount);

    if (
        !Number.isSafeInteger(downloadedBytes) ||
        downloadedBytes < 0
    ) {
        throw new TypeError("Invalid downloaded byte count");
    }

    const processedCount = validateCount(
        updatedCount +
        unchangedCount +
        skippedCount +
        failedCount
    );

    const { rows } = await client.query(`
        UPDATE metadata_sync_runs
        SET
            updated_count = updated_count + $2,
            unchanged_count = unchanged_count + $3,
            skipped_count = skipped_count + $4,
            failed_count = failed_count + $5,
            api_request_count = api_request_count + $6,
            artwork_request_count = artwork_request_count + $7,
            downloaded_bytes = downloaded_bytes + $8,
            processed_count = processed_count + $9
        WHERE id = $1
          AND status = 'running'
        RETURNING *
    `, [
        runId,
        ...counts,
        downloadedBytes,
        processedCount,
    ]);

    if (rows.length === 0) {
        throw new Error("Active synchronization run not found");
    }

    return rows[0];
}

// Must be called inside a transaction.
export async function finishSyncRun(
    client,
    runId,
    status,
    {
        errorCode = null,
        errorMessage = null,
        summary = {},
    } = {}
) {
    validateFinalStatus(status);
    validateError(errorCode, errorMessage);

    const serializedSummary = serializeSummary(summary);

    if (
        status === "completed" &&
        (errorCode !== null || errorMessage !== null)
    ) {
        throw new Error("Completed synchronization cannot contain errors");
    }

    const { rows: [run] } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        WHERE id = $1
        FOR UPDATE
    `, [runId]);

    if (!run || run.status !== "running") {
        throw new Error("Active synchronization run not found");
    }

    if (status === "completed" && run.failed_count > 0) {
        throw new Error("Synchronization contains failed items");
    }

    const { rows: [activeState] } = await client.query(`
        SELECT mapping_id
        FROM metadata_sync_state
        WHERE last_run_id = $1
          AND status = 'running'
        LIMIT 1
    `, [runId]);

    if (activeState) {
        throw new Error("Synchronization contains unfinished items");
    }

    const { rows } = await client.query(`
        UPDATE metadata_sync_runs
        SET
            status = $2,
            finished_at = GREATEST(
                started_at,
                clock_timestamp()
            ),
            error_code = $3,
            error_message = $4,
            summary = $5::jsonb
        WHERE id = $1
          AND status = 'running'
        RETURNING *
    `, [
        runId,
        status,
        errorCode,
        errorMessage,
        serializedSummary,
    ]);

    return rows[0];
}

export async function getSyncState(
    client,
    mappingId,
    operation
) {
    validateOperation(operation, false);

    const { rows } = await client.query(`
        SELECT *
        FROM metadata_sync_state
        WHERE mapping_id = $1
          AND operation = $2
    `, [mappingId, operation]);

    return rows[0] ?? null;
}

export async function listSyncStates(
    client,
    mappingId
) {
    const { rows } = await client.query(`
        SELECT *
        FROM metadata_sync_state
        WHERE mapping_id = $1
        ORDER BY operation
    `, [mappingId]);

    return rows;
}

async function requireActiveRun(
    client,
    runId,
    operation
) {
    validateOperation(operation, false);

    const { rows: [run] } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        WHERE id = $1
        FOR UPDATE
    `, [runId]);

    if (!run || run.status !== "running") {
        throw new Error("Active synchronization run not found");
    }

    if (
        run.operation !== "full" &&
        run.operation !== operation
    ) {
        throw new Error("Synchronization operation mismatch");
    }

    return run;
}

// Must be called inside a transaction.
export async function startSyncAttempt(
    client,
    runId,
    mappingId,
    operation
) {
    const run = await requireActiveRun(
        client, runId, operation
    );

    const { rows: [mapping] } = await client.query(`
        SELECT
            m.*,
            p.is_enabled,
            t.is_active
        FROM series_provider_mappings m
        JOIN metadata_providers p
            ON p.id = m.provider_id
        JOIN titles t
            ON t.id = m.title_id
        WHERE m.id = $1
        FOR UPDATE OF m
    `, [mappingId]);

    if (!mapping) {
        throw new Error("Series mapping not found");
    }

    if (mapping.provider_id !== run.provider_id) {
        throw new Error("Synchronization provider mismatch");
    }

    if (!mapping.is_enabled) {
        throw new Error("Metadata provider is disabled");
    }

    if (!mapping.is_active) {
        throw new Error("IMDb title is inactive");
    }

    if (
        operation !== "matching" &&
        (
            mapping.match_status !== "matched" ||
            mapping.review_required
        )
    ) {
        throw new Error("Series mapping is not eligible for synchronization");
    }

    const { rows } = await client.query(`
        WITH timestamp_value AS (
            SELECT GREATEST(
                clock_timestamp(),
                $4::timestamptz
            ) AS value
        )
        INSERT INTO metadata_sync_state (
            mapping_id,
            operation,
            status,
            last_run_id,
            attempt_count,
            last_attempt_at,
            created_at,
            updated_at
        )
        SELECT
            $1, $2, 'running', $3, 1,
            value, value, value
        FROM timestamp_value

        ON CONFLICT (mapping_id, operation)
        DO UPDATE SET
            status = 'running',
            last_run_id = EXCLUDED.last_run_id,

            attempt_count =
                metadata_sync_state.attempt_count + 1,

            last_attempt_at = GREATEST(
                metadata_sync_state.updated_at,
                EXCLUDED.last_attempt_at
            ),

            last_finished_at = NULL,
            last_error_code = NULL,
            last_error_message = NULL,

            updated_at = GREATEST(
                metadata_sync_state.updated_at,
                EXCLUDED.updated_at
            )

        WHERE metadata_sync_state.status <> 'running'

        RETURNING *
    `, [
        mappingId,
        operation,
        runId,
        run.started_at,
    ]);

    if (rows.length === 0) {
        throw new Error("Synchronization attempt is already running");
    }

    return rows[0];
}

// Must be called inside a transaction.
export async function finishSyncAttempt(
    client,
    runId,
    mappingId,
    operation,
    expectedAttemptCount,
    status,
    {
        errorCode = null,
        errorMessage = null,
    } = {}
) {
    validateFinalStatus(status);
    validateError(errorCode, errorMessage);
    validateCount(expectedAttemptCount);

    if (expectedAttemptCount === 0) {
        throw new TypeError("Invalid synchronization attempt");
    }

    if (
        status === "completed" &&
        (errorCode !== null || errorMessage !== null)
    ) {
        throw new Error("Completed synchronization cannot contain errors");
    }

    await requireActiveRun(
        client, runId, operation
    );

    const { rows } = await client.query(`
        WITH timestamp_value AS (
            SELECT clock_timestamp() AS value
        )
        UPDATE metadata_sync_state AS s
        SET
            status = $5,

            last_finished_at = GREATEST(
                s.updated_at,
                timestamp_value.value
            ),

            last_success_at = CASE
                WHEN $5 = 'completed'
                THEN GREATEST(
                    s.updated_at,
                    timestamp_value.value
                )
                ELSE s.last_success_at
            END,

            consecutive_failure_count = CASE
                WHEN $5 = 'completed' THEN 0
                ELSE s.consecutive_failure_count + 1
            END,

            last_error_code = $6,
            last_error_message = $7,

            updated_at = GREATEST(
                s.updated_at,
                timestamp_value.value
            )

        FROM timestamp_value

        WHERE s.mapping_id = $1
          AND s.operation = $2
          AND s.last_run_id = $3
          AND s.attempt_count = $4
          AND s.status = 'running'

        RETURNING s.*
    `, [
        mappingId,
        operation,
        runId,
        expectedAttemptCount,
        status,
        errorCode,
        errorMessage,
    ]);

    if (rows.length === 0) {
        throw new Error("Active synchronization attempt not found");
    }

    return rows[0];
}

export async function listSyncStatesByStatus(
    client,
    providerId,
    operation,
    status
) {
    validateOperation(operation, false);

    if (
        !["pending", "running", ...FINAL_STATUSES]
            .includes(status)
    ) {
        throw new TypeError("Invalid synchronization state status");
    }

    const { rows } = await client.query(`
        SELECT
            s.*,
            t.imdb_id,
            t.primary_title,
            t.is_active
        FROM metadata_sync_state s
        JOIN series_provider_mappings m
            ON m.id = s.mapping_id
        JOIN titles t
            ON t.id = m.title_id
        WHERE m.provider_id = $1
          AND s.operation = $2
          AND s.status = $3
        ORDER BY s.mapping_id
    `, [providerId, operation, status]);

    return rows;
}
