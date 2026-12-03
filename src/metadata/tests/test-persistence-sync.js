
import assert from "node:assert/strict";
import pool from "../../db.js";

import {
    finalizeSyncAttempt,
    repositories,
} from "../persistence/index.js";

const client = await pool.connect();
const sync = repositories.synchronization;

let passed = 0;

function pass(message) {
    passed++;
    console.log(`PASS: ${message}`);
}

const database = {
    async connect() {
        return {
            async query(sql, params) {
                if (sql === "BEGIN") {
                    return client.query("SAVEPOINT sync_test");
                }

                if (sql === "COMMIT") {
                    return client.query(
                        "RELEASE SAVEPOINT sync_test"
                    );
                }

                if (sql === "ROLLBACK") {
                    await client.query(
                        "ROLLBACK TO SAVEPOINT sync_test"
                    );

                    return client.query(
                        "RELEASE SAVEPOINT sync_test"
                    );
                }

                return client.query(sql, params);
            },

            release() {},
        };
    },
};

try {
    const { rows: [db] } = await client.query(
        "SELECT current_database() AS name"
    );

    assert.equal(db.name, "watchlist_sync_test");

    await client.query("BEGIN");

    const mapping =
        await repositories.mappings.ensureMappingByImdbId(
            client, "tt0903747", "tmdb"
        );

    const run = await sync.startSyncRun(
        client, mapping.provider_id, "matching"
    );

    const attempt = await sync.startSyncAttempt(
        client, run.id, mapping.id, "matching"
    );

    const input = {
        runId: run.id,
        mappingId: mapping.id,
        operation: "matching",
        attemptCount: attempt.attempt_count,
        status: "completed",
        outcome: "updated",
        apiRequestCount: 1,
    };

    const finalize = data =>
        finalizeSyncAttempt(data, { database });

    await assert.rejects(
        finalize({ ...input, outcome: "unknown" }),
        /Invalid synchronization outcome/
    );
    pass("Invalid outcome rejected");

    await assert.rejects(
        finalize({ ...input, outcome: "failed" }),
        /outcome mismatch/
    );
    pass("Inconsistent outcome rejected");

    await assert.rejects(
        finalize({ ...input, apiRequestCount: -1 }),
        /Invalid synchronization counter/
    );
    pass("Invalid progress rejected");

    const afterFailure = await sync.getSyncState(
        client, mapping.id, "matching"
    );

    assert.equal(afterFailure.status, "running");
    pass("Failed progress rolls back attempt completion");

    const unchangedRun = await sync.getSyncRun(
        client, run.id
    );

    assert.equal(unchangedRun.processed_count, 0);
    pass("Failed transaction preserves run counters");

    const result = await finalize(input);

    assert.equal(result.state.status, "completed");
    pass("Attempt successfully finalized");

    assert.equal(result.run.processed_count, 1);
    assert.equal(result.run.updated_count, 1);
    assert.equal(result.run.api_request_count, 1);
    pass("Run counters updated atomically");

    await assert.rejects(
        finalize(input),
        /Active synchronization attempt not found/
    );
    pass("Duplicate completion rejected");

    const afterDuplicate = await sync.getSyncRun(
        client, run.id
    );

    assert.equal(afterDuplicate.processed_count, 1);
    pass("Duplicate completion does not increment counters");

    const retry = await sync.startSyncAttempt(
        client, run.id, mapping.id, "matching"
    );

    const failed = await finalize({
        ...input,
        attemptCount: retry.attempt_count,
        status: "failed",
        outcome: "failed",
        errorCode: "NETWORK_ERROR",
        errorMessage: "Simulated network failure",
        apiRequestCount: 2,
    });

    assert.equal(failed.state.status, "failed");
    assert.equal(failed.state.consecutive_failure_count, 1);
    assert.deepEqual(
        failed.state.last_success_at,
        result.state.last_success_at
    );
    pass("Failed attempt preserves previous success");

    assert.equal(failed.run.processed_count, 2);
    assert.equal(failed.run.updated_count, 1);
    assert.equal(failed.run.failed_count, 1);
    assert.equal(failed.run.api_request_count, 3);
    pass("Failure counters recorded correctly");

    const finished = await sync.finishSyncRun(
        client, run.id, "partial"
    );

    assert.equal(finished.status, "partial");
    pass("Synchronization run finalized");

    await client.query("ROLLBACK");

    assert.equal(
        await sync.getSyncRun(client, run.id),
        null
    );
    pass("Test synchronization data rolled back");

    assert.equal(passed, 13);
    console.log(`All ${passed} checks passed`);
} finally {
    try {
        await client.query("ROLLBACK");
    } finally {
        client.release(true);
        await pool.end();
    }
}
