
import assert from "node:assert/strict";

export async function testSynchronization(client, runner) {
    const { check, expectError } = runner;

    const { rows: [mapping] } = await client.query(`
        SELECT m.id, m.provider_id
        FROM series_provider_mappings AS m
        JOIN metadata_providers AS p
            ON p.id = m.provider_id
        WHERE p.code = 'tmdb'
          AND m.match_status = 'matched'
        LIMIT 1
    `);

    const { rows: [foreignProvider] } = await client.query(`
        SELECT id
        FROM metadata_providers
        WHERE code = 'qa_provider'
    `);

    const insertRun = `
        INSERT INTO metadata_sync_runs (
            provider_id,
            operation
        )
        VALUES ($1, $2)
        RETURNING *
    `;

    let runId;
    let foreignRunId;
    let matchingRunId;

    await check("Valid synchronization run", async () => {
        const { rows: [run] } = await client.query(
            insertRun,
            [mapping.provider_id, "full"]
        );

        runId = run.id;

        assert.equal(run.status, "running");
        assert.equal(run.finished_at, null);
        assert.equal(run.processed_count, 0);
        assert.equal(run.downloaded_bytes, "0");
    });

    await check("Concurrent provider run rejected", async () => {
        await expectError(
            insertRun,
            [mapping.provider_id, "metadata"],
            "23505",
            "metadata_sync_runs_active_key"
        );
    });

    await check("Independent provider run allowed", async () => {
        const { rows: [run] } = await client.query(
            insertRun,
            [foreignProvider.id, "full"]
        );

        foreignRunId = run.id;

        assert.equal(run.status, "running");
    });

    await check("Unknown synchronization operation rejected", async () => {
        await expectError(
            insertRun,
            [mapping.provider_id, "unknown"],
            "23514"
        );
    });

    await check("Unknown synchronization provider rejected", async () => {
        await expectError(
            insertRun,
            [-1, "full"],
            "23503"
        );
    });

    const invalidRunUpdates = [
        ["Unknown run status", "status = 'unknown'"],
        ["Running run with finish time", "finished_at = NOW()"],
        ["Completed run without finish time", "status = 'completed'"],
        ["Negative processed count", "processed_count = -1"],
        ["Negative updated count", "updated_count = -1"],
        ["Negative unchanged count", "unchanged_count = -1"],
        ["Negative skipped count", "skipped_count = -1"],
        ["Negative failed count", "failed_count = -1"],
        ["Negative API requests", "api_request_count = -1"],
        ["Negative artwork requests", "artwork_request_count = -1"],
        ["Negative downloaded bytes", "downloaded_bytes = -1"],
        ["Inconsistent processed count", "processed_count = 10"],
        ["Invalid run summary", "summary = '[]'::JSONB"],
        ["Oversized run summary",
            "summary = JSONB_BUILD_OBJECT('data', REPEAT('a', 65536))"],
        ["Invalid run error code", "error_code = 'invalid code'"],
        ["Empty run error message", "error_message = ''"],
        ["Oversized run error message",
            "error_message = REPEAT('a', 2001)"],
        ["Invalid run chronology",
            "status = 'completed', finished_at = started_at - INTERVAL '1 second'"],
        ["Completed run with failures",
            "status = 'completed', finished_at = NOW(), processed_count = 1, failed_count = 1"],
        ["Run operation identity protected", "operation = 'metadata'"],
    ];

    for (const [name, assignment] of invalidRunUpdates) {
        await check(name, async () => {
            await expectError(
                `UPDATE metadata_sync_runs
                 SET ${assignment}
                 WHERE id = $1`,
                [runId],
                "23514"
            );
        });
    }

    await check("Run provider identity protected", async () => {
        await expectError(
            `UPDATE metadata_sync_runs
             SET provider_id = $1
             WHERE id = $2`,
            [foreignProvider.id, runId],
            "23514"
        );
    });

    const insertState = `
        INSERT INTO metadata_sync_state (
            mapping_id,
            operation
        )
        VALUES ($1, $2)
        RETURNING *
    `;

    for (const operation of ["matching", "metadata", "artwork"]) {
        await check(`Independent ${operation} state`, async () => {
            const { rows: [state] } = await client.query(
                insertState,
                [mapping.id, operation]
            );

            assert.equal(state.status, "pending");
            assert.equal(state.attempt_count, 0);
            assert.equal(state.last_success_at, null);
        });
    }

    await check("Duplicate synchronization state rejected", async () => {
        await expectError(
            insertState,
            [mapping.id, "metadata"],
            "23505"
        );
    });

    await check("Unknown state operation rejected", async () => {
        await expectError(
            insertState,
            [mapping.id, "full"],
            "23514"
        );
    });

    await check("Unknown state mapping rejected", async () => {
        await expectError(
            insertState,
            [-1, "metadata"],
            "23503"
        );
    });

    await check("Cross-provider synchronization rejected", async () => {
        await expectError(
            `UPDATE metadata_sync_state
             SET
                 status = 'running',
                 last_run_id = $1,
                 attempt_count = 1,
                 last_attempt_at = NOW()
             WHERE mapping_id = $2
               AND operation = 'metadata'`,
            [foreignRunId, mapping.id],
            "23514"
        );
    });

    const invalidStateUpdates = [
        ["Unknown state status", "status = 'unknown'"],
        ["Pending state with attempts", "attempt_count = 1"],
        ["Pending state with timestamp", "last_attempt_at = NOW()"],
        ["Pending state with error", "last_error_code = 'TEST_ERROR'"],
        ["Negative attempt count", "attempt_count = -1"],
        ["Negative failure count", "consecutive_failure_count = -1"],
        ["Excessive failure count", "consecutive_failure_count = 1"],
        ["Running state without attempt", "status = 'running'"],
        ["Completed state without timestamps", "status = 'completed'"],
        ["Invalid state chronology",
            "updated_at = created_at - INTERVAL '1 second'"],
        ["Invalid state error code", "last_error_code = 'invalid code'"],
        ["Oversized state error message",
            "last_error_message = REPEAT('a', 2001)"],
    ];

    for (const [name, assignment] of invalidStateUpdates) {
        await check(name, async () => {
            await expectError(
                `UPDATE metadata_sync_state
                 SET ${assignment}
                 WHERE mapping_id = $1
                   AND operation = 'metadata'`,
                [mapping.id],
                "23514"
            );
        });
    }

    await check("Metadata synchronization started", async () => {
        const { rows: [state] } = await client.query(`
            UPDATE metadata_sync_state
            SET
                status = 'running',
                last_run_id = $1,
                attempt_count = 1,
                last_attempt_at = NOW(),
                updated_at = NOW()
            WHERE mapping_id = $2
              AND operation = 'metadata'
            RETURNING *
        `, [runId, mapping.id]);

        assert.equal(state.status, "running");
        assert.equal(state.attempt_count, 1);
    });

    await check("Metadata synchronization completed", async () => {
        const { rows: [state] } = await client.query(`
            UPDATE metadata_sync_state
            SET
                status = 'completed',
                last_success_at = NOW(),
                last_finished_at = NOW(),
                updated_at = NOW()
            WHERE mapping_id = $1
              AND operation = 'metadata'
            RETURNING *
        `, [mapping.id]);

        assert.equal(state.status, "completed");
        assert.ok(state.last_success_at);
        assert.equal(state.consecutive_failure_count, 0);
    });

    await check("Synchronization run completed", async () => {
        const { rows: [run] } = await client.query(`
            UPDATE metadata_sync_runs
            SET
                status = 'completed',
                finished_at = NOW(),
                processed_count = 10,
                updated_count = 6,
                unchanged_count = 3,
                skipped_count = 1,
                api_request_count = 15
            WHERE id = $1
            RETURNING *
        `, [runId]);

        assert.equal(run.status, "completed");
        assert.equal(run.processed_count, 10);
        assert.equal(run.failed_count, 0);
    });

    await check("New run allowed after completion", async () => {
        const { rows: [run] } = await client.query(
            insertRun,
            [mapping.provider_id, "matching"]
        );

        matchingRunId = run.id;

        assert.notEqual(matchingRunId, runId);
    });

    await check("Synchronization operation mismatch rejected", async () => {
        await expectError(
            `UPDATE metadata_sync_state
             SET last_run_id = $1
             WHERE mapping_id = $2
               AND operation = 'metadata'`,
            [matchingRunId, mapping.id],
            "23514"
        );
    });

    await check("Interrupted run recorded", async () => {
        const { rows: [run] } = await client.query(`
            UPDATE metadata_sync_runs
            SET
                status = 'interrupted',
                finished_at = NOW(),
                error_code = 'PROCESS_INTERRUPTED'
            WHERE id = $1
            RETURNING *
        `, [matchingRunId]);

        assert.equal(run.status, "interrupted");
    });

    await check("Failed refresh preserves previous success", async () => {
        const { rows: [before] } = await client.query(`
            SELECT last_success_at
            FROM metadata_sync_state
            WHERE mapping_id = $1
              AND operation = 'metadata'
        `, [mapping.id]);

        const { rows: [run] } = await client.query(
            insertRun,
            [mapping.provider_id, "metadata"]
        );

        await client.query(`
            UPDATE metadata_sync_state
            SET
                status = 'running',
                last_run_id = $1,
                attempt_count = attempt_count + 1,
                last_attempt_at = NOW(),
                last_finished_at = NULL,
                updated_at = NOW()
            WHERE mapping_id = $2
              AND operation = 'metadata'
        `, [run.id, mapping.id]);

        const { rows: [after] } = await client.query(`
            UPDATE metadata_sync_state
            SET
                status = 'failed',
                consecutive_failure_count = 1,
                last_finished_at = NOW(),
                last_error_code = 'NETWORK_ERROR',
                last_error_message = 'QA network failure',
                updated_at = NOW()
            WHERE mapping_id = $1
              AND operation = 'metadata'
            RETURNING *
        `, [mapping.id]);

        assert.equal(after.status, "failed");
        assert.equal(after.attempt_count, 2);
        assert.equal(after.consecutive_failure_count, 1);
        assert.deepEqual(
            after.last_success_at,
            before.last_success_at
        );

        await client.query(`
            UPDATE metadata_sync_runs
            SET
                status = 'failed',
                finished_at = NOW(),
                processed_count = 1,
                failed_count = 1,
                error_code = 'NETWORK_ERROR'
            WHERE id = $1
        `, [run.id]);
    });

    await check("Failed metadata refresh preserves stored data", async () => {
        const { rows } = await client.query(`
            SELECT name, average_rating, num_votes
            FROM series_metadata
            WHERE mapping_id = $1
        `, [mapping.id]);

        assert.equal(rows.length, 1);
        assert.equal(rows[0].name, "QA Series");
        assert.equal(rows[0].average_rating, "7.456");
        assert.equal(rows[0].num_votes, 2500);
    });

    await check("Artwork state unaffected by metadata failure", async () => {
        const { rows: [state] } = await client.query(`
            SELECT status, attempt_count
            FROM metadata_sync_state
            WHERE mapping_id = $1
              AND operation = 'artwork'
        `, [mapping.id]);

        assert.equal(state.status, "pending");
        assert.equal(state.attempt_count, 0);
    });

    await check("Partial synchronization result allowed", async () => {
        const { rows: [run] } = await client.query(
            insertRun,
            [mapping.provider_id, "artwork"]
        );

        const { rows: [completed] } = await client.query(`
            UPDATE metadata_sync_runs
            SET
                status = 'partial',
                finished_at = NOW(),
                processed_count = 5,
                updated_count = 4,
                failed_count = 1,
                artwork_request_count = 5,
                downloaded_bytes = 100000
            WHERE id = $1
            RETURNING *
        `, [run.id]);

        assert.equal(completed.status, "partial");
        assert.equal(completed.failed_count, 1);
        assert.equal(completed.downloaded_bytes, "100000");
    });

    await check("Synchronization history retained", async () => {
        const { rows } = await client.query(`
            SELECT status
            FROM metadata_sync_runs
            WHERE provider_id = $1
            ORDER BY id
        `, [mapping.provider_id]);

        assert.deepEqual(
            rows.map((row) => row.status),
            ["completed", "interrupted", "failed", "partial"]
        );
    });
}
