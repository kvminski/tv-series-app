
import pool from "../../db.js";

import { withLock } from "../../importers/imdb/lock.js";

import {
    withTransaction,
    repositories,
    finalizeSyncAttempt,
} from "../persistence/index.js";

const sync = repositories.synchronization;

export async function withSynchronizationLock(operation) {
    if (typeof operation !== "function") {
        throw new TypeError("Invalid synchronization callback");
    }

    return withLock("metadata-sync", operation);
}

export async function startSynchronization(
    config,
    { database = pool } = {}
) {
    if (
        config.dryRun !== false ||
        config.syncEnabled !== true ||
        config.confirmed !== true
    ) {
        throw new Error("Live synchronization is not authorized");
    }

    return withTransaction(async client => {
        const provider =
            await repositories.providers.requireProvider(
                client,
                config.provider,
                { requireEnabled: true }
            );

        const run = await sync.startSyncRun(
            client,
            provider.id,
            config.operation
        );

        return { provider, run };
    }, database);
}

export async function beginAttempt(
    runId,
    mappingId,
    operation,
    { database = pool } = {}
) {
    return withTransaction(
        client => sync.startSyncAttempt(
            client,
            runId,
            mappingId,
            operation
        ),
        database
    );
}

export async function completeAttempt(
    input,
    { database = pool } = {}
) {
    return finalizeSyncAttempt(input, { database });
}

export async function completeSynchronization(
    runId,
    { summary = {}, database = pool } = {}
) {
    return withTransaction(async client => {
        const { rows: [run] } = await client.query(`
            SELECT *
            FROM metadata_sync_runs
            WHERE id = $1
            FOR UPDATE
        `, [runId]);

        if (!run || run.status !== "running") {
            throw new Error("Active synchronization run not found");
        }

        const status = run.failed_count > 0
            ? "partial"
            : "completed";

        return sync.finishSyncRun(
            client,
            runId,
            status,
            { summary }
        );
    }, database);
}

export async function getSynchronizationStatus(
    providerCode = "tmdb",
    { database = pool } = {}
) {
    const client = await database.connect();

    try {
        const provider =
            await repositories.providers.requireProvider(
                client,
                providerCode
            );

        const activeRun = await sync.getActiveSyncRun(
            client,
            provider.id
        );

        const history = await sync.listSyncRuns(
            client,
            provider.id,
            { limit: 20 }
        );

        return {
            provider,
            activeRun,
            history,
        };
    } finally {
        client.release();
    }
}

export async function recoverInterruptedSynchronization(
    providerCode = "tmdb",
    { database = pool } = {}
) {
    return withSynchronizationLock(async () => {
        return withTransaction(async client => {
            const provider =
                await repositories.providers.requireProvider(
                    client,
                    providerCode
                );

            const { rows: [run] } = await client.query(`
                SELECT *
                FROM metadata_sync_runs
                WHERE provider_id = $1
                  AND status = 'running'
                FOR UPDATE
            `, [provider.id]);

            if (!run) {
                return {
                    recovered: false,
                    interruptedAttempts: 0,
                    run: null,
                };
            }

            const { rows: attempts } = await client.query(`
                SELECT *
                FROM metadata_sync_state
                WHERE last_run_id = $1
                  AND status = 'running'
                ORDER BY mapping_id, operation
                FOR UPDATE
            `, [run.id]);

            const error = {
                errorCode: "INTERRUPTED",
                errorMessage:
                    "Previous synchronization did not finish.",
            };

            for (const attempt of attempts) {
                await sync.finishSyncAttempt(
                    client,
                    run.id,
                    attempt.mapping_id,
                    attempt.operation,
                    attempt.attempt_count,
                    "interrupted",
                    error
                );
            }

            if (attempts.length > 0) {
                await sync.recordSyncProgress(
                    client,
                    run.id,
                    { failedCount: attempts.length }
                );
            }

            const finished = await sync.finishSyncRun(
                client,
                run.id,
                "interrupted",
                {
                    ...error,
                    summary: {
                        ...run.summary,
                        recovered: true,
                        interruptedAttempts: attempts.length,
                    },
                }
            );

            return {
                recovered: true,
                interruptedAttempts: attempts.length,
                run: finished,
            };
        }, database);
    });
}
