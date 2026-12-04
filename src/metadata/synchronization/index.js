
import pool from "../../db.js";

import { tmdbProvider } from "../providers/tmdb/provider.js";

import {
    repositories,
    withTransaction,
} from "../persistence/index.js";

import { createSyncConfig } from "./config.js";
import { createRequestExecutor } from "./retry.js";
import { prepareSyncCatalogue } from "./catalogue.js";

import {
    processSeries,
    describeSyncError,
    isRecoverableSeriesError,
} from "./processing.js";

import {
    withSynchronizationLock,
    startSynchronization,
    completeSynchronization,
} from "./lifecycle.js";

async function loadCatalogue(database, config) {
    const client = await database.connect();

    try {
        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const catalogue = await prepareSyncCatalogue(
            client,
            config
        );

        await client.query("COMMIT");

        return catalogue;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

export async function runMetadataSynchronization(
    options = {},
    {
        database = pool,
        provider = tmdbProvider,
        env = process.env,
        onProgress = () => {},
    } = {}
) {
    const config = createSyncConfig(options, env);

    if (provider.name !== config.provider) {
        throw new Error("Synchronization provider mismatch");
    }

    if (config.dryRun) {
        const catalogue = await loadCatalogue(
            database,
            config
        );

        return {
            dryRun: true,
            catalogue,
            run: null,
        };
    }

    return withSynchronizationLock(async () => {
        const catalogue = await loadCatalogue(
            database,
            config
        );

        const executor = createRequestExecutor(config);

        const { run } = await startSynchronization(
            config,
            { database }
        );

        const results = [];
        const failures = [];

        function createSummary() {
            return {
                catalogue: catalogue.statistics,
                successfulTargets: results.length,
                failedTargets: failures.length,
                requests: executor.getStatistics(),
            };
        }

        let finished;

        try {
            for (const target of catalogue.targets) {
                let result;

                try {
                    result = await processSeries(target, {
                        runId: run.id,
                        config,
                        provider,
                        executor,
                        database,
                    });

                    results.push(result);
                } catch (error) {
                    const failure = {
                        imdbId: target.source.imdbId,
                        title: target.title.primary_title,
                        ...describeSyncError(error),
                    };

                    failures.push(failure);

                    if (!isRecoverableSeriesError(error)) {
                        throw error;
                    }

                    result = failure;
                }

                await onProgress({
                    processed: results.length + failures.length,
                    total: catalogue.targets.length,
                    result,
                });
            }

            finished = await completeSynchronization(
                run.id,
                {
                    database,
                    summary: createSummary(),
                }
            );
        } catch (error) {
            try {
                await withTransaction(
                    client =>
                        repositories.synchronization.finishSyncRun(
                            client,
                            run.id,
                            "failed",
                            {
                                ...describeSyncError(error),
                                summary: createSummary(),
                            }
                        ),
                    database
                );
            } catch (finalizationError) {
                throw new AggregateError(
                    [error, finalizationError],
                    "Synchronization failed and requires recovery"
                );
            }

            throw error;
        }

        return {
            dryRun: false,
            catalogue: catalogue.statistics,
            run: finished,
            results,
            failures,
            requests: executor.getStatistics(),
        };
    });
}
