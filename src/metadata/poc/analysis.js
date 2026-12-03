const SERIES_FIELDS = Object.freeze([
    'overview',
    'posterPath',
    'backdropPath',
    'originalLanguage',
    'originCountries',
    'productionCountries',
    'spokenLanguages',
    'firstAirDate',
    'lastAirDate',
    'status',
    'type',
    'inProduction',
    'seasonCount',
    'episodeCount',
    'genres',
    'networks',
    'creators'
]);

const SEASON_FIELDS = Object.freeze([
    'name',
    'overview',
    'airDate',
    'posterPath',
    'episodeCount'
]);

const EPISODE_FIELDS = Object.freeze([
    'name',
    'overview',
    'airDate',
    'runtimeMinutes',
    'stillPath'
]);

function validateRecords(records, name) {
    if (
        !Array.isArray(records) ||
        records.some(
            (record) =>
                !record ||
                typeof record !== 'object' ||
                Array.isArray(record)
        )
    ) {
        throw new TypeError(
            `Invalid ${name} records.`
        );
    }
}

export function hasMetadataValue(value) {
    if (value === null || value === undefined) {
        return false;
    }

    if (typeof value === 'string') {
        return value.trim().length > 0;
    }

    if (Array.isArray(value)) {
        return value.length > 0;
    }

    if (typeof value === 'number') {
        return Number.isFinite(value);
    }

    if (typeof value === 'boolean') {
        return true;
    }

    if (typeof value === 'object') {
        return Object.keys(value).length > 0;
    }

    return false;
}

export function calculateCoverage(records, fields) {
    validateRecords(records, 'metadata');

    if (
        !Array.isArray(fields) ||
        fields.some(
            (field) =>
                typeof field !== 'string' ||
                field.trim().length === 0
        ) ||
        new Set(fields).size !== fields.length
    ) {
        throw new TypeError(
            'Invalid coverage fields.'
        );
    }

    return fields.map((field) => {
        const available = records.filter(
            (record) =>
                Object.hasOwn(record, field) &&
                hasMetadataValue(record[field])
        ).length;

        return {
            field,
            total: records.length,
            available,
            missing: records.length - available,
            coveragePercent:
                records.length === 0
                    ? null
                    : available / records.length * 100
        };
    });
}

function extractMetadata(
    seriesRecords,
    seasonRecords
) {
    validateRecords(seriesRecords, 'series');
    validateRecords(seasonRecords, 'season');

    const series = seriesRecords.map(
        (record) => record.series
    );

    const seasonSummaries = seriesRecords.flatMap(
        (record) => {
            validateRecords(
                record.seasonSummaries,
                'season summary'
            );

            return record.seasonSummaries;
        }
    );

    const seasons = seasonRecords.map(
        (record) => record.season
    );

    const episodes = seasonRecords.flatMap(
        (record) => {
            validateRecords(
                record.episodes,
                'episode'
            );

            return record.episodes;
        }
    );

    validateRecords(series, 'series metadata');
    validateRecords(seasons, 'season metadata');

    return {
        series,
        seasonSummaries,
        seasons,
        episodes
    };
}

export function analyzeMetadataCoverage(
    seriesRecords,
    seasonRecords
) {
    const metadata = extractMetadata(
        seriesRecords,
        seasonRecords
    );

    return {
        series: calculateCoverage(
            metadata.series,
            SERIES_FIELDS
        ),
        seasons: calculateCoverage(
            metadata.seasons,
            SEASON_FIELDS
        ),
        episodes: calculateCoverage(
            metadata.episodes,
            EPISODE_FIELDS
        )
    };
}

function isKnownCount(value) {
    return Number.isSafeInteger(value) &&
        value >= 0;
}

function compareCounts(reference, observed) {
    if (
        !isKnownCount(reference) ||
        !isKnownCount(observed)
    ) {
        return {
            reference: isKnownCount(reference)
                ? reference
                : null,
            observed: isKnownCount(observed)
                ? observed
                : null,
            difference: null,
            status: 'unknown'
        };
    }

    const difference = observed - reference;

    return {
        reference,
        observed,
        difference,
        status:
            difference === 0
                ? 'equal'
                : difference > 0
                    ? 'higher'
                    : 'lower'
    };
}

function summarizeComparisons(comparisons) {
    const counts = {
        equal: 0,
        higher: 0,
        lower: 0,
        unknown: 0
    };

    for (const comparison of comparisons) {
        counts[comparison.status]++;
    }

    return {
        total: comparisons.length,
        ...counts
    };
}

function indexByImdbId(records, name) {
    validateRecords(records, name);

    const index = new Map();

    for (const record of records) {
        const imdbId =
            record.imdbId ?? record.imdb_id;

        if (
            typeof imdbId !== 'string' ||
            !/^tt\d{7,}$/.test(imdbId)
        ) {
            throw new Error(
                `Invalid ${name} IMDb identifier.`
            );
        }

        if (index.has(imdbId)) {
            throw new Error(
                `Duplicate ${name} IMDb identifier.`
            );
        }

        index.set(imdbId, record);
    }

    return index;
}

export function analyzeDiscrepancies(
    sample,
    seriesRecords,
    seasonRecords
) {
    const sampleIndex = indexByImdbId(
        sample,
        'sample'
    );

    const seriesIndex = indexByImdbId(
        seriesRecords,
        'series'
    );

    extractMetadata(
        seriesRecords,
        seasonRecords
    );

    const seasonsBySeries = new Map();
    const seenSeasons = new Set();

    for (const record of seasonRecords) {
        const parent = seriesIndex.get(
            record.imdbId
        );

        if (!parent) {
            throw new Error(
                'Season without collected series.'
            );
        }

        const summary = parent.seasonSummaries.find(
            (item) =>
                item.providerId ===
                    record.season.providerId &&
                item.seasonNumber ===
                    record.season.seasonNumber
        );

        if (
            !summary ||
            record.season.provider !==
                parent.series.provider ||
            record.season.seriesProviderId !==
                parent.series.providerId
        ) {
            throw new Error(
                'Season identity mismatch.'
            );
        }

        const key =
            `${record.imdbId}:${record.season.seasonNumber}`;

        if (seenSeasons.has(key)) {
            throw new Error(
                'Duplicate collected season.'
            );
        }

        seenSeasons.add(key);

        if (!seasonsBySeries.has(record.imdbId)) {
            seasonsBySeries.set(
                record.imdbId,
                []
            );
        }

        seasonsBySeries.get(
            record.imdbId
        ).push(record);
    }

    const records = [];

    for (const [imdbId, record] of seriesIndex) {
        const source = sampleIndex.get(imdbId);

        if (!source) {
            throw new Error(
                'Collected series outside sample.'
            );
        }

        const regularSummaries =
            record.seasonSummaries.filter(
                (season) => season.seasonNumber > 0
            );

        const collectedRegularSeasons = (
            seasonsBySeries.get(imdbId) ?? []
        ).filter(
            (item) => item.season.seasonNumber > 0
        );

        const collectedEpisodes =
            collectedRegularSeasons.reduce(
                (sum, item) =>
                    sum + item.episodes.length,
                0
            );

        const completeSeasonCollection =
            regularSummaries.length ===
                collectedRegularSeasons.length;

        records.push({
            imdbId,
            title: source.primary_title,
            completeSeasonCollection,

            imdbVsDeclaredSeasons: compareCounts(
                source.season_count,
                record.series.seasonCount
            ),

            imdbVsDeclaredEpisodes: compareCounts(
                source.episode_count,
                record.series.episodeCount
            ),

            declaredVsCollectedSeasons: compareCounts(
                record.series.seasonCount,
                completeSeasonCollection
                    ? collectedRegularSeasons.length
                    : null
            ),

            declaredVsCollectedEpisodes: compareCounts(
                record.series.episodeCount,
                completeSeasonCollection
                    ? collectedEpisodes
                    : null
            ),

            imdbVsCollectedEpisodes: compareCounts(
                source.episode_count,
                completeSeasonCollection
                    ? collectedEpisodes
                    : null
            )
        });
    }

    const seasonComparisons = seasonRecords.map(
        (record) => {
            const parent = seriesIndex.get(
                record.imdbId
            );

            const summary = parent.seasonSummaries.find(
                (item) =>
                    item.providerId ===
                    record.season.providerId
            );

            return {
                imdbId: record.imdbId,
                seasonNumber:
                    record.season.seasonNumber,
                summaryVsCollectedEpisodes:
                    compareCounts(
                        summary.episodeCount,
                        record.episodes.length
                    )
            };
        }
    );

    const comparisonFields = [
        'imdbVsDeclaredSeasons',
        'imdbVsDeclaredEpisodes',
        'declaredVsCollectedSeasons',
        'declaredVsCollectedEpisodes',
        'imdbVsCollectedEpisodes'
    ];

    return {
        records,
        seasonComparisons,

        statistics: {
            sampleTitles: sample.length,
            comparedSeries: records.length,
            uncollectedSeries:
                sample.length - records.length,
            completeSeasonCollections:
                records.filter(
                    (record) =>
                        record.completeSeasonCollection
                ).length,

            ...Object.fromEntries(
                comparisonFields.map(
                    (field) => [
                        field,
                        summarizeComparisons(
                            records.map(
                                (record) => record[field]
                            )
                        )
                    ]
                )
            ),

            summaryVsCollectedEpisodes:
                summarizeComparisons(
                    seasonComparisons.map(
                        (record) =>
                            record.summaryVsCollectedEpisodes
                    )
                )
        }
    };
}

function measureStorage(records) {
    const sizes = records.map(
        (record) =>
            Buffer.byteLength(
                JSON.stringify(record),
                'utf8'
            )
    );

    const totalBytes = sizes.reduce(
        (sum, size) => sum + size,
        0
    );

    return {
        records: records.length,
        totalBytes,
        averageBytes:
            records.length === 0
                ? 0
                : totalBytes / records.length,
        minBytes:
            sizes.length === 0
                ? 0
                : sizes.reduce(
                    (min, size) => Math.min(min, size)
                ),
        maxBytes:
            sizes.length === 0
                ? 0
                : sizes.reduce(
                    (max, size) => Math.max(max, size)
                )
    };
}

function analyzeArtworkPaths(records, field) {
    const paths = records
        .map((record) => record[field])
        .filter(
            (value) =>
                typeof value === 'string' &&
                value.trim().length > 0
        );

    return {
        totalRecords: records.length,
        availablePaths: paths.length,
        missingPaths:
            records.length - paths.length,
        uniquePaths: new Set(paths).size
    };
}

export function analyzeStorage(
    seriesRecords,
    seasonRecords
) {
    const metadata = extractMetadata(
        seriesRecords,
        seasonRecords
    );

    const categories = {
        series: measureStorage(metadata.series),

        seasonSummaries: measureStorage(
            metadata.seasonSummaries
        ),

        seasons: measureStorage(metadata.seasons),

        episodes: measureStorage(metadata.episodes)
    };

    const totalMetadataBytes = Object.values(
        categories
    ).reduce(
        (sum, category) =>
            sum + category.totalBytes,
        0
    );

    return {
        categories,
        totalMetadataBytes,

        artwork: {
            seriesPosters: analyzeArtworkPaths(
                metadata.series,
                'posterPath'
            ),

            seriesBackdrops: analyzeArtworkPaths(
                metadata.series,
                'backdropPath'
            ),

            seasonSummaryPosters: analyzeArtworkPaths(
                metadata.seasonSummaries,
                'posterPath'
            ),

            seasonPosters: analyzeArtworkPaths(
                metadata.seasons,
                'posterPath'
            ),

            episodeStills: analyzeArtworkPaths(
                metadata.episodes,
                'stillPath'
            )
        }
    };
}

function validatePerformanceStage(
    name,
    requestCount,
    requestTimeMs,
    executionTimeMs
) {
    if (
        !isKnownCount(requestCount) ||
        !Number.isFinite(requestTimeMs) ||
        requestTimeMs < 0 ||
        !Number.isFinite(executionTimeMs) ||
        executionTimeMs < requestTimeMs
    ) {
        throw new Error(
            `Invalid ${name} performance statistics.`
        );
    }

    return {
        requestCount,
        requestTimeMs,
        executionTimeMs,
        averageRequestMs:
            requestCount === 0
                ? 0
                : requestTimeMs / requestCount,
        overheadMs:
            executionTimeMs - requestTimeMs
    };
}

export function analyzePerformance(
    matchingStatistics,
    seriesStatistics,
    seasonStatistics
) {
    const stages = {
        matching: validatePerformanceStage(
            'matching',
            matchingStatistics?.processedSources,
            matchingStatistics?.totalMatchingMs,
            matchingStatistics?.totalExecutionMs
        ),

        series: validatePerformanceStage(
            'series',
            seriesStatistics?.requestCount,
            seriesStatistics?.totalRequestMs,
            seriesStatistics?.totalExecutionMs
        ),

        seasons: validatePerformanceStage(
            'season',
            seasonStatistics?.requestCount,
            seasonStatistics?.totalRequestMs,
            seasonStatistics?.totalExecutionMs
        )
    };

    const values = Object.values(stages);

    const totalRequests = values.reduce(
        (sum, stage) =>
            sum + stage.requestCount,
        0
    );

    const totalRequestMs = values.reduce(
        (sum, stage) =>
            sum + stage.requestTimeMs,
        0
    );

    const totalExecutionMs = values.reduce(
        (sum, stage) =>
            sum + stage.executionTimeMs,
        0
    );

    return {
        stages,
        totalRequests,
        totalRequestMs,
        totalExecutionMs,

        averageRequestMs:
            totalRequests === 0
                ? 0
                : totalRequestMs / totalRequests,

        totalOverheadMs:
            totalExecutionMs - totalRequestMs
    };
}

export function analyzeMetadata({
    sample,
    matching,
    seriesCollection,
    seasonCollection
}) {
    return {
        coverage: analyzeMetadataCoverage(
            seriesCollection.records,
            seasonCollection.records
        ),

        discrepancies: analyzeDiscrepancies(
            sample,
            seriesCollection.records,
            seasonCollection.records
        ),

        storage: analyzeStorage(
            seriesCollection.records,
            seasonCollection.records
        ),

        performance: analyzePerformance(
            matching.statistics,
            seriesCollection.statistics,
            seasonCollection.statistics
        )
    };
}
