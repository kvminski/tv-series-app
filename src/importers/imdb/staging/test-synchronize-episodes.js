
import assert from 'node:assert/strict';

import pool from '../../../db.js';

import {
    createTestTables,
} from './test-helpers/database.js';

import {
    createStagingTables,
    prepareEpisodeStagingTables,
} from './create-tables.js';

import {
    synchronizeStaging,
} from './synchronize.js';

const FIXED_TIMESTAMP = '2020-01-01T00:00:00.000Z';

async function seedInitialData(client) {
    await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title
        )
        VALUES
            ('tt_series_a', 'tvSeries', 'Series A'),
            ('tt_series_b', 'tvSeries', 'Series B')
    `);

    await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            primary_title,
            original_title,
            start_year,
            runtime_minutes,
            is_active
        )
        SELECT
            t.id,
            v.imdb_id,
            1,
            v.episode_number,
            v.episode_title,
            v.episode_title,
            2020,
            45,
            v.is_active
        FROM (
            VALUES
                ('tt_episode_a', 1, 'Episode A', TRUE),
                ('tt_episode_b', 2, 'Episode B', TRUE),
                ('tt_episode_c', 3, 'Episode C', TRUE),
                ('tt_episode_e', 5, 'Episode E', FALSE),
                ('tt_episode_f', 6, 'Episode F', TRUE),
                ('tt_episode_g', 7, 'Episode G', TRUE)
        ) AS v (
            imdb_id,
            episode_number,
            episode_title,
            is_active
        )
        JOIN titles t
            ON t.imdb_id = 'tt_series_a'
    `);

    await client.query(`
        INSERT INTO episode_ratings (
            episode_id,
            source,
            average_rating,
            num_votes,
            updated_at
        )
        SELECT
            id,
            'imdb',
            8.0,
            1000,
            $1::timestamptz
        FROM episodes
        WHERE is_active = TRUE
    `, [FIXED_TIMESTAMP]);

    await client.query(`
        INSERT INTO episode_ratings (
            episode_id,
            source,
            average_rating,
            num_votes,
            updated_at
        )
        SELECT
            id,
            'other_source',
            7.5,
            500,
            $1::timestamptz
        FROM episodes
    `, [FIXED_TIMESTAMP]);

    console.log('Initial episode data inserted.');
}

async function seedStagingData(client) {
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        VALUES
            ('tt_series_a', 'tvSeries', 'Series A', FALSE),
            ('tt_series_b', 'tvSeries', 'Series B', FALSE),
            ('tt_series_c', 'tvSeries', 'Series C', FALSE)
    `);

    await client.query(`
        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        VALUES
            ('tt_episode_a', 'tt_series_a', 1, 1),
            ('tt_episode_b', 'tt_series_a', 2, 10),
            ('tt_episode_d', 'tt_series_c', 1, 1),
            ('tt_episode_e', 'tt_series_a', 1, 5),
            ('tt_episode_f', 'tt_series_b', 1, 6),
            ('tt_episode_g', 'tt_series_a', NULL, NULL)
    `);

    await client.query(`
        INSERT INTO staging_episode_basics (
            imdb_id,
            primary_title,
            original_title,
            start_year,
            runtime_minutes
        )
        VALUES
            ('tt_episode_a', 'Episode A', 'Episode A', 2020, 45),
            ('tt_episode_b', 'Episode B Updated', 'Episode B Original', 2021, 55),
            ('tt_episode_d', 'Episode D', 'Episode D', 2022, 50),
            ('tt_episode_e', 'Episode E', 'Episode E', 2020, 45),
            ('tt_episode_f', 'Episode F', 'Episode F', 2020, 45)
    `);

    await client.query(`
        INSERT INTO staging_episode_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        VALUES
            ('tt_episode_a', 8.0, 1000),
            ('tt_episode_b', 9.0, 2000),
            ('tt_episode_c', 8.0, 1000),
            ('tt_episode_d', 8.5, 1500),
            ('tt_episode_e', 8.2, 1200),
            ('tt_episode_f', 8.0, 1000),
            ('tt_series_a', 9.5, 100000),
            ('tt_unrelated_title', 7.0, 5000)
    `);

    console.log('Staging episode data inserted.');
}

async function readEpisodes(client) {
    const result = await client.query(`
        SELECT
            e.*,
            t.imdb_id AS parent_imdb_id
        FROM episodes e
        JOIN titles t
            ON t.id = e.title_id
        ORDER BY e.imdb_id
    `);

    return result.rows;
}

async function readEpisodeRatings(client) {
    const result = await client.query(`
        SELECT
            e.imdb_id,
            r.episode_id,
            r.source,
            r.average_rating,
            r.num_votes,
            r.updated_at
        FROM episode_ratings r
        JOIN episodes e
            ON e.id = r.episode_id
        ORDER BY e.imdb_id, r.source
    `);

    return result.rows;
}

function mapEpisodes(rows) {
    return new Map(
        rows.map(row => [row.imdb_id, row])
    );
}

function mapRatings(rows, source) {
    return new Map(
        rows
            .filter(row => row.source === source)
            .map(row => [row.imdb_id, row])
    );
}

function verifyEpisodes(beforeRows, afterRows) {
    const before = mapEpisodes(beforeRows);
    const after = mapEpisodes(afterRows);

    const a = after.get('tt_episode_a');
    const b = after.get('tt_episode_b');
    const c = after.get('tt_episode_c');
    const d = after.get('tt_episode_d');
    const e = after.get('tt_episode_e');
    const f = after.get('tt_episode_f');
    const g = after.get('tt_episode_g');

    assert.equal(after.size, 7);

    assert.deepEqual(
        a,
        before.get('tt_episode_a')
    );

    console.log('PASS: Unchanged episode preserved.');

    assert.equal(b.primary_title, 'Episode B Updated');
    assert.equal(b.original_title, 'Episode B Original');
    assert.equal(b.season_number, 2);
    assert.equal(b.episode_number, 10);
    assert.equal(b.start_year, 2021);
    assert.equal(b.runtime_minutes, 55);
    assert.equal(b.is_active, true);

    console.log('PASS: Existing episode updated.');

    assert.deepEqual(c, {
        ...before.get('tt_episode_c'),
        is_active: false,
    });

    console.log('PASS: Missing episode deactivated.');

    assert.equal(d.primary_title, 'Episode D');
    assert.equal(d.parent_imdb_id, 'tt_series_c');
    assert.equal(d.season_number, 1);
    assert.equal(d.episode_number, 1);
    assert.equal(d.runtime_minutes, 50);
    assert.equal(d.is_active, true);

    console.log('PASS: New episode inserted into new series.');

    assert.deepEqual(e, {
        ...before.get('tt_episode_e'),
        is_active: true,
    });

    console.log('PASS: Inactive episode reactivated.');

    assert.equal(f.parent_imdb_id, 'tt_series_b');

    assert.notEqual(
        f.title_id,
        before.get('tt_episode_f').title_id
    );

    assert.equal(f.is_active, true);

    console.log('PASS: Episode moved to another series.');

    assert.equal(g.season_number, null);
    assert.equal(g.episode_number, null);
    assert.equal(g.primary_title, null);
    assert.equal(g.original_title, null);
    assert.equal(g.start_year, null);
    assert.equal(g.runtime_minutes, null);
    assert.equal(g.is_active, true);

    console.log('PASS: Missing metadata synchronized as NULL.');

    for (const [imdbId, episode] of before) {
        assert.equal(
            after.get(imdbId).id,
            episode.id
        );
    }

    console.log('PASS: Existing internal episode IDs preserved.');

    const activeCount = afterRows.filter(
        row => row.is_active
    ).length;

    assert.equal(activeCount, 6);

    console.log('PASS: Active episode count is correct.');
}

function verifyRatings(beforeRows, afterRows) {
    const before = mapRatings(beforeRows, 'imdb');
    const after = mapRatings(afterRows, 'imdb');

    assert.deepEqual(
        after.get('tt_episode_a'),
        before.get('tt_episode_a')
    );

    console.log('PASS: Unchanged rating and timestamp preserved.');

    const updated = after.get('tt_episode_b');

    assert.equal(Number(updated.average_rating), 9.0);
    assert.equal(updated.num_votes, 2000);

    assert.ok(
        updated.updated_at.getTime() >
        before.get('tt_episode_b').updated_at.getTime()
    );

    console.log('PASS: Rating and timestamp updated.');

    assert.equal(
        after.has('tt_episode_c'),
        false
    );

    console.log('PASS: Rating of inactive episode deleted.');

    const inserted = after.get('tt_episode_d');

    assert.equal(Number(inserted.average_rating), 8.5);
    assert.equal(inserted.num_votes, 1500);

    console.log('PASS: New episode rating inserted.');

    const reactivated = after.get('tt_episode_e');

    assert.equal(Number(reactivated.average_rating), 8.2);
    assert.equal(reactivated.num_votes, 1200);

    console.log('PASS: Reactivated episode rating restored.');

    assert.deepEqual(
        after.get('tt_episode_f'),
        before.get('tt_episode_f')
    );

    console.log('PASS: Moved episode rating preserved.');

    assert.equal(
        after.has('tt_episode_g'),
        false
    );

    console.log('PASS: Missing IMDb rating deleted.');

    assert.equal(after.size, 5);
    assert.equal(after.has('tt_series_a'), false);
    assert.equal(after.has('tt_unrelated_title'), false);

    console.log('PASS: Unrelated rating candidates ignored.');

    assert.deepEqual(
        afterRows.filter(row => row.source === 'other_source'),
        beforeRows.filter(row => row.source === 'other_source')
    );

    console.log('PASS: Other source ratings preserved.');
}

async function readDatabaseState(client) {
    const tables = [
        'titles',
        'genres',
        'title_genres',
        'ratings',
        'title_aliases',
        'episodes',
        'episode_ratings',
    ];

    const state = {};

    for (const table of tables) {
        const result = await client.query(`
            SELECT *
            FROM ${table}
            ORDER BY to_jsonb(${table})
        `);

        state[table] = result.rows;
    }

    return state;
}

async function testSynchronization() {
    const client = await pool.connect();

    try {
        await createTestTables(client);
        await createStagingTables(client);

        await seedInitialData(client);
        await seedStagingData(client);

        await prepareEpisodeStagingTables(client);

        const episodesBefore = await readEpisodes(client);
        const ratingsBefore = await readEpisodeRatings(client);

        await synchronizeStaging(client, {
            includeEpisodes: true,
        });

        const episodesAfter = await readEpisodes(client);
        const ratingsAfter = await readEpisodeRatings(client);

        verifyEpisodes(episodesBefore, episodesAfter);
        verifyRatings(ratingsBefore, ratingsAfter);

        console.table(
            episodesAfter.map(row => ({
                id: row.id,
                imdb_id: row.imdb_id,
                parent: row.parent_imdb_id,
                season: row.season_number,
                episode: row.episode_number,
                title: row.primary_title,
                active: row.is_active,
            }))
        );

        console.table(ratingsAfter);

        const stateBeforeRepeat = await readDatabaseState(client);

        console.log('Repeating synchronization...');

        await synchronizeStaging(client, {
            includeEpisodes: true,
        });

        const stateAfterRepeat = await readDatabaseState(client);

        assert.deepEqual(
            stateAfterRepeat,
            stateBeforeRepeat
        );

        console.log('PASS: Repeated synchronization is idempotent.');

        console.log(
            'Episode synchronization test completed successfully.'
        );
    } finally {
        client.release(true);
    }
}

console.time('Episode synchronization test');

try {
    await testSynchronization();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
} finally {
    console.timeEnd('Episode synchronization test');
    await pool.end();
}
