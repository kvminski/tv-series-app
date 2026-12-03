
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

import {
    ARTWORK_CONFIG,
    ARTWORK_SAMPLE,
    ARTWORK_VARIANTS,
    DEFAULT_ARTWORK_VARIANTS,
} from "./config.js";

import {
    collectArtworkSample,
} from "./sample.js";

import {
    buildArtworkDownloadPlan,
} from "./plan.js";

import {
    downloadArtwork,
    validateArtworkUrl,
} from "./client.js";

import {
    analyzeImage,
} from "./image.js";

import {
    analyzeArtworkMeasurements,
    projectArtworkStorage,
} from "./analysis.js";

import {
    tmdbProvider,
} from "../providers/tmdb/provider.js";

function formatNumber(value, digits = 2) {
    if (value === null || value === undefined) {
        return "N/A";
    }

    return Number(value).toFixed(digits);
}

function formatMB(bytes) {
    return bytes === null
        ? "N/A"
        : formatNumber(bytes / 1000000);
}

function formatMiB(bytes) {
    return bytes === null
        ? "N/A"
        : formatNumber(bytes / (1024 * 1024));
}

function validateIntegerLimit(value, maximum, name) {
    if (
        !Number.isSafeInteger(value) ||
        value <= 0 ||
        value > maximum
    ) {
        throw new RangeError(`Invalid ${name}.`);
    }
}

export function parseArguments(args) {
    if (!Array.isArray(args)) {
        throw new TypeError("Arguments must be an array.");
    }

    if (args.length === 0) {
        return { mode: "prepare" };
    }

    if (args.length === 1 && args[0] === "--live") {
        return { mode: "live" };
    }

    if (args.length === 1 && args[0] === "--help") {
        return { mode: "help" };
    }

    throw new Error(
        "Unsupported arguments. Use --live or --help."
    );
}

export function prepareExperiment() {
    return {
        provider: ARTWORK_CONFIG.provider,
        sample: ARTWORK_SAMPLE,
        variants: ARTWORK_VARIANTS,
        defaultVariants: DEFAULT_ARTWORK_VARIANTS,
        limits: {
            productions: ARTWORK_CONFIG.maxProductions,
            metadataRequests:
                ARTWORK_CONFIG.maxMetadataRequests,
            artworkRequests:
                ARTWORK_CONFIG.maxArtworkRequests,
            requestDelayMs:
                ARTWORK_CONFIG.requestDelayMs,
            timeoutMs:
                ARTWORK_CONFIG.timeoutMs,
            maxImageBytes:
                ARTWORK_CONFIG.maxImageBytes,
            maxTotalBytes:
                ARTWORK_CONFIG.maxTotalBytes,
            concurrency: 1,
            retries: 0,
        },
    };
}

function validateDownloadTasks(tasks, maxRequests) {
    if (!Array.isArray(tasks)) {
        throw new TypeError("Download tasks must be an array.");
    }

    if (tasks.length > maxRequests) {
        throw new RangeError(
            "Download tasks exceed request budget."
        );
    }

    const seenUrls = new Set();

    for (const task of tasks) {
        if (
            !task ||
            !Array.isArray(task.references) ||
            task.references.length === 0
        ) {
            throw new TypeError("Invalid download task.");
        }

        validateArtworkUrl(task.url);

        if (seenUrls.has(task.url)) {
            throw new Error("Duplicate download task URL.");
        }

        seenUrls.add(task.url);
    }
}

export async function executeArtworkDownloads(
    tasks,
    {
        download = downloadArtwork,
        inspectImage = analyzeImage,
        requestDelayMs = ARTWORK_CONFIG.requestDelayMs,
        maxRequests = ARTWORK_CONFIG.maxArtworkRequests,
        maxImageBytes = ARTWORK_CONFIG.maxImageBytes,
        maxTotalBytes = ARTWORK_CONFIG.maxTotalBytes,
        onProgress = () => {},
    } = {}
) {
    if (
        typeof download !== "function" ||
        typeof inspectImage !== "function" ||
        typeof onProgress !== "function"
    ) {
        throw new TypeError("Invalid download dependencies.");
    }

    validateIntegerLimit(
        maxRequests,
        ARTWORK_CONFIG.maxArtworkRequests,
        "artwork request budget"
    );

    validateIntegerLimit(
        maxImageBytes,
        ARTWORK_CONFIG.maxImageBytes,
        "image byte limit"
    );

    validateIntegerLimit(
        maxTotalBytes,
        ARTWORK_CONFIG.maxTotalBytes,
        "total byte budget"
    );

    if (
        !Number.isSafeInteger(requestDelayMs) ||
        requestDelayMs < 0 ||
        requestDelayMs > 60000
    ) {
        throw new RangeError("Invalid request delay.");
    }

    validateDownloadTasks(tasks, maxRequests);

    const startedAt = performance.now();

    const measurements = [];

    let attemptedRequests = 0;
    let successfulDownloads = 0;
    let receivedBytes = 0;

    function createStatistics() {
        return {
            plannedRequests: tasks.length,
            attemptedRequests,
            successfulDownloads,
            measuredImages: measurements.length,
            receivedBytes,
            remainingBytes: Math.max(
                0,
                maxTotalBytes - receivedBytes
            ),
            maxTotalBytes,
            totalExecutionMs:
                performance.now() - startedAt,
        };
    }

    try {
        for (const task of tasks) {
            const remainingBytes =
                maxTotalBytes - receivedBytes;

            if (remainingBytes <= 0) {
                throw new Error(
                    "Total artwork byte budget exhausted."
                );
            }

            if (attemptedRequests > 0) {
                await delay(requestDelayMs);
            }

            const maxBytes = Math.min(
                maxImageBytes,
                remainingBytes
            );

            attemptedRequests += 1;

            let result;

            try {
                result = await download(task.url, {
                    maxBytes,
                    timeoutMs: ARTWORK_CONFIG.timeoutMs,
                });
            } catch (error) {
                if (
                    Number.isSafeInteger(error?.receivedBytes) &&
                    error.receivedBytes >= 0
                ) {
                    receivedBytes += error.receivedBytes;
                }

                throw error;
            }

            if (!Buffer.isBuffer(result?.buffer)) {
                throw new Error("Invalid downloaded image buffer.");
            }

            receivedBytes += result.buffer.byteLength;

            if (
                result.url !== task.url ||
                result.sizeBytes !== result.buffer.byteLength ||
                result.sizeBytes <= 0 ||
                result.sizeBytes > maxBytes ||
                !Number.isFinite(result.durationMs) ||
                result.durationMs < 0
            ) {
                throw new Error("Invalid artwork download result.");
            }

            successfulDownloads += 1;

            const image = inspectImage(
                result.buffer,
                result.contentType
            );

            if (
                image.sizeBytes !== result.sizeBytes ||
                image.contentType !== result.contentType
            ) {
                throw new Error("Image measurement mismatch.");
            }

            const measurement = {
                url: task.url,
                format: image.format,
                contentType: image.contentType,
                width: image.width,
                height: image.height,
                sizeBytes: image.sizeBytes,
                durationMs: result.durationMs,
                references: task.references.map(
                    reference => ({ ...reference })
                ),
            };

            measurements.push(measurement);

            result = null;

            onProgress({
                completed: measurements.length,
                total: tasks.length,
                receivedBytes,
                sizeBytes: measurement.sizeBytes,
                durationMs: measurement.durationMs,
            });
        }
    } catch (cause) {
        const error = new Error(
            "Artwork download experiment stopped.",
            { cause }
        );

        error.statistics = createStatistics();

        throw error;
    }

    return {
        measurements,
        statistics: createStatistics(),
    };
}

export async function runArtworkExperiment({
    provider = tmdbProvider,
    approve,
    download = downloadArtwork,
    inspectImage = analyzeImage,
    requestDelayMs = ARTWORK_CONFIG.requestDelayMs,
    onStage = () => {},
    onProgress = () => {},
} = {}) {
    if (
        typeof approve !== "function" ||
        typeof download !== "function" ||
        typeof inspectImage !== "function" ||
        typeof onStage !== "function" ||
        typeof onProgress !== "function"
    ) {
        throw new TypeError("Invalid experiment dependencies.");
    }

    if (
        !Number.isSafeInteger(requestDelayMs) ||
        requestDelayMs < 0 ||
        requestDelayMs > 60000
    ) {
        throw new RangeError("Invalid experiment request delay.");
    }

    const startedAt = performance.now();

    let approvalDurationMs = 0;

    async function requestApproval(details) {
        const approvalStartedAt = performance.now();

        try {
            return await approve(details) === true;
        } finally {
            approvalDurationMs +=
                performance.now() - approvalStartedAt;
        }
    }

    function getTiming() {
        const totalExecutionMs =
            performance.now() - startedAt;

        return {
            totalExecutionMs,
            approvalDurationMs,
            activeExecutionMs:
                totalExecutionMs - approvalDurationMs,
        };
    }

    const metadataApproved = await requestApproval({
        stage: "metadata",
        expected: "START",
        maxRequests: ARTWORK_CONFIG.maxMetadataRequests,
    });

    if (!metadataApproved) {
        return {
            status: "cancelled",
            stage: "metadata",
            metadataRequests: 0,
            artworkRequests: 0,
            timing: getTiming(),
        };
    }

    onStage({
        stage: "metadata",
        status: "started",
    });

    const metadataStartedAt = performance.now();

    const sample = await collectArtworkSample(provider, {
        requestDelayMs,
        maxRequests: ARTWORK_CONFIG.maxMetadataRequests,
    });

    const metadataDurationMs =
        performance.now() - metadataStartedAt;

    onStage({
        stage: "metadata",
        status: "completed",
        statistics: sample.statistics,
    });

    const plan = buildArtworkDownloadPlan(
        sample.records,
        {
            maxRequests: ARTWORK_CONFIG.maxArtworkRequests,
        }
    );

    onStage({
        stage: "planning",
        status: "completed",
        statistics: plan.statistics,
    });

    if (plan.tasks.length === 0) {
        return {
            status: "no_artwork",
            metadataRequests:
                sample.statistics.metadataRequests,
            artworkRequests: 0,
            sampleStatistics: sample.statistics,
            planStatistics: plan.statistics,
            timing: getTiming(),
        };
    }

    const artworkApproved = await requestApproval({
        stage: "artwork",
        expected: `DOWNLOAD ${plan.tasks.length}`,
        plannedRequests: plan.tasks.length,
        maxTotalBytes: ARTWORK_CONFIG.maxTotalBytes,
    });

    if (!artworkApproved) {
        return {
            status: "cancelled",
            stage: "artwork",
            metadataRequests:
                sample.statistics.metadataRequests,
            artworkRequests: 0,
            sampleStatistics: sample.statistics,
            planStatistics: plan.statistics,
            timing: getTiming(),
        };
    }

    onStage({
        stage: "artwork",
        status: "started",
    });

    if (requestDelayMs > 0) {
        await delay(requestDelayMs);
    }

    let execution;

    try {
        execution = await executeArtworkDownloads(
            plan.tasks,
            {
                download,
                inspectImage,
                requestDelayMs,
                onProgress,
            }
        );
    } catch (error) {
        error.metadataRequests =
            sample.statistics.metadataRequests;

        throw error;
    }

    onStage({
        stage: "artwork",
        status: "completed",
        statistics: execution.statistics,
    });

    const analysisStartedAt = performance.now();

    const analysis = analyzeArtworkMeasurements(
        execution.measurements
    );

    const projection = projectArtworkStorage(
        analysis,
        {
            variants: DEFAULT_ARTWORK_VARIANTS,
            reserveRate: 0.2,
        }
    );

    const analysisDurationMs =
        performance.now() - analysisStartedAt;

    return {
        status: "completed",

        metadataRequests:
            sample.statistics.metadataRequests,

        artworkRequests:
            execution.statistics.attemptedRequests,

        sampleStatistics: sample.statistics,
        planStatistics: plan.statistics,
        downloadStatistics: execution.statistics,

        measurements: execution.measurements,

        analysis,
        projection,

        timing: {
            ...getTiming(),
            metadataDurationMs,
            artworkDurationMs:
                execution.statistics.totalExecutionMs,
            analysisDurationMs,
        },
    };
}

export function printPreparation(
    preparation,
    output = console
) {
    output.log("\nArtwork Measurement Experiment");
    output.log("==============================");

    output.log(`Provider: ${preparation.provider}`);
    output.log("Execution mode: preparation");

    output.log("\nSample Productions");
    output.table(preparation.sample);

    output.log("\nArtwork Variants");

    output.table(
        Object.entries(preparation.variants).map(
            ([type, variants]) => ({
                type,
                variants: variants.join(", "),
                default:
                    preparation.defaultVariants[type],
            })
        )
    );

    output.log("\nSafety Limits");

    output.table(preparation.limits);

    output.log("\nReal metadata requests: 0");
    output.log("Real CDN requests: 0");
    output.log("Artwork files written: 0");
    output.log("Database writes: 0");

    output.log("\nUse --live to request experiment approval.");
}

export function printExperimentReport(
    result,
    output = console
) {
    output.log("\nArtwork Experiment Report");
    output.log("=========================");

    output.log(`Status: ${result.status}`);
    output.log(`Metadata requests: ${result.metadataRequests}`);
    output.log(`CDN requests: ${result.artworkRequests}`);
    output.log("Artwork files written: 0");
    output.log("Database writes: 0");

    if (result.status !== "completed") {
        output.log("\nExperiment did not complete.");

        if (result.stage) {
            output.log(`Stopped before: ${result.stage}`);
        }

        return;
    }

    output.log("\nSample Statistics");
    output.log(
        JSON.stringify(result.sampleStatistics, null, 2)
    );

    output.log("\nDownload Plan");
    output.log(
        JSON.stringify(result.planStatistics, null, 2)
    );

    output.log("\nDownload Statistics");
    output.log(
        JSON.stringify(result.downloadStatistics, null, 2)
    );

    output.log("\nArtwork Size Measurements");

    const rows = [];

    for (const [type, variants] of Object.entries(
        result.analysis.byTypeAndVariant
    )) {
        for (const [variant, statistics] of Object.entries(
            variants
        )) {
            const size = statistics.sizeBytes;

            rows.push({
                type,
                variant,
                count: size.count,
                totalBytes: size.total,
                minBytes: size.min,
                maxBytes: size.max,
                meanBytes: formatNumber(size.mean),
                medianBytes: formatNumber(size.median),
                p90Bytes: formatNumber(size.p90),
                p95Bytes: formatNumber(size.p95),
                stdDevBytes: formatNumber(
                    size.standardDeviation
                ),
                meanDurationMs: formatNumber(
                    statistics.durationMs.mean
                ),
            });
        }
    }

    output.table(rows);

    output.log("\nImage Dimensions and Formats");

    const dimensionRows = [];

    for (const [type, variants] of Object.entries(
        result.analysis.byTypeAndVariant
    )) {
        for (const [variant, statistics] of Object.entries(
            variants
        )) {
            dimensionRows.push({
                type,
                variant,
                meanWidth: formatNumber(
                    statistics.width.mean
                ),
                meanHeight: formatNumber(
                    statistics.height.mean
                ),
                meanBytesPerPixel: formatNumber(
                    statistics.bytesPerPixel.mean,
                    4
                ),
                jpeg: statistics.formatCounts.jpeg,
                png: statistics.formatCounts.png,
                webp: statistics.formatCounts.webp,
            });
        }
    }

    output.table(dimensionRows);

    output.log("\nPhysical Download Statistics");

    output.log(
        JSON.stringify(result.analysis.physical, null, 2)
    );

    output.log("\nDeduplication Statistics");

    output.log(
        JSON.stringify(
            result.analysis.deduplication,
            null,
            2
        )
    );

    output.log("\nCatalogue Storage Projection");

    output.table(
        Object.entries(result.projection.categories).map(
            ([type, item]) => ({
                type,
                variant: item.variant,
                sampleCount: item.sampleCount,
                targetCount: item.targetCount,
                meanBytes: formatNumber(
                    item.meanBytesPerImage
                ),
                estimatedMB: formatMB(
                    item.estimatedBytes
                ),
                p95ScenarioMB: formatMB(
                    item.p95ScenarioBytes
                ),
                reservedMB: formatMB(
                    item.estimatedBytesWithReserve
                ),
            })
        )
    );

    output.log("\nStorage Scenarios");

    output.table(
        Object.entries(result.projection.scenarios).map(
            ([scenario, item]) => ({
                scenario,
                complete: item.complete,
                targetCount: item.targetCount,
                estimatedMB: formatMB(
                    item.estimatedBytes
                ),
                estimatedMiB: formatMiB(
                    item.estimatedBytes
                ),
                p95ScenarioMB: formatMB(
                    item.p95ScenarioBytes
                ),
                reservedMB: formatMB(
                    item.estimatedBytesWithReserve
                ),
                missingCategories:
                    item.missingCategories.join(", "),
            })
        )
    );

    output.log("\nExecution Timing");

    output.table(
        Object.fromEntries(
            Object.entries(result.timing).map(
                ([name, value]) => [
                    name,
                    formatNumber(value),
                ]
            )
        )
    );

    output.log("\nExperiment Summary");
    output.log("==================");

    output.log(
        `Measured images: ${result.measurements.length}`
    );

    output.log(
        `Received payload: ${
            formatMiB(
                result.downloadStatistics.receivedBytes
            )
        } MiB`
    );

    output.log(
        `Active execution: ${
            formatNumber(
                result.timing.activeExecutionMs / 1000
            )
        } seconds`
    );

    output.log("Storage reserve: 20%");
    output.log("Automatic retries: 0");
    output.log("Artwork files written: 0");
    output.log("Database writes: 0");

    output.log(
        "Projection uses a small, non-random sample."
    );

    output.log(
        "P95 scenarios are not statistical guarantees."
    );

    output.log("Result: PASS");
}

export async function main(
    args = process.argv.slice(2)
) {
    const { mode } = parseArguments(args);

    if (mode === "help") {
        console.log("Artwork Measurement Experiment");
        console.log("");
        console.log("Usage:");
        console.log(
            "  node src/metadata/artwork/index.js"
        );
        console.log(
            "  node src/metadata/artwork/index.js --help"
        );
        console.log(
            "  node --env-file=.env " +
            "src/metadata/artwork/index.js --live"
        );

        return;
    }

    if (mode === "prepare") {
        printPreparation(prepareExperiment());
        return;
    }

    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Error(
            "Live execution requires an interactive terminal."
        );
    }

    const terminal = createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    try {
        printPreparation(prepareExperiment());

        console.log("\nLive Experiment Mode");
        console.log("====================");
        console.log("No artwork files will be retained.");
        console.log("No database writes will be performed.");

        const result = await runArtworkExperiment({
            approve: async details => {
                if (details.stage === "metadata") {
                    console.log(
                        "\nMaximum metadata requests: " +
                        details.maxRequests
                    );
                } else {
                    console.log(
                        "\nPlanned CDN requests: " +
                        details.plannedRequests
                    );

                    console.log(
                        "Maximum payload budget: " +
                        formatMiB(details.maxTotalBytes) +
                        " MiB"
                    );
                }

                const answer = await terminal.question(
                    `Type ${details.expected} to continue: `
                );

                return answer.trim() === details.expected;
            },

            onStage: event => {
                console.log(
                    `\n[${event.stage}] ${event.status}`
                );

                if (event.statistics) {
                    console.log(
                        JSON.stringify(
                            event.statistics,
                            null,
                            2
                        )
                    );
                }
            },

            onProgress: progress => {
                console.log(
                    `[${progress.completed}/${progress.total}] ` +
                    `${progress.sizeBytes} bytes | ` +
                    `${formatNumber(progress.durationMs)} ms | ` +
                    `${formatMiB(progress.receivedBytes)} MiB total`
                );
            },
        });

        printExperimentReport(result);

        if (result.status !== "completed") {
            process.exitCode = 1;
        }
    } finally {
        terminal.close();
    }
}

const isDirectExecution =
    process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
    main().catch(error => {
        console.error("\nArtwork experiment failed.");
        console.error(error.message);

        if (error.cause) {
            console.error(
                `Cause: ${error.cause.code ?? error.cause.name}`
            );

            console.error(error.cause.message);
        }

        if (error.metadataRequests !== undefined) {
            console.error(
                `Metadata requests: ${error.metadataRequests}`
            );
        }

        if (error.statistics) {
            console.error(
                JSON.stringify(error.statistics, null, 2)
            );
        }

        console.error("Result: FAIL");

        process.exitCode = 1;
    });
}
