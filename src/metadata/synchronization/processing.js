
import pool from "../../db.js";

import {
    repositories,
    withTransaction,
    persistSeriesSnapshot,
} from "../persistence/index.js";

import {
    resolveSeriesMapping,
    isConfirmedMapping,
} from "./matching.js";

import {
    collectSeriesDetails,
    collectSeasonDetails,
} from "./collection.js";

import {
    beginAttempt,
    completeAttempt,
} from "./lifecycle.js";

import { TmdbError } from "../providers/tmdb/errors.js";

export function describeSyncError(error) {
    if (error instanceof TmdbError) {
        return {
            errorCode: /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code)
                ? error.code
                : "TMDB_ERROR",

            errorMessage: "Metadata provider request failed.",
        };
    }

    return {
        errorCode: "PROCESSING_ERROR",
        errorMessage: "Metadata processing failed.",
    };
}

async function executeAttempt(
    context,
    mappingId,
    operation,
    task
) {
    const { runId, executor, database } = context;

    const attempt = await beginAttempt(
        runId,
        mappingId,
        operation,
        { database }
    );

    const before = executor.getStatistics().requests;

    let result;
    let failure = null;

    try {
        result = await task();
    } catch (error) {
        failure = error;
    }

    const apiRequestCount =
        executor.getStatistics().requests - before;

    await completeAttempt({
        runId,
        mappingId,
        operation,
        attemptCount: attempt.attempt_count,

        status: failure ? "failed" : "completed",
        outcome: failure ? "failed" : result.outcome,

        ...(failure ? describeSyncError(failure) : {}),

        apiRequestCount,
    }, { database });

    if (failure) {
        throw failure;
    }

    return result;
}

export async function processSeries(
    target,
    {
        runId,
        config,
        provider,
        executor,
        database = pool,
    }
) {
    if (
        config.dryRun !== false ||
        config.syncEnabled !== true ||
        config.confirmed !== true
    ) {
        throw new Error("Live synchronization is not authorized");
    }

    if (
        target.title.imdb_id !== target.source.imdbId ||
        provider.name !== config.provider
    ) {
        throw new Error("Synchronization identity mismatch");
    }

    const context = {
        runId,
        executor,
        database,
    };

    let mapping = await withTransaction(
        client => repositories.mappings.ensureMappingByImdbId(
            client,
            target.source.imdbId,
            provider.name
        ),
        database
    );

    const result = {
        imdbId: target.source.imdbId,
        title: target.title.primary_title,
        matching: null,
        metadata: null,
    };

    if (
        config.operation === "matching" ||
        config.operation === "full"
    ) {
        const matched = await executeAttempt(
            context,
            mapping.id,
            "matching",
            () => resolveSeriesMapping(
                target.source,
                provider,
                executor,
                { database }
            )
        );

        mapping = matched.mapping;

        result.matching = {
            status: matched.status,
            outcome: matched.outcome,
            reused: matched.reused,
        };
    }

    if (
        config.operation === "metadata" ||
        config.operation === "full"
    ) {
        if (!isConfirmedMapping(mapping)) {
            await withTransaction(
                client => repositories.synchronization.recordSyncProgress(
                    client,
                    runId,
                    { skippedCount: 1 }
                ),
                database
            );

            result.metadata = {
                outcome: "skipped",
                reason: "unconfirmed_mapping",
            };

            return result;
        }

        result.metadata = await executeAttempt(
            context,
            mapping.id,
            "metadata",
            async () => {

                const details = await collectSeriesDetails(
                    mapping,
                    provider,
                    executor
                );

                const seasons = await collectSeasonDetails(
                    mapping,
                    details.seasonSummaries,
                    provider,
                    executor,
                    {
                        includeSpecialSeasons:
                            config.includeSpecialSeasons,
                    }
                );

                const saved = await persistSeriesSnapshot(
                    mapping.id,
                    mapping.revision,
                    {
                        series: details.series,
                        seasons: seasons.records,
                        fetchedAt: details.fetchedAt,
                        language: config.language,
                    },
                    { database }
                );

                const statistics = saved.statistics;

                const changed = [
                    statistics.series,
                    statistics.seasons,
                    statistics.episodes,
                ].some(item =>
                    item.inserted > 0 || item.updated > 0
                );

                return {
                    outcome: changed ? "updated" : "unchanged",
                    statistics,
                    collection: seasons.statistics,
                };
            }
        );
    }

    return result;
}

export function isRecoverableSeriesError(error) {
    return (
        error instanceof TmdbError &&
        error.code === "NOT_FOUND"
    );
}
