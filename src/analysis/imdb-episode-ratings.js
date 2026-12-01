
import pool from '../db.js';
import { readTsv } from '../importers/imdb/read-tsv.js';
import { withLock } from '../importers/imdb/lock.js';

const RATINGS_FILE = 'data/current/title.ratings.tsv.gz';
const EPISODES_FILE = 'data/current/title.episode.tsv.gz';

const SAMPLE_IDS = [
    'tt0903747', // Breaking Bad
    'tt0773262', // Dexter
    'tt1196946', // The Mentalist
    'tt0412142', // House
    'tt0944947', // Game of Thrones
    'tt7366338', // Chernobyl
    'tt0185906', // Band of Brothers
    'tt12392504', // Scam 1992
    'tt0108778', // Friends
    'tt0386676', // The Office (US)
    'tt0306414', // The Wire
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

async function loadRatings() {
    const ratings = new Map();

    for await (const record of readTsv(RATINGS_FILE)) {
        ratings.set(record.tconst, {
            rating: Number(record.averageRating),
            votes: Number(record.numVotes),
        });
    }

    return ratings;
}

function createStats() {
    return {
        episodes: 0,
        ratedEpisodes: 0,
        ratingSum: 0,
        weightedRatingSum: 0,
        totalVotes: 0,
        minRating: Infinity,
        maxRating: -Infinity,
        highlyRatedEpisodes: 0,
    };
}

function updateStats(stats, rating) {
    stats.episodes++;

    if (!rating) {
        return;
    }

    stats.ratedEpisodes++;
    stats.ratingSum += rating.rating;
    stats.weightedRatingSum +=
        rating.rating * rating.votes;

    stats.totalVotes += rating.votes;

    stats.minRating = Math.min(
        stats.minRating,
        rating.rating
    );

    stats.maxRating = Math.max(
        stats.maxRating,
        rating.rating
    );

    if (rating.rating >= 9) {
        stats.highlyRatedEpisodes++;
    }
}

function percentage(part, total) {
    return total > 0
        ? Number(((part / total) * 100).toFixed(2))
        : null;
}

function average(sum, count) {
    return count > 0
        ? Number((sum / count).toFixed(3))
        : null;
}

function summarizeStats(stats) {
    return {
        episodes: stats.episodes,
        ratedEpisodes: stats.ratedEpisodes,
        coverage: percentage(
            stats.ratedEpisodes,
            stats.episodes
        ),
        meanRating: average(
            stats.ratingSum,
            stats.ratedEpisodes
        ),
        weightedRating: average(
            stats.weightedRatingSum,
            stats.totalVotes
        ),
        minRating: stats.ratedEpisodes > 0
            ? stats.minRating
            : null,
        maxRating: stats.ratedEpisodes > 0
            ? stats.maxRating
            : null,
        totalVotes: stats.totalVotes,
        episodesRated9Plus: stats.highlyRatedEpisodes,
        rated9PlusPercent: percentage(
            stats.highlyRatedEpisodes,
            stats.ratedEpisodes
        ),
    };
}

function printMemoryUsage() {
    const memory = process.memoryUsage();

    console.table({
        rssMB: Math.round(memory.rss / 1024 ** 2),
        heapUsedMB: Math.round(
            memory.heapUsed / 1024 ** 2
        ),
        heapTotalMB: Math.round(
            memory.heapTotal / 1024 ** 2
        ),
    });
}

async function printSampleTitles(sampleStats) {
    const result = await pool.query(`
        SELECT
            t.imdb_id,
            t.primary_title,
            t.start_year,
            r.average_rating,
            r.num_votes
        FROM titles t
        LEFT JOIN ratings r
            ON r.title_id = t.id
            AND r.source = 'imdb'
        WHERE t.imdb_id = ANY($1::text[])
        ORDER BY r.average_rating DESC NULLS LAST
    `, [SAMPLE_IDS]);

    const samples = result.rows.map((row) => {
        const stats = sampleStats.get(row.imdb_id);

        return {
            title: row.primary_title,
            year: row.start_year,
            seriesRating: row.average_rating,
            seriesVotes: row.num_votes,
            ...summarizeStats(stats),
        };
    });

    console.log('\nSample title statistics:');
    console.table(samples);
}

async function analyzeEpisodeRatings() {
    console.log('Loading active IMDb title IDs...');

    const titleIds = await loadActiveTitleIds();

    console.log(`Active titles: ${titleIds.size}`);

    console.log('\nLoading IMDb ratings...');

    const ratings = await loadRatings();

    console.log(`Loaded ratings: ${ratings.size}`);

    console.log('\nMemory usage after loading ratings:');
    printMemoryUsage();

    const globalStats = createStats();

    const titlesWithEpisodes = new Set();
    const titlesWithRatedEpisodes = new Set();

    const sampleStats = new Map(
        SAMPLE_IDS.map((imdbId) => [
            imdbId,
            createStats(),
        ])
    );

    let processed = 0;
    let unmatched = 0;

    console.log('\nAnalyzing episode ratings...');

    for await (const record of readTsv(EPISODES_FILE)) {
        processed++;

        if (!titleIds.has(record.parentTconst)) {
            unmatched++;
            continue;
        }

        const rating = ratings.get(record.tconst);

        titlesWithEpisodes.add(record.parentTconst);

        if (rating) {
            titlesWithRatedEpisodes.add(
                record.parentTconst
            );
        }

        updateStats(globalStats, rating);

        const sample = sampleStats.get(
            record.parentTconst
        );

        if (sample) {
            updateStats(sample, rating);
        }
    }

    console.log('\nGeneral statistics:');

    console.table({
        loadedRatings: ratings.size,
        processedEpisodes: processed,
        matchedEpisodes: globalStats.episodes,
        unmatchedEpisodes: unmatched,
        ratedEpisodes: globalStats.ratedEpisodes,
        unratedEpisodes:
            globalStats.episodes -
            globalStats.ratedEpisodes,
        titlesWithEpisodes: titlesWithEpisodes.size,
        titlesWithRatedEpisodes:
            titlesWithRatedEpisodes.size,
        titlesWithoutRatedEpisodes:
            titlesWithEpisodes.size -
            titlesWithRatedEpisodes.size,
        episodeRatingCoverage: percentage(
            globalStats.ratedEpisodes,
            globalStats.episodes
        ),
        titleRatingCoverage: percentage(
            titlesWithRatedEpisodes.size,
            titlesWithEpisodes.size
        ),
    });

    console.log('\nGlobal episode rating statistics:');

    console.table(summarizeStats(globalStats));

    await printSampleTitles(sampleStats);

    console.log('\nFinal memory usage:');
    printMemoryUsage();
}

try {
    console.time('IMDb episode rating analysis');

    await withLock(
        'analyze-episode-ratings',
        analyzeEpisodeRatings
    );
} catch (error) {
    console.error(
        'IMDb episode rating analysis failed:',
        error
    );

    process.exitCode = 1;
} finally {
    console.timeEnd('IMDb episode rating analysis');
    await pool.end();
}
