import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

import {
    MATCH_STATUS
} from '../matching/constants.js';

import {
    POC_CONFIG
} from './config.js';

function validateOptions(
    provider,
    method,
    requestDelayMs
) {
    if (
        !provider ||
        typeof provider[method] !== 'function'
    ) {
        throw new TypeError(
            `Metadata provider must implement ${method}.`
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
}

function isPositiveId(value) {
    return Number.isSafeInteger(value) &&
        value > 0;
}

function isNonNegativeInteger(value) {
    return Number.isSafeInteger(value) &&
        value >= 0;
}

function createRequestTracker(requestDelayMs) {
    const startedAt = performance.now();

    const durations = [];

    return {
        async execute(operation) {
            if (
                durations.length > 0 &&
                requestDelayMs > 0
            ) {
                await delay(requestDelayMs);
            }

            const requestStartedAt =
                performance.now();

            const result = await operation();

            durations.push(
                performance.now() -
                requestStartedAt
            );

            return result;
        },

        getStatistics() {
            const totalRequestMs = durations.reduce(
                (sum, duration) => sum + duration,
                0
            );

            return {
                requestCount: durations.length,
                totalRequestMs,
                averageRequestMs:
                    durations.length === 0
                        ? 0
                        : totalRequestMs /
                            durations.length,
                minRequestMs:
                    durations.length === 0
                        ? 0
                        : Math.min(...durations),
                maxRequestMs:
                    durations.length === 0
                        ? 0
                        : Math.max(...durations),
                totalExecutionMs:
                    performance.now() - startedAt
            };
        }
    };
}

function validateMatchingResults(results) {
    if (!Array.isArray(results)) {
        throw new TypeError(
            'Matching results must be an array.'
        );
    }

    const imdbIds = new Set();
    const providerIds = new Set();

    for (const result of results) {
        if (
            !result ||
            typeof result.imdbId !== 'string' ||
            !/^tt\d{7,}$/.test(result.imdbId) ||
            !Object.values(MATCH_STATUS).includes(
                result.status
            )
        ) {
            throw new Error(
                'Invalid matching result.'
            );
        }

        if (imdbIds.has(result.imdbId)) {
            throw new Error(
                'Duplicate matching result.'
            );
        }

        imdbIds.add(result.imdbId);

        if (result.status !== MATCH_STATUS.MATCHED) {
            continue;
        }

        const candidate = result.matchedCandidate;

        if (
            !candidate ||
            !isPositiveId(candidate.providerId) ||
            typeof candidate.provider !== 'string' ||
            candidate.provider.length === 0
        ) {
            throw new Error(
                'Invalid matched candidate.'
            );
        }

        const key =
            `${candidate.provider}:${candidate.providerId}`;

        if (providerIds.has(key)) {
            throw new Error(
                'Duplicate matched provider identity.'
            );
        }

        providerIds.add(key);
    }
}

function validateSeriesDetails(
    details,
    candidate
) {
    if (
        !details ||
        !details.series ||
        details.series.provider !== candidate.provider ||
        details.series.providerId !== candidate.providerId ||
        !Array.isArray(details.seasons)
    ) {
        throw new Error(
            'Invalid series details.'
        );
    }

    const seasonIds = new Set();
    const seasonNumbers = new Set();

    for (const season of details.seasons) {
        if (
            !season ||
            season.provider !== candidate.provider ||
            season.seriesProviderId !== candidate.providerId ||
            !isPositiveId(season.providerId) ||
            !isNonNegativeInteger(season.seasonNumber)
        ) {
            throw new Error(
                'Invalid season summary.'
            );
        }

        if (
            seasonIds.has(season.providerId) ||
            seasonNumbers.has(season.seasonNumber)
        ) {
            throw new Error(
                'Duplicate season summary.'
            );
        }

        seasonIds.add(season.providerId);
        seasonNumbers.add(season.seasonNumber);
    }
}

function validateSeasonDetails(
    details,
    summary
) {
    if (
        !details ||
        !details.season ||
        !Array.isArray(details.episodes)
    ) {
        throw new Error(
            'Invalid season details.'
        );
    }

    const { season, episodes } = details;

    if (
        season.provider !== summary.provider ||
        season.providerId !== summary.providerId ||
        season.seriesProviderId !== summary.seriesProviderId ||
        season.seasonNumber !== summary.seasonNumber
    ) {
        throw new Error(
            'Season identity mismatch.'
        );
    }

    const episodeIds = new Set();
    const episodeNumbers = new Set();

    for (const episode of episodes) {
        if (
            !episode ||
            episode.provider !== season.provider ||
            episode.seriesProviderId !== season.seriesProviderId ||
            episode.seasonProviderId !== season.providerId ||
            episode.seasonNumber !== season.seasonNumber ||
            !isPositiveId(episode.providerId) ||
            !isNonNegativeInteger(episode.episodeNumber)
        ) {
            throw new Error(
                'Invalid episode identity.'
            );
        }

        if (
            episodeIds.has(episode.providerId) ||
            episodeNumbers.has(episode.episodeNumber)
        ) {
            throw new Error(
                'Duplicate episode identity.'
            );
        }

        episodeIds.add(episode.providerId);
        episodeNumbers.add(episode.episodeNumber);
    }
}

export async function collectSeriesMetadata(
    matchingResults,
    provider,
    {
        requestDelayMs = POC_CONFIG.requestDelayMs
    } = {}
) {
    validateOptions(
        provider,
        'getSeriesDetails',
        requestDelayMs
    );

    validateMatchingResults(matchingResults);

    const tracker =
        createRequestTracker(requestDelayMs);

    const records = [];

    for (const result of matchingResults) {
        if (result.status !== MATCH_STATUS.MATCHED) {
            continue;
        }

        const candidate = result.matchedCandidate;

        const details = await tracker.execute(
            () => provider.getSeriesDetails(
                candidate.providerId
            )
        );

        validateSeriesDetails(
            details,
            candidate
        );

        records.push({
            imdbId: result.imdbId,
            series: details.series,
            seasonSummaries: details.seasons
        });
    }

    const summaries = records.flatMap(
        (record) => record.seasonSummaries
    );

    return {
        records,
        statistics: {
            inputResults: matchingResults.length,
            collectedSeries: records.length,
            skippedResults:
                matchingResults.length - records.length,
            seasonSummaries: summaries.length,
            regularSeasons: summaries.filter(
                (season) => season.seasonNumber > 0
            ).length,
            specialSeasons: summaries.filter(
                (season) => season.seasonNumber === 0
            ).length,
            ...tracker.getStatistics()
        }
    };
}

export function planSeasonCollection(
    seriesRecords,
    {
        includeSpecialSeasons =
            POC_CONFIG.includeSpecialSeasons
    } = {}
) {
    if (!Array.isArray(seriesRecords)) {
        throw new TypeError(
            'Series records must be an array.'
        );
    }

    if (typeof includeSpecialSeasons !== 'boolean') {
        throw new TypeError(
            'Invalid special season configuration.'
        );
    }

    const tasks = [];
    const imdbIds = new Set();
    const seriesIds = new Set();

    let skippedSpecialSeasons = 0;

    for (const record of seriesRecords) {
        if (
            !record ||
            typeof record.imdbId !== 'string' ||
            !/^tt\d{7,}$/.test(record.imdbId) ||
            !record.series ||
            !isPositiveId(record.series.providerId) ||
            typeof record.series.provider !== 'string'
        ) {
            throw new Error(
                'Invalid series record.'
            );
        }

        const key =
            `${record.series.provider}:${record.series.providerId}`;

        if (
            imdbIds.has(record.imdbId) ||
            seriesIds.has(key)
        ) {
            throw new Error(
                'Duplicate series record.'
            );
        }

        imdbIds.add(record.imdbId);
        seriesIds.add(key);

        validateSeriesDetails(
            {
                series: record.series,
                seasons: record.seasonSummaries
            },
            record.series
        );

        const summaries = [
            ...record.seasonSummaries
        ].sort(
            (a, b) => a.seasonNumber - b.seasonNumber
        );

        for (const summary of summaries) {
            if (
                summary.seasonNumber === 0 &&
                !includeSpecialSeasons
            ) {
                skippedSpecialSeasons++;
                continue;
            }

            tasks.push({
                imdbId: record.imdbId,
                summary
            });
        }
    }

    return {
        tasks,
        statistics: {
            seriesCount: seriesRecords.length,
            plannedRequests: tasks.length,
            skippedSpecialSeasons,
            includeSpecialSeasons
        }
    };
}

export async function collectSeasonMetadata(
    seriesRecords,
    provider,
    {
        requestDelayMs = POC_CONFIG.requestDelayMs,
        includeSpecialSeasons =
            POC_CONFIG.includeSpecialSeasons,
        maxRequests
    } = {}
) {
    validateOptions(
        provider,
        'getSeasonDetails',
        requestDelayMs
    );

    if (!isNonNegativeInteger(maxRequests)) {
        throw new TypeError(
            'A valid season request budget is required.'
        );
    }

    const plan = planSeasonCollection(
        seriesRecords,
        { includeSpecialSeasons }
    );

    if (plan.tasks.length > maxRequests) {
        throw new Error(
            'Season request budget exceeded.'
        );
    }

    const tracker =
        createRequestTracker(requestDelayMs);

    const records = [];

    for (const { imdbId, summary } of plan.tasks) {
        const details = await tracker.execute(
            () => provider.getSeasonDetails(
                summary.seriesProviderId,
                summary.seasonNumber
            )
        );

        validateSeasonDetails(
            details,
            summary
        );

        records.push({
            imdbId,
            season: details.season,
            episodes: details.episodes
        });
    }

    return {
        records,
        statistics: {
            ...plan.statistics,
            collectedSeasons: records.length,
            collectedEpisodes: records.reduce(
                (sum, record) =>
                    sum + record.episodes.length,
                0
            ),
            ...tracker.getStatistics()
        }
    };
}
