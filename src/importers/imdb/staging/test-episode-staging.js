
import assert from 'node:assert/strict';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import pool from '../../../db.js';

import { withLock } from '../lock.js';

import {
    createStagingTables,
    prepareEpisodeStagingTables,
} from './create-tables.js';

import { importBasics } from './import-basics.js';

import {
    importEpisodeLinks,
} from './import-episode-links.js';

import {
    importEpisodeBasics,
} from './import-episode-basics.js';

import {
    importEpisodeRatings,
} from './import-episode-ratings.js';

import {
    verifyTestDatabase,
} from './test-helpers/database.js';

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
    'tt0386676', // The Office
    'tt0306414', // The Wire
];

function printMemoryUsage() {
    const memory = process.memoryUsage();

    console.table({
        rssMiB: Math.round(memory.rss / 1024 ** 2),
        heapUsedMiB: Math.round(memory.heapUsed / 1024 ** 2),
        heapTotalMiB: Math.round(memory.heapTotal / 1024 ** 2),
    });
}

async function runStep(name, callback) {
    console.log(`\n--- ${name} ---`);

    console.time(name);

    try {
        return await callback();
    } finally {
        console.timeEnd(name);
        printMemoryUsage();
    }
}

async function printStagingCounts(client) {
    const result = await client.query(`
        SELECT
            (
                SELECT COUNT(*)
                FROM staging_titles
            ) AS titles,
            (
                SELECT COUNT(*)
                FROM staging_episode_links
            ) AS episode_links,
            (
                SELECT COUNT(*)
                FROM staging_episode_basics
            ) AS episode_basics,
            (
                SELECT COUNT(*)
                FROM staging_episode_ratings
            ) AS rating_candidates
    `);

    console.log('\nStaging counts:');

    console.table(result.rows);

    const counts = result.rows[0];

    assert.ok(Number(counts.titles) > 0);
    assert.ok(Number(counts.episode_links) > 0);
    assert.ok(Number(counts.episode_basics) > 0);
    assert.ok(Number(counts.rating_candidates) > 0);
}

async function printEpisodeCoverage(client) {
    const result = await client.query(`
        SELECT
            COUNT(*) AS episodes,

            COUNT(DISTINCT l.parent_imdb_id)
                AS titles_with_episodes,

            COUNT(b.imdb_id)
                AS episodes_with_basics,

            COUNT(*) FILTER (
                WHERE b.imdb_id IS NULL
            ) AS episodes_without_basics,

            COUNT(r.imdb_id)
                AS rated_episodes,

            COUNT(*) FILTER (
                WHERE r.imdb_id IS NULL
            ) AS unrated_episodes,

            COUNT(*) FILTER (
                WHERE l.season_number IS NULL
            ) AS missing_season,

            COUNT(*) FILTER (
                WHERE l.episode_number IS NULL
            ) AS missing_episode,

            COUNT(b.runtime_minutes)
                AS episodes_with_runtime,

            ROUND(
                100.0 * COUNT(b.imdb_id)
                / NULLIF(COUNT(*), 0),
                4
            ) AS basics_coverage_percent,

            ROUND(
                100.0 * COUNT(r.imdb_id)
                / NULLIF(COUNT(*), 0),
                4
            ) AS ratings_coverage_percent

        FROM staging_episode_links l

        LEFT JOIN staging_episode_basics b
            ON b.imdb_id = l.imdb_id

        LEFT JOIN staging_episode_ratings r
            ON r.imdb_id = l.imdb_id
    `);

    console.log('\nEpisode coverage:');

    console.table(result.rows);

    const coverage = result.rows[0];

    assert.ok(
        Number(coverage.episodes_with_basics) > 0
    );

    assert.ok(
        Number(coverage.rated_episodes) > 0
    );

    assert.equal(
        Number(coverage.episodes_with_basics) +
        Number(coverage.episodes_without_basics),
        Number(coverage.episodes)
    );

    assert.equal(
        Number(coverage.rated_episodes) +
        Number(coverage.unrated_episodes),
        Number(coverage.episodes)
    );
}

async function printSampleTitles(client) {
    const result = await client.query(`
        SELECT
            t.imdb_id,
            t.primary_title,

            COUNT(DISTINCT l.season_number) FILTER (
                WHERE l.season_number > 0
            ) AS seasons,

            COUNT(l.imdb_id)
                AS episodes,

            COUNT(b.imdb_id)
                AS episodes_with_basics,

            COUNT(r.imdb_id)
                AS rated_episodes,

            ROUND(
                AVG(r.average_rating),
                3
            ) AS mean_episode_rating,

            ROUND(
                SUM(r.average_rating * r.num_votes)
                / NULLIF(SUM(r.num_votes), 0),
                3
            ) AS weighted_episode_rating,

            MIN(r.average_rating)
                AS min_episode_rating,

            MAX(r.average_rating)
                AS max_episode_rating

        FROM staging_titles t

        LEFT JOIN staging_episode_links l
            ON l.parent_imdb_id = t.imdb_id

        LEFT JOIN staging_episode_basics b
            ON b.imdb_id = l.imdb_id

        LEFT JOIN staging_episode_ratings r
            ON r.imdb_id = l.imdb_id

        WHERE t.imdb_id = ANY($1::text[])

        GROUP BY
            t.imdb_id,
            t.primary_title

        ORDER BY
            t.primary_title
    `, [SAMPLE_IDS]);

    console.log('\nSample titles:');

    console.table(result.rows);

    assert.equal(
        result.rows.length,
        SAMPLE_IDS.length
    );

    for (const row of result.rows) {
        assert.ok(
            Number(row.episodes) > 0,
            `No episodes for ${row.primary_title}`
        );

        assert.ok(
            Number(row.rated_episodes) > 0,
            `No rated episodes for ${row.primary_title}`
        );
    }
}

async function printTableSizes(client) {
    const result = await client.query(`
        SELECT
            c.relname AS table_name,

            pg_size_pretty(
                pg_table_size(c.oid)
            ) AS table_size,

            pg_size_pretty(
                pg_indexes_size(c.oid)
            ) AS indexes_size,

            pg_size_pretty(
                pg_total_relation_size(c.oid)
            ) AS total_size

        FROM pg_class c

        WHERE c.relnamespace = pg_my_temp_schema()
            AND c.relkind = 'r'
            AND c.relname LIKE 'staging_%'

        ORDER BY
            pg_total_relation_size(c.oid) DESC
    `);

    console.log('\nStaging table sizes:');

    console.table(result.rows);

    const total = await client.query(`
        SELECT
            pg_size_pretty(
                SUM(
                    pg_total_relation_size(c.oid)
                )::bigint
            ) AS total_staging_size

        FROM pg_class c

        WHERE c.relnamespace = pg_my_temp_schema()
            AND c.relkind = 'r'
            AND c.relname LIKE 'staging_%'
    `);

    console.table(total.rows);
}

async function testEpisodeStaging() {
    const client = await pool.connect();

    try {
        await verifyTestDatabase(client);

        const snapshotPath = await realpath(
            'data/current'
        );

        console.log(`Snapshot: ${snapshotPath}`);

        await runStep(
            'Create staging tables',
            () => createStagingTables(client)
        );

        await runStep(
            'Import title basics',
            () => importBasics(
                client,
                join(snapshotPath, 'title.basics.tsv.gz')
            )
        );

        await runStep(
            'Import episode links',
            () => importEpisodeLinks(
                client,
                join(snapshotPath, 'title.episode.tsv.gz')
            )
        );

        await runStep(
            'Import episode basics',
            () => importEpisodeBasics(
                client,
                join(snapshotPath, 'title.basics.tsv.gz')
            )
        );

        await runStep(
            'Import episode ratings',
            () => importEpisodeRatings(
                client,
                join(snapshotPath, 'title.ratings.tsv.gz')
            )
        );

        await runStep(
            'Prepare episode staging tables',
            () => prepareEpisodeStagingTables(client)
        );

        await runStep(
            'Check staging counts',
            () => printStagingCounts(client)
        );

        await runStep(
            'Analyze episode coverage',
            () => printEpisodeCoverage(client)
        );

        await runStep(
            'Check sample titles',
            () => printSampleTitles(client)
        );

        await runStep(
            'Measure staging table sizes',
            () => printTableSizes(client)
        );

        console.log('\nPASS: Episode staging test completed.');
    } finally {
        client.release(true);

        console.log('Database connection destroyed.');
    }
}

try {
    console.time('Episode staging test');

    await withLock(
        'test-episode-staging',
        testEpisodeStaging
    );
} catch (error) {
    console.error('Episode staging test failed:', error);
    process.exitCode = 1;
} finally {
    console.timeEnd('Episode staging test');

    await pool.end();
}
