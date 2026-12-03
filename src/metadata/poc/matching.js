import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

import {
    matchSeries
} from '../matching/service.js';

import {
    MATCH_STATUS
} from '../matching/constants.js';

import {
    POC_CONFIG
} from './config.js';

function validateInput(
    sources,
    provider,
    requestDelayMs
) {
    if (!Array.isArray(sources)) {
        throw new TypeError(
            'Sources must be an array.'
        );
    }

    if (
        !provider ||
        typeof provider.findByImdbId !== 'function'
    ) {
        throw new TypeError(
            'A valid metadata provider is required.'
        );
    }

    if (
        !Number.isSafeInteger(requestDelayMs) ||
        requestDelayMs < 0 ||
        requestDelayMs > 60000
    ) {
        throw new TypeError(
            'Invalid request delay.'
        );
    }

    const uniqueIds = new Set();

    for (const source of sources) {
        if (
            !source ||
            typeof source.imdbId !== 'string' ||
            !/^tt\d{7,}$/.test(source.imdbId)
        ) {
            throw new TypeError(
                'Invalid matching source.'
            );
        }

        if (uniqueIds.has(source.imdbId)) {
            throw new Error(
                'Duplicate matching source.'
            );
        }

        uniqueIds.add(source.imdbId);
    }
}

export async function matchBatch(
    sources,
    provider,
    {
        requestDelayMs = POC_CONFIG.requestDelayMs
    } = {}
) {
    validateInput(
        sources,
        provider,
        requestDelayMs
    );

    const results = [];

    const statusCounts = Object.fromEntries(
        Object.values(MATCH_STATUS).map(
            (status) => [status, 0]
        )
    );

    const startedAt = performance.now();

    for (const [index, source] of sources.entries()) {
        if (index > 0 && requestDelayMs > 0) {
            await delay(requestDelayMs);
        }

        const matchingStartedAt =
            performance.now();

        const result = await matchSeries(
            source,
            provider
        );

        const durationMs =
            performance.now() - matchingStartedAt;

        if (
            !Object.hasOwn(
                statusCounts,
                result.status
            )
        ) {
            throw new Error(
                'Unexpected matching status.'
            );
        }

        statusCounts[result.status]++;

        results.push({
            ...result,
            durationMs
        });
    }

    const totalMatchingMs = results.reduce(
        (sum, result) =>
            sum + result.durationMs,
        0
    );

    return {
        results,
        statistics: {
            requestedSources: sources.length,
            processedSources: results.length,
            statusCounts,
            matchingRate:
                results.length === 0
                    ? 0
                    : statusCounts[MATCH_STATUS.MATCHED] /
                        results.length,
            totalMatchingMs,
            averageMatchingMs:
                results.length === 0
                    ? 0
                    : totalMatchingMs / results.length,
            minMatchingMs:
                results.length === 0
                    ? 0
                    : Math.min(
                        ...results.map(
                            (result) => result.durationMs
                        )
                    ),
            maxMatchingMs:
                results.length === 0
                    ? 0
                    : Math.max(
                        ...results.map(
                            (result) => result.durationMs
                        )
                    ),
            totalExecutionMs:
                performance.now() - startedAt
        }
    };
}
