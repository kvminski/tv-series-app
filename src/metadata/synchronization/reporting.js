
export function printSyncProgress({
    processed,
    total,
    result,
}) {
    const percentage = total > 0
        ? ((processed / total) * 100).toFixed(1)
        : "100.0";

    const status =
        result.errorCode ??
        result.metadata?.outcome ??
        result.matching?.status ??
        "unknown";

    console.log(
        `[${processed}/${total}] ${percentage}% | ` +
        `${result.title} (${result.imdbId}) | ${status}`
    );
}

export function printSyncReport(result) {
    console.log("\n=== Metadata Synchronization Report ===");

    if (result.dryRun) {
        console.log("Mode: DRY RUN");
        console.log("No provider requests or database writes.");

        console.table(
            result.catalogue.targets.map(({ title }) => ({
                imdbId: title.imdb_id,
                title: title.primary_title,
                seasons: title.season_count,
                episodes: title.episode_count,
            }))
        );

        console.table(result.catalogue.statistics);

        return;
    }

    const { run, requests, catalogue } = result;

    const durationSeconds = (
        (new Date(run.finished_at) -
            new Date(run.started_at)) / 1000
    ).toFixed(2);

    console.table({
        runId: run.id,
        status: run.status,
        operation: run.operation,
        durationSeconds,

        selectedSeries: catalogue.selectedTitles,
        successfulTargets: result.results.length,
        failedTargets: result.failures.length,

        processedOperations: run.processed_count,
        updatedOperations: run.updated_count,
        unchangedOperations: run.unchanged_count,
        skippedOperations: run.skipped_count,
        failedOperations: run.failed_count,

        apiRequests: requests.requests,
        retries: requests.retries,
        successfulRequests: requests.successfulRequests,
        failedRequests: requests.failedRequests,
        rateLimitResponses: requests.rateLimitResponses,
    });

    if (result.failures.length > 0) {
        console.log("\nFailed series:");
        console.table(result.failures);
    }

    console.log(`\nFinal status: ${run.status.toUpperCase()}`);
}
