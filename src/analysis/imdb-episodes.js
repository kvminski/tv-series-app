
import pool from '../db.js';
import { readTsv } from '../importers/imdb/read-tsv.js';
import { withLock } from '../importers/imdb/lock.js';

const FILE_PATH = 'data/current/title.episode.tsv.gz';

const SAMPLE_TITLES = [
    'Breaking Bad',
    'Dexter',
    'The Mentalist',
    'House',
    'Game of Thrones',
    'Chernobyl',
    'Band of Brothers',
    'Scam 1992: The Harshad Mehta Story',
    'Friends',
    'The Office',
    'The Wire',
    'As the World Turns',
];

async function loadActiveTitleIds() {
    const result = await pool.query(`
        SELECT imdb_id
        FROM titles
        WHERE is_active = TRUE
    `);

    return new Set(
        result.rows.map((row) => row.imdb_id)
    );
}

function createTitleStats() {
    return {
        episodes: 0,
        seasons: new Set(),
        unnumberedEpisodes: 0,
    };
}

function updateTitleStats(titleStats, record) {
    const imdbId = record.parentTconst;

    if (!titleStats.has(imdbId)) {
        titleStats.set(imdbId, createTitleStats());
    }

    const stats = titleStats.get(imdbId);

    stats.episodes++;

    if (record.seasonNumber === '\\N') {
        stats.unnumberedEpisodes++;
    } else {
        const seasonNumber = Number(record.seasonNumber);

        if (seasonNumber > 0) {
            stats.seasons.add(seasonNumber);
        }
    }
}

function percentile(sortedValues, fraction) {
    if (sortedValues.length === 0) {
        return null;
    }

    const index = Math.max(
        0,
        Math.ceil(sortedValues.length * fraction) - 1
    );

    return sortedValues[index];
}

function summarizeDistribution(values) {
    if (values.length === 0) {
        return null;
    }

    const sorted = [...values].sort((a, b) => a - b);

    const sum = sorted.reduce(
        (total, value) => total + value,
        0
    );

    return {
        count: sorted.length,
        min: sorted[0],
        mean: Number((sum / sorted.length).toFixed(2)),
        p25: percentile(sorted, 0.25),
        median: percentile(sorted, 0.50),
        p75: percentile(sorted, 0.75),
        p90: percentile(sorted, 0.90),
        p95: percentile(sorted, 0.95),
        p99: percentile(sorted, 0.99),
        max: sorted[sorted.length - 1],
    };
}

function printDistributions(titleStats) {
    const episodeCounts = [];
    const seasonCounts = [];

    const seasonGroups = {
        unknown: 0,
        oneSeason: 0,
        twoToFourSeasons: 0,
        fiveToNineSeasons: 0,
        tenOrMoreSeasons: 0,
    };

    const episodeGroups = {
        oneToTen: 0,
        elevenToFifty: 0,
        fiftyOneToOneHundred: 0,
        oneHundredOneToFiveHundred: 0,
        fiveHundredOneToOneThousand: 0,
        overOneThousand: 0,
    };

    for (const stats of titleStats.values()) {
        const episodes = stats.episodes;
        const seasons = stats.seasons.size;

        episodeCounts.push(episodes);

        if (seasons > 0) {
            seasonCounts.push(seasons);
        }

        if (seasons === 0) {
            seasonGroups.unknown++;
        } else if (seasons === 1) {
            seasonGroups.oneSeason++;
        } else if (seasons <= 4) {
            seasonGroups.twoToFourSeasons++;
        } else if (seasons <= 9) {
            seasonGroups.fiveToNineSeasons++;
        } else {
            seasonGroups.tenOrMoreSeasons++;
        }

        if (episodes <= 10) {
            episodeGroups.oneToTen++;
        } else if (episodes <= 50) {
            episodeGroups.elevenToFifty++;
        } else if (episodes <= 100) {
            episodeGroups.fiftyOneToOneHundred++;
        } else if (episodes <= 500) {
            episodeGroups.oneHundredOneToFiveHundred++;
        } else if (episodes <= 1000) {
            episodeGroups.fiveHundredOneToOneThousand++;
        } else {
            episodeGroups.overOneThousand++;
        }
    }

    console.log('\nEpisode count distribution:');
    console.table(summarizeDistribution(episodeCounts));

    console.log('\nKnown season count distribution:');
    console.table(summarizeDistribution(seasonCounts));

    console.log('\nTitles grouped by known season count:');
    console.table(seasonGroups);

    console.log('\nTitles grouped by episode count:');
    console.table(episodeGroups);
}

async function printSampleTitles(titleStats) {
    const result = await pool.query(`
        SELECT
            t.imdb_id,
            t.primary_title,
            t.start_year,
            t.title_type,
            r.average_rating,
            r.num_votes
        FROM titles t
        LEFT JOIN ratings r
            ON r.title_id = t.id
            AND r.source = 'imdb'
        WHERE t.is_active = TRUE
            AND t.primary_title = ANY($1::text[])
        ORDER BY
            t.primary_title,
            r.num_votes DESC NULLS LAST
    `, [SAMPLE_TITLES]);

    const samples = result.rows.map((row) => {
        const stats = titleStats.get(row.imdb_id);

        return {
            title: row.primary_title,
            year: row.start_year,
            type: row.title_type,
            rating: row.average_rating,
            votes: row.num_votes,
            seasons: stats?.seasons.size || null,
            episodes: stats?.episodes ?? null,
            unnumbered: stats?.unnumberedEpisodes ?? null,
        };
    });

    console.log('\nSample titles:');
    console.table(samples);
}

async function analyzeEpisodes() {
    console.log('Loading active IMDb title IDs...');

    const titleIds = await loadActiveTitleIds();
    const titleStats = new Map();

    console.log(`Active titles: ${titleIds.size}`);
    console.log('Analyzing IMDb episodes...');

    let processed = 0;
    let matched = 0;
    let unmatched = 0;
    let missingSeason = 0;
    let missingEpisode = 0;
    let missingBoth = 0;
    let zeroEpisode = 0;

    for await (const record of readTsv(FILE_PATH)) {
        processed++;

        if (!titleIds.has(record.parentTconst)) {
            unmatched++;
            continue;
        }

        matched++;

        updateTitleStats(titleStats, record);

        if (record.seasonNumber === '\\N') {
            missingSeason++;
        }

        if (record.episodeNumber === '\\N') {
            missingEpisode++;
        }

        if (
            record.seasonNumber === '\\N' &&
            record.episodeNumber === '\\N'
        ) {
            missingBoth++;
        }

        if (record.episodeNumber === '0') {
            zeroEpisode++;
        }
    }

    console.log('\nGeneral statistics:');

    console.table({
        activeTitles: titleIds.size,
        processedEpisodes: processed,
        matchedEpisodes: matched,
        unmatchedEpisodes: unmatched,
        titlesWithEpisodes: titleStats.size,
        titlesWithoutEpisodes:
            titleIds.size - titleStats.size,
        missingSeasonNumber: missingSeason,
        missingEpisodeNumber: missingEpisode,
        missingBothNumbers: missingBoth,
        zeroEpisodeNumber: zeroEpisode,
    });

    const episodeCoverage = processed > 0
        ? (matched / processed) * 100
        : 0;

    const titleCoverage = titleIds.size > 0
        ? (titleStats.size / titleIds.size) * 100
        : 0;

    console.log(
        `Episode coverage: ${episodeCoverage.toFixed(5)}%`
    );

    console.log(
        `Title coverage: ${titleCoverage.toFixed(2)}%`
    );

    printDistributions(titleStats);

    await printSampleTitles(titleStats);
}

try {
    console.time('IMDb episode analysis');

    await withLock('analyze-episodes', analyzeEpisodes);
} catch (error) {
    console.error('IMDb episode analysis failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb episode analysis');
    await pool.end();
}
