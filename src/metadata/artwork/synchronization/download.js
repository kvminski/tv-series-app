
import { setTimeout as sleep } from "node:timers/promises";

import {
    ArtworkError,
    downloadArtwork,
    validateArtworkUrl,
} from "../client.js";

export function isRetryableArtworkError(error) {
    return (
        error instanceof ArtworkError &&
        (
            error.code === "TIMEOUT" ||
            error.code === "NETWORK_ERROR" ||
            (
                error.code === "HTTP_ERROR" &&
                error.statusCode >= 500 &&
                error.statusCode <= 599
            )
        )
    );
}

export function createArtworkDownloadExecutor(
    config,
    {
        download = downloadArtwork,
        wait = sleep,
        now = Date.now,
    } = {}
) {
    if (
        config.dryRun !== false ||
        config.syncEnabled !== true ||
        config.confirmed !== true
    ) {
        throw new Error("Live artwork download is not authorized");
    }

    let queue = Promise.resolve();
    let nextRequestAt = 0;
    let stopped = false;

    const statistics = {
        requests: 0,
        retries: 0,
        successfulRequests: 0,
        failedRequests: 0,
        rateLimitResponses: 0,
        downloadedBytes: 0,
    };

    function checkBudget() {
        if (stopped) {
            throw new ArtworkError(
                "Artwork download executor stopped.",
                { code: "EXECUTOR_STOPPED" }
            );
        }

        if (statistics.requests >= config.maxRequests) {
            throw new ArtworkError(
                "Artwork request budget exhausted.",
                { code: "REQUEST_BUDGET_EXCEEDED" }
            );
        }

        const remaining =
            config.maxTotalBytes -
            statistics.downloadedBytes;

        if (remaining <= 0) {
            throw new ArtworkError(
                "Artwork byte budget exhausted.",
                { code: "BYTE_BUDGET_EXCEEDED" }
            );
        }

        return Math.min(
            remaining,
            config.maxImageBytes
        );
    }

    async function execute(url) {
        validateArtworkUrl(url);

        for (
            let attempt = 0;
            attempt <= config.maxRetries;
            attempt++
        ) {
            const maxBytes = checkBudget();

            const delay = Math.max(
                0,
                nextRequestAt - now()
            );

            if (delay > 0) {
                await wait(delay);
            }

            statistics.requests++;

            if (attempt > 0) {
                statistics.retries++;
            }

            try {
                const result = await download(url, {
                    timeoutMs: config.timeoutMs,
                    maxBytes,
                });

                statistics.downloadedBytes +=
                    result.sizeBytes;

                statistics.successfulRequests++;

                nextRequestAt =
                    now() + config.requestDelayMs;

                return result;
            } catch (error) {
                statistics.failedRequests++;

                statistics.downloadedBytes +=
                    error instanceof ArtworkError
                        ? error.receivedBytes
                        : 0;

                nextRequestAt =
                    now() + config.requestDelayMs;

                if (error.statusCode === 429) {
                    statistics.rateLimitResponses++;
                    stopped = true;
                    throw error;
                }

                if (
                    !isRetryableArtworkError(error) ||
                    attempt === config.maxRetries
                ) {
                    throw error;
                }

                const backoff = Math.min(
                    config.maxRetryDelayMs,
                    config.retryBaseDelayMs *
                        config.retryBackoffFactor ** attempt
                );

                nextRequestAt = now() + Math.max(
                    config.requestDelayMs,
                    backoff
                );
            }
        }
    }

    function request(url) {
        const result = queue.then(
            () => execute(url)
        );

        queue = result.catch(() => {});

        return result;
    }

    return Object.freeze({
        request,

        getStatistics() {
            return Object.freeze({
                ...statistics,
            });
        },
    });
}
