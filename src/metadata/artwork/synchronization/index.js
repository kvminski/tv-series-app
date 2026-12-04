
import pool from "../../../db.js";

import {
    repositories,
    withTransaction,
} from "../../persistence/index.js";

import {
    withSynchronizationLock,
    startSynchronization,
    beginAttempt,
    completeAttempt,
    completeSynchronization,
} from "../../synchronization/lifecycle.js";

import { ArtworkError } from "../client.js";
import { ImageAnalysisError } from "../image.js";
import { createArtworkSyncConfig } from "./config.js";
import { selectArtworkTargets } from "./selection.js";
import { buildSyncDownloadPlan } from "./plan.js";
import { createArtworkDownloadExecutor } from "./download.js";
import { verifyArtworkReference } from "./verification.js";
import { persistDownloadedArtwork } from "./persistence.js";
import { checkArtworkDiskSpace } from "./storage.js";

async function loadSelection(database, config) {
    const client = await database.connect();

    try {
        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const selection = await selectArtworkTargets(
            client,
            config
        );

        await client.query("COMMIT");

        return selection;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

export async function prepareArtworkSynchronization(
    database,
    config
) {
    const selection = await loadSelection(database, config);

    const verification = {
        pending: 0,
        valid: 0,
        missing: 0,
        corrupted: 0,
        outdated: 0,
        forced: 0,
    };

    const pending = [];
    const verifiedFileIds = new Set();

    for (const reference of selection.references) {
        const result = await verifyArtworkReference(
            reference,
            config
        );

        verification[result.status]++;

        if (result.needsDownload) {
            pending.push(reference);
        } else {
            verifiedFileIds.add(reference.artwork_file_id);
        }
    }

    const plan = buildSyncDownloadPlan(pending, config);

    return {
        selection,
        verification,
        verifiedFileIds: [...verifiedFileIds],
        plan,
    };
}

function describeError(error) {
    return {
        errorCode:
            (error instanceof ArtworkError ||
                error instanceof ImageAnalysisError) &&
            /^[A-Z0-9_]{1,64}$/.test(error.code)
                ? error.code
                : "ARTWORK_PROCESSING_ERROR",

        errorMessage:
            error instanceof ImageAnalysisError
                ? error.message
                : "Artwork synchronization failed.",
    };
}

function isRecoverable(error) {
    return (
        error instanceof ArtworkError &&
        error.code === "HTTP_ERROR" &&
        error.statusCode === 404
    );
}

export async function runArtworkSynchronization(
    options = {},
    {
        database = pool,
        env = process.env,
        downloadOptions = {},
        onProgress = () => {},
    } = {}
) {
    const config = createArtworkSyncConfig(options, env);

    if (config.dryRun) {
        const prepared = await prepareArtworkSynchronization(
            database,
            config
        );

        return {
            dryRun: true,
            selection: prepared.selection.statistics,
            verification: prepared.verification,
            plan: prepared.plan.statistics,
            run: null,
        };
    }

    return withSynchronizationLock(async () => {
        const prepared = await prepareArtworkSynchronization(
            database,
            config
        );

        await checkArtworkDiskSpace(config);

        const executor = createArtworkDownloadExecutor(
            config,
            downloadOptions
        );

        const { run } = await startSynchronization(
            { ...config, operation: "artwork" },
            { database }
        );

        const attempts = new Map();

        const statistics = {
            createdFiles: 0,
            reusedFiles: 0,
            repairedFiles: 0,
            attachedReferences: 0,
            completedTasks: 0,
            failedTasks: 0,
        };

        function createSummary() {
            return {
                selection: prepared.selection.statistics,
                verification: prepared.verification,
                plan: prepared.plan.statistics,
                storage: { ...statistics },
                requests: executor.getStatistics(),
            };
        }

        async function finalizeAttempts(fatalError = null) {
            for (const state of attempts.values()) {
                if (state.finished) {
                    continue;
                }

                const failure = state.error ??
                    (
                        state.remaining > 0
                            ? fatalError ?? new Error("Incomplete artwork tasks")
                            : null
                    );

                await completeAttempt({
                    runId: run.id,
                    mappingId: state.mappingId,
                    operation: "artwork",
                    attemptCount: state.attemptCount,
                    status: failure ? "failed" : "completed",
                    outcome: failure
                        ? "failed"
                        : state.updated
                            ? "updated"
                            : "unchanged",
                    artworkRequestCount: state.requests,
                    downloadedBytes: state.bytes,
                    ...(failure ? describeError(failure) : {}),
                }, { database });

                state.finished = true;
            }
        }

        try {
            for (const target of prepared.selection.targets) {
                const attempt = await beginAttempt(
                    run.id,
                    target.mapping.id,
                    "artwork",
                    { database }
                );

                attempts.set(String(target.mapping.id), {
                    mappingId: target.mapping.id,
                    attemptCount: attempt.attempt_count,
                    remaining: 0,
                    requests: 0,
                    bytes: 0,
                    updated: false,
                    error: null,
                    finished: false,
                });
            }

            for (const task of prepared.plan.tasks) {
                for (const reference of task.references) {
                    attempts.get(
                        String(reference.mappingId)
                    ).remaining++;
                }
            }

            for (const fileId of prepared.verifiedFileIds) {
                await withTransaction(
                    client => repositories.artwork
                        .markArtworkFileVerified(client, fileId),
                    database
                );
            }

            for (const task of prepared.plan.tasks) {
                const before = executor.getStatistics();

                const owner = attempts.get(
                    String(task.references[0].mappingId)
                );

                let stage = "disk-check";

                try {
                    await checkArtworkDiskSpace(config);

                    stage = "download";

                    const download = await executor.request(
                        task.url
                    );

                    stage = "validation-storage-persistence";

                    const stored = await persistDownloadedArtwork(
                        task,
                        download,
                        config,
                        { database }
                    );

                    if (stored.created) {
                        statistics.createdFiles++;
                    } else if (stored.repaired) {
                        statistics.repairedFiles++;
                    } else {
                        statistics.reusedFiles++;
                    }

                    statistics.attachedReferences +=
                        stored.attachedReferences;

                    statistics.completedTasks++;

                    for (const reference of task.references) {
                        const state = attempts.get(
                            String(reference.mappingId)
                        );

                        state.remaining--;

                        if (
                            stored.created ||
                            stored.repaired ||
                            reference.needs_download ||
                            String(reference.artwork_file_id) !==
                                String(stored.file.id)
                        ) {
                            state.updated = true;
                        }
                    }
                } catch (error) {
                    statistics.failedTasks++;

                    console.error("Artwork task failed:", {
                        stage,
                        referenceIds: task.references.map(ref => ref.id),
                        imdbIds: task.references.map(ref => ref.imdbId),
                        artworkTypes: task.references.map(ref => ref.artwork_type),
                        providerPath: task.path,
                        variant: task.variant,
                        errorName: error.name,
                        errorCode: error.code ?? null,
                        httpStatus: error.statusCode ?? null,
                        message: error instanceof ImageAnalysisError
                            ? error.message
                            : "See local diagnostic details",
                    });

                    for (const reference of task.references) {
                        const state = attempts.get(
                            String(reference.mappingId)
                        );

                        state.remaining--;
                        state.error = error;
                    }

                    if (!isRecoverable(error)) {
                        throw error;
                    }
                } finally {
                    const after = executor.getStatistics();

                    owner.requests +=
                        after.requests - before.requests;

                    owner.bytes +=
                        after.downloadedBytes -
                        before.downloadedBytes;
                }

                await onProgress({
                    processed:
                        statistics.completedTasks +
                        statistics.failedTasks,
                    total: prepared.plan.tasks.length,
                    statistics: { ...statistics },
                    requests: executor.getStatistics(),
                });
            }

            await finalizeAttempts();

            const finished = await completeSynchronization(
                run.id,
                {
                    database,
                    summary: createSummary(),
                }
            );

            return {
                dryRun: false,
                run: finished,
                ...createSummary(),
            };
        } catch (error) {
            try {
                await finalizeAttempts(error);

                await withTransaction(
                    client => repositories.synchronization
                        .finishSyncRun(
                            client,
                            run.id,
                            "failed",
                            {
                                ...describeError(error),
                                summary: createSummary(),
                            }
                        ),
                    database
                );
            } catch (finalizationError) {
                throw new AggregateError(
                    [error, finalizationError],
                    "Artwork synchronization requires recovery"
                );
            }

            throw error;
        }
    });
}
