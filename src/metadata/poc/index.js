import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

import pool from '../../db.js';

import { tmdbProvider } from '../providers/tmdb/provider.js';

import { POC_CONFIG } from './config.js';
import { buildCatalogue } from './catalogue.js';
import { selectSample } from './sample.js';
import { prepareSources } from './sources.js';
import { matchBatch } from './matching.js';

import {
    collectSeriesMetadata,
    planSeasonCollection,
    collectSeasonMetadata
} from './collection.js';

import { analyzeMetadata } from './analysis.js';

const EXPECTED_DATABASE = 'watchlist';

function validatePool(databasePool) {
    if (
        !databasePool ||
        typeof databasePool.connect !== 'function'
    ) {
        throw new TypeError(
            'A database pool is required.'
        );
    }
}

export async function prepareExperiment(
    databasePool = pool
) {
    validatePool(databasePool);

    const startedAt = performance.now();

    const client = await databasePool.connect();

    let transactionStarted = false;
    let destroyClient = false;

    try {
        await client.query(
            'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'
        );

        transactionStarted = true;

        const { rows } = await client.query(`
            SELECT
                current_database() AS database_name,
                current_setting(
                    'transaction_read_only'
                ) AS read_only
        `);

        if (
            rows[0]?.database_name !==
                EXPECTED_DATABASE
        ) {
            throw new Error(
                'Unexpected PoC target database.'
            );
        }

        if (rows[0]?.read_only !== 'on') {
            throw new Error(
                'Read-only transaction is required.'
            );
        }

        const catalogue = await buildCatalogue(
            client
        );

        const sample = selectSample(
            catalogue.rankings
        );

        const imdbIds = sample.map(
            (item) => item.imdb_id
        );

        const sources = await prepareSources(
            client,
            imdbIds
        );

        if (
            sample.length !== POC_CONFIG.sampleSize ||
            sources.length !== sample.length ||
            sources.some(
                (source, index) =>
                    source.imdbId !== imdbIds[index]
            )
        ) {
            throw new Error(
                'PoC source preparation mismatch.'
            );
        }

        await client.query('COMMIT');

        transactionStarted = false;

        return {
            catalogueStatistics:
                catalogue.statistics,

            sample,
            sources,

            statistics: {
                selectedTitles: sample.length,
                preparedSources: sources.length,

                totalSeasons: sample.reduce(
                    (sum, item) =>
                        sum + item.season_count,
                    0
                ),

                totalEpisodes: sample.reduce(
                    (sum, item) =>
                        sum + item.episode_count,
                    0
                ),

                preparationTimeMs:
                    performance.now() - startedAt
            }
        };
    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query('ROLLBACK');
            } catch {
                destroyClient = true;
            }
        }

        throw error;
    } finally {
        client.release(destroyClient);
    }
}

function validateExperimentInput(
    preparation,
    provider,
    approveSeasonCollection,
    requestDelayMs
) {
    if (
        !preparation ||
        !Array.isArray(preparation.sample) ||
        !Array.isArray(preparation.sources) ||
        preparation.sample.length !==
            POC_CONFIG.sampleSize ||
        preparation.sources.length !==
            preparation.sample.length
    ) {
        throw new TypeError(
            'Invalid PoC preparation.'
        );
    }

    const sampleIds = preparation.sample.map(
        (item) => item?.imdb_id
    );

    if (
        sampleIds.some(
            (id) =>
                typeof id !== 'string' ||
                !/^tt\d{7,}$/.test(id)
        ) ||
        new Set(sampleIds).size !== sampleIds.length ||
        preparation.sources.some(
            (source, index) =>
                source?.imdbId !== sampleIds[index]
        )
    ) {
        throw new Error(
            'Invalid PoC source identity.'
        );
    }

    if (
        !provider ||
        typeof provider.findByImdbId !== 'function' ||
        typeof provider.getSeriesDetails !== 'function' ||
        typeof provider.getSeasonDetails !== 'function'
    ) {
        throw new TypeError(
            'Invalid metadata provider.'
        );
    }

    if (
        typeof approveSeasonCollection !== 'function'
    ) {
        throw new TypeError(
            'Season approval callback is required.'
        );
    }

    if (
        !Number.isSafeInteger(requestDelayMs) ||
        requestDelayMs < 0
    ) {
        throw new TypeError(
            'Invalid request delay.'
        );
    }
}

function createEmptySeasonCollection(
    seriesCount,
    plannedRequests
) {
    return {
        records: [],

        statistics: {
            seriesCount,
            plannedRequests,
            collectedSeasons: 0,
            collectedEpisodes: 0,
            requestCount: 0,
            totalRequestMs: 0,
            averageRequestMs: 0,
            minRequestMs: 0,
            maxRequestMs: 0,
            totalExecutionMs: 0
        }
    };
}

export async function runExperiment(
    preparation,
    provider,
    {
        approveSeasonCollection,
        requestDelayMs = POC_CONFIG.requestDelayMs
    } = {}
) {
    validateExperimentInput(
        preparation,
        provider,
        approveSeasonCollection,
        requestDelayMs
    );

    const startedAt = performance.now();

    const matching = await matchBatch(
        preparation.sources,
        provider,
        { requestDelayMs }
    );

    if (
        matching.statistics.statusCounts.matched > 0 &&
        requestDelayMs > 0
    ) {
        await delay(requestDelayMs);
    }

    const seriesCollection =
        await collectSeriesMetadata(
            matching.results,
            provider,
            { requestDelayMs }
        );

    const seasonPlan = planSeasonCollection(
        seriesCollection.records,
        {
            includeSpecialSeasons:
                POC_CONFIG.includeSpecialSeasons
        }
    );

    const plannedRequests =
        seasonPlan.statistics.plannedRequests;

    if (
        !Number.isSafeInteger(plannedRequests) ||
        plannedRequests < 0
    ) {
        throw new Error(
            'Invalid season request plan.'
        );
    }

    let seasonCollection =
        createEmptySeasonCollection(
            seriesCollection.records.length,
            plannedRequests
        );

    let seasonCollectionApproved =
        plannedRequests === 0;

    let approvalTimeMs = 0;

    if (plannedRequests > 0) {
        const approvalStartedAt =
            performance.now();

        const approval =
            await approveSeasonCollection({
                matchingStatistics:
                    structuredClone(
                        matching.statistics
                    ),

                seriesStatistics:
                    structuredClone(
                        seriesCollection.statistics
                    ),

                seasonPlanStatistics:
                    structuredClone(
                        seasonPlan.statistics
                    )
            });

        approvalTimeMs =
            performance.now() - approvalStartedAt;

        if (typeof approval !== 'boolean') {
            throw new TypeError(
                'Season approval must be a boolean.'
            );
        }

        seasonCollectionApproved = approval;
    }

    if (seasonCollectionApproved) {
        if (
            plannedRequests > 0 &&
            requestDelayMs > 0
        ) {
            await delay(requestDelayMs);
        }

        seasonCollection =
            await collectSeasonMetadata(
                seriesCollection.records,
                provider,
                {
                    requestDelayMs,

                    includeSpecialSeasons:
                        POC_CONFIG.includeSpecialSeasons,

                    maxRequests: plannedRequests
                }
            );
    }

    const analysis = analyzeMetadata({
        sample: preparation.sample,
        matching,
        seriesCollection,
        seasonCollection
    });

    const totalExecutionMs =
        performance.now() - startedAt;

    return {
        status: seasonCollectionApproved
            ? 'completed'
            : 'partial',

        preparation,
        matching,
        seriesCollection,
        seasonPlan,
        seasonCollection,
        analysis,

        statistics: {
            seasonCollectionApproved,
            plannedSeasonRequests: plannedRequests,
            approvalTimeMs,
            totalExecutionMs,

            activeExecutionMs:
                totalExecutionMs - approvalTimeMs
        }
    };
}

export function printPreparation(preparation) {
    console.log('\nTarget catalogue:');
    console.table(
        preparation.catalogueStatistics
    );

    console.log('\nSelected productions:');

    console.table(
        preparation.sample.map(
            (item, index) => ({
                number: index + 1,
                imdbId: item.imdb_id,
                title: item.primary_title,
                year: item.start_year,
                ranking: item.selectionRanking,
                rank: item.rank,
                seasons: item.season_count,
                episodes: item.episode_count
            })
        )
    );

    console.log('\nPreparation statistics:');

    console.table(
        preparation.statistics
    );
}

export function printReport(result) {
    console.log('\n=== Metadata PoC Report ===');

    console.log(
        `Experiment status: ${result.status}`
    );

    console.log('\nMatching status distribution:');

    console.table(
        result.matching.statistics.statusCounts
    );

    console.log('\nMatching results:');

    console.table(
        result.matching.results.map(
            (item, index) => ({
                imdbId: item.imdbId,

                title:
                    result.preparation.sources[index]
                        .primaryTitle,

                status: item.status,
                candidates: item.candidateCount,

                providerId:
                    item.matchedCandidate?.providerId ??
                    null,

                durationMs:
                    item.durationMs.toFixed(2)
            })
        )
    );

    console.log('\nSeries collection statistics:');

    console.table(
        result.seriesCollection.statistics
    );

    console.log('\nSeason collection plan:');

    console.table(
        result.seasonPlan.statistics
    );

    console.log('\nSeason collection statistics:');

    console.table(
        result.seasonCollection.statistics
    );

    for (
        const [category, coverage]
        of Object.entries(result.analysis.coverage)
    ) {
        console.log(
            `\nMetadata coverage: ${category}`
        );

        console.table(
            coverage.map((item) => ({
                ...item,

                coveragePercent:
                    item.coveragePercent === null
                        ? null
                        : item.coveragePercent.toFixed(2)
            }))
        );
    }

    console.log('\nCatalogue discrepancy summary:');

    const discrepancyStatistics =
        result.analysis.discrepancies.statistics;

    console.table({
        imdbVsDeclaredSeasons:
            discrepancyStatistics.imdbVsDeclaredSeasons,

        imdbVsDeclaredEpisodes:
            discrepancyStatistics.imdbVsDeclaredEpisodes,

        declaredVsCollectedSeasons:
            discrepancyStatistics.declaredVsCollectedSeasons,

        declaredVsCollectedEpisodes:
            discrepancyStatistics.declaredVsCollectedEpisodes,

        imdbVsCollectedEpisodes:
            discrepancyStatistics.imdbVsCollectedEpisodes,

        summaryVsCollectedEpisodes:
            discrepancyStatistics.summaryVsCollectedEpisodes
    });

    console.log('\nCatalogue discrepancies:');

    console.table(
        result.analysis.discrepancies.records.map(
            (item) => ({
                imdbId: item.imdbId,
                title: item.title,

                imdbSeasons:
                    item.imdbVsDeclaredSeasons.reference,

                providerSeasons:
                    item.imdbVsDeclaredSeasons.observed,

                seasonDifference:
                    item.imdbVsDeclaredSeasons.difference,

                imdbEpisodes:
                    item.imdbVsDeclaredEpisodes.reference,

                providerEpisodes:
                    item.imdbVsDeclaredEpisodes.observed,

                episodeDifference:
                    item.imdbVsDeclaredEpisodes.difference,

                collectedEpisodes:
                    item.imdbVsCollectedEpisodes.observed
            })
        )
    );

    console.log('\nMetadata storage:');

    console.table(
        result.analysis.storage.categories
    );

    console.log(
        'Total normalized metadata bytes:',
        result.analysis.storage.totalMetadataBytes
    );

    console.log('\nArtwork references:');

    console.table(
        result.analysis.storage.artwork
    );

    console.log('\nPerformance stages:');

    console.table(
        result.analysis.performance.stages
    );

    const {
        stages,
        ...performanceSummary
    } = result.analysis.performance;

    console.log('\nPerformance summary:');

    console.table(performanceSummary);

    console.log('\nExperiment statistics:');

    console.table({
        matchingRatePercent:
            (
                result.matching.statistics.matchingRate *
                100
            ).toFixed(2),

        ...result.statistics
    });

    console.log('\nMetadata persistence: disabled');
    console.log('Artwork downloads: disabled');
}

async function requestApproval(
    terminal,
    message,
    expectedAnswer
) {
    const answer = await terminal.question(
        `\n${message}\n> `
    );

    return answer.trim() === expectedAnswer;
}

export async function main(
    args = process.argv.slice(2)
) {
    let terminal;

    try {
        if (
            args.length > 1 ||
            (
                args.length === 1 &&
                args[0] !== '--live'
            )
        ) {
            throw new Error(
                'Usage: node --env-file=.env ' +
                'src/metadata/poc/index.js [--live]'
            );
        }

        const live = args.includes('--live');

        if (
            live &&
            (
                !process.stdin.isTTY ||
                !process.stdout.isTTY
            )
        ) {
            throw new Error(
                'Live mode requires an interactive terminal.'
            );
        }

        console.log('=== Watchlist Metadata PoC ===');

        console.log(
            `Mode: ${live ? 'live' : 'preparation'}`
        );

        const preparation =
            await prepareExperiment(pool);

        printPreparation(preparation);

        if (!live) {
            console.log(
                '\nPreparation completed.'
            );

            console.log(
                'Real TMDB requests: 0'
            );

            console.log(
                'Database writes: 0'
            );

            return;
        }

        terminal = createInterface({
            input: process.stdin,
            output: process.stdout
        });

        const liveApproved =
            await requestApproval(
                terminal,

                'Approve up to 100 initial TMDB requests. ' +
                'Type START to continue.',

                'START'
            );

        if (!liveApproved) {
            console.log(
                '\nLive execution cancelled.'
            );

            return;
        }

        const result = await runExperiment(
            preparation,
            tmdbProvider,
            {
                approveSeasonCollection:
                    async (summary) => {
                        console.log(
                            '\nMatching results:'
                        );

                        console.table(
                            summary.matchingStatistics
                                .statusCounts
                        );

                        console.log(
                            '\nSeries collection statistics:'
                        );

                        console.table(
                            summary.seriesStatistics
                        );

                        console.log(
                            '\nSeason request plan:'
                        );

                        console.table(
                            summary.seasonPlanStatistics
                        );

                        const count =
                            summary.seasonPlanStatistics
                                .plannedRequests;

                        return requestApproval(
                            terminal,

                            `Approve ${count} season requests. ` +
                            `Type COLLECT ${count} to continue.`,

                            `COLLECT ${count}`
                        );
                    }
            }
        );

        printReport(result);
    } finally {
        terminal?.close();

        await pool.end();
    }
}

const isDirectExecution =
    process.argv[1] &&
    import.meta.url ===
        pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
    main().catch((error) => {
        console.error(
            'Metadata PoC failed:',
            error.code ?? error.name ?? 'ERROR'
        );

        process.exitCode = 1;
    });
}
