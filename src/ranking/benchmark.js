import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

import pool from '../db.js';

import {
    verifyTestDatabase,
} from '../importers/imdb/staging/test-helpers/database.js';

import { RANKING_PRESETS } from './config.js';
import { getRanking } from './queries.js';


const LIMITS = [50, 200];
const WARMUP_RUNS = 2;
const MEASURED_RUNS = 10;


function calculateMedian(values) {
    const sorted = [...values].sort((a, b) => a - b);

    const middle = Math.floor(sorted.length / 2);

    if (sorted.length % 2 === 0) {
        return (
            sorted[middle - 1] + sorted[middle]
        ) / 2;
    }

    return sorted[middle];
}


function calculateStatistics(values) {
    const sum = values.reduce(
        (total, value) => total + value,
        0
    );

    return {
        min: Math.min(...values),
        max: Math.max(...values),
        mean: sum / values.length,
        median: calculateMedian(values),
    };
}


async function benchmarkRanking(client, ranking, limit) {
    for (let i = 0; i < WARMUP_RUNS; i++) {
        await getRanking(
            ranking,
            { limit },
            client
        );
    }

    const durations = [];

    let totalCount = 0;
    let returnedCount = 0;

    for (let i = 0; i < MEASURED_RUNS; i++) {
        const startedAt = performance.now();

        const result = await getRanking(
            ranking,
            { limit },
            client
        );

        const duration = performance.now() - startedAt;

        durations.push(duration);

        totalCount = result.totalCount;
        returnedCount = result.items.length;

        assert.equal(
            returnedCount,
            Math.min(limit, totalCount)
        );

        assert.deepEqual(
            result.items.map(item => item.rank),
            result.items.map((_, index) => index + 1)
        );
    }

    const statistics = calculateStatistics(durations);

    return {
        ranking,
        limit,
        totalCount,
        returnedCount,
        minMs: Number(statistics.min.toFixed(2)),
        maxMs: Number(statistics.max.toFixed(2)),
        meanMs: Number(statistics.mean.toFixed(2)),
        medianMs: Number(statistics.median.toFixed(2)),
    };
}


async function runBenchmark() {
    const client = await pool.connect();

    try {
        await verifyTestDatabase(client);

        const { rows } = await client.query(`
            SELECT
                COUNT(*) AS row_count,
                MIN(algorithm_version) AS algorithm_version,
                pg_size_pretty(
                    pg_total_relation_size('title_rankings')
                ) AS total_size
            FROM title_rankings;
        `);

        console.log('\nRanking materialized view:');
        console.table(rows);

        console.log(`Warmup runs: ${WARMUP_RUNS}`);
        console.log(`Measured runs: ${MEASURED_RUNS}`);
        console.log(`Limits: ${LIMITS.join(', ')}`);

        const results = [];

        for (const limit of LIMITS) {
            for (const ranking of Object.keys(RANKING_PRESETS)) {
                console.log(
                    `Benchmarking ${ranking}, limit ${limit}...`
                );

                const result = await benchmarkRanking(
                    client,
                    ranking,
                    limit
                );

                results.push(result);
            }
        }

        for (const limit of LIMITS) {
            console.log(`\nResults for limit ${limit}:`);

            console.table(
                results.filter(
                    result => result.limit === limit
                )
            );
        }

        console.log('\nBenchmark completed successfully.');

    } finally {
        client.release();
    }
}


console.time('Ranking benchmark');

try {
    await runBenchmark();

} catch (error) {
    console.error('\nRanking benchmark failed:');
    console.error(error);

    process.exitCode = 1;

} finally {
    console.timeEnd('Ranking benchmark');

    await pool.end();
}