
export function formatBytes(bytes) {
    const value = Number(bytes);

    if (!Number.isFinite(value) || value < 0) {
        throw new TypeError("Invalid byte count");
    }

    if (value < 1024) {
        return `${value} B`;
    }

    if (value < 1024 ** 2) {
        return `${(value / 1024).toFixed(2)} KiB`;
    }

    if (value < 1024 ** 3) {
        return `${(value / 1024 ** 2).toFixed(2)} MiB`;
    }

    return `${(value / 1024 ** 3).toFixed(2)} GiB`;
}

export function printArtworkProgress({
    processed,
    total,
    statistics,
    requests,
}) {
    const percentage = total === 0
        ? 100
        : processed / total * 100;

    if (
        processed !== 1 &&
        processed !== total &&
        processed % 10 !== 0
    ) {
        return;
    }

    console.log(
        `[${processed}/${total}] ` +
        `${percentage.toFixed(1)}% | ` +
        `Saved: ${statistics.createdFiles} | ` +
        `Reused: ${statistics.reusedFiles} | ` +
        `Repaired: ${statistics.repairedFiles} | ` +
        `Failed: ${statistics.failedTasks} | ` +
        `Downloaded: ${formatBytes(requests.downloadedBytes)}`
    );
}

export function printArtworkReport(result) {
    console.log("\nARTWORK SYNCHRONIZATION REPORT");
    console.log("=".repeat(60));

    console.log(
        `Mode: ${result.dryRun ? "DRY RUN" : "LIVE"}`
    );

    const { typeCounts, ...selection } = result.selection;

    console.log("\nCatalogue selection");
    console.table(selection);

    console.log("\nArtwork types");
    console.table(typeCounts);

    console.log("\nExisting file verification");
    console.table(result.verification);

    console.log("\nDownload plan");
    console.table({
        ...result.plan,
        deduplicationRate:
            `${(result.plan.deduplicationRate * 100).toFixed(2)}%`,
    });

    if (result.dryRun) {
        console.log("\nNo files downloaded or database records modified.");
        console.log("DRY RUN COMPLETED");
        return;
    }

    const { run, storage, requests } = result;

    const duration = (
        new Date(run.finished_at).getTime() -
        new Date(run.started_at).getTime()
    ) / 1000;

    console.log("\nSynchronization");
    console.table({
        runId: run.id,
        status: run.status,
        durationSeconds: duration.toFixed(2),
        processedSeries: run.processed_count,
        updatedSeries: run.updated_count,
        unchangedSeries: run.unchanged_count,
        skippedSeries: run.skipped_count,
        failedSeries: run.failed_count,
    });

    console.log("\nStorage");
    console.table(storage);

    console.log("\nDownload statistics");
    console.table({
        ...requests,
        downloadedBytes: formatBytes(requests.downloadedBytes),
    });

    console.log(
        `\nARTWORK SYNCHRONIZATION ${run.status.toUpperCase()}`
    );
}
