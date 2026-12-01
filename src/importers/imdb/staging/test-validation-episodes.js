
import test, { after } from 'node:test';
import assert from 'node:assert/strict';

import pool from '../../../db.js';

import {
    createTestTables,
} from './test-helpers/database.js';

import {
    createStagingTables,
} from './create-tables.js';

import {
    validateEpisodeStaging,
    validateMissingEpisodes,
    validateSampleEpisodes,
} from './validate-episodes.js';

const SAMPLE_IDS = [
    'tt0903747',
    'tt0773262',
    'tt1196946',
    'tt0412142',
    'tt0944947',
    'tt7366338',
    'tt0185906',
    'tt12392504',
    'tt0108778',
    'tt0386676',
    'tt0306414',
];

after(async () => {
    await pool.end();
});

async function withTestTables(callback) {
    const client = await pool.connect();

    try {
        await createTestTables(client);
        await createStagingTables(client);

        await callback(client);
    } finally {
        client.release(true);
    }
}

async function seedMissingEpisodes(
    client,
    {
        missing = 0,
        inactiveEpisodes = 0,
        inactiveParent = false,
        newEpisodes = 0,
    } = {}
) {
    const result = await client.query(`
        INSERT INTO titles (
            imdb_id,
            title_type,
            primary_title,
            is_active
        )
        VALUES (
            'tt_test_parent',
            'tvSeries',
            'Test Series',
            $1
        )
        RETURNING id
    `, [!inactiveParent]);

    const titleId = result.rows[0].id;

    await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            is_active
        )
        SELECT
            $1::bigint,
            'tt_test_episode_' || n,
            1,
            n,
            TRUE
        FROM generate_series(1, 100) AS n
    `, [titleId]);

    await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            season_number,
            episode_number,
            is_active
        )
        SELECT
            $1::bigint,
            'tt_test_inactive_' || n,
            1,
            100 + n,
            FALSE
        FROM generate_series(1, $2::integer) AS n
    `, [titleId, inactiveEpisodes]);

    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        VALUES (
            'tt_test_parent',
            'tvSeries',
            'Test Series',
            FALSE
        )
    `);

    await client.query(`
        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        SELECT
            'tt_test_episode_' || n,
            'tt_test_parent',
            1,
            n
        FROM generate_series(
            1,
            100 - $1::integer
        ) AS n
    `, [missing]);

    await client.query(`
        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        SELECT
            'tt_test_new_' || n,
            'tt_test_parent',
            2,
            n
        FROM generate_series(1, $1::integer) AS n
    `, [newEpisodes]);
}

async function seedSampleEpisodes(client) {
    await client.query(`
        INSERT INTO staging_titles (
            imdb_id,
            title_type,
            primary_title,
            is_adult
        )
        SELECT
            imdb_id,
            'tvSeries',
            'Sample Title ' || imdb_id,
            FALSE
        FROM unnest($1::text[]) AS imdb_id
    `, [SAMPLE_IDS]);

    await client.query(`
        INSERT INTO staging_episode_links (
            imdb_id,
            parent_imdb_id,
            season_number,
            episode_number
        )
        SELECT
            'episode_' || imdb_id,
            imdb_id,
            1,
            1
        FROM staging_titles
    `);

    await client.query(`
        INSERT INTO staging_episode_basics (
            imdb_id,
            primary_title,
            original_title,
            start_year,
            runtime_minutes
        )
        SELECT
            imdb_id,
            'Sample Episode',
            'Sample Episode',
            2020,
            45
        FROM staging_episode_links
    `);

    await client.query(`
        INSERT INTO staging_episode_ratings (
            imdb_id,
            average_rating,
            num_votes
        )
        SELECT
            imdb_id,
            9.0,
            10000
        FROM staging_episode_links
    `);
}

// Full validator: empty staging

test('Episode validation: empty staging is rejected', async () => {
    await withTestTables(async client => {
        await assert.rejects(
            () => validateEpisodeStaging(client),
            /Insufficient episodeLinks/
        );
    });
});

// Missing episodes

test('Missing episodes: all episodes present is accepted', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client);

        await validateMissingEpisodes(client, 100);
    });
});

test('Missing episodes: 4% missing is accepted', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client, {
            missing: 4,
        });

        await validateMissingEpisodes(client, 100);
    });
});

test('Missing episodes: exactly 5% missing is accepted', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client, {
            missing: 5,
        });

        await validateMissingEpisodes(client, 100);
    });
});

test('Missing episodes: 6% missing is rejected', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client, {
            missing: 6,
        });

        await assert.rejects(
            () => validateMissingEpisodes(client, 100),
            /Too many missing active episodes: 6/
        );
    });
});

test('Missing episodes: new episodes cannot hide data loss', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client, {
            missing: 10,
            newEpisodes: 10,
        });

        const result = await client.query(`
            SELECT COUNT(*) AS count
            FROM staging_episode_links
        `);

        assert.equal(
            Number(result.rows[0].count),
            100
        );

        await assert.rejects(
            () => validateMissingEpisodes(client, 100),
            /Too many missing active episodes: 10/
        );
    });
});

test('Missing episodes: inactive episodes are ignored', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client, {
            inactiveEpisodes: 20,
        });

        await validateMissingEpisodes(client, 100);
    });
});

test('Missing episodes: episodes of inactive titles are ignored', async () => {
    await withTestTables(async client => {
        await seedMissingEpisodes(client);

        await client.query(`
            WITH inactive_title AS (
                INSERT INTO titles (
                    imdb_id,
                    title_type,
                    primary_title,
                    is_active
                )
                VALUES (
                    'tt_inactive_parent',
                    'tvSeries',
                    'Inactive Series',
                    FALSE
                )
                RETURNING id
            )
            INSERT INTO episodes (
                title_id,
                imdb_id,
                is_active
            )
            SELECT
                id,
                'tt_inactive_parent_episode_' || n,
                TRUE
            FROM inactive_title
            CROSS JOIN generate_series(1, 20) AS n
        `);

        await validateMissingEpisodes(client, 100);
    });
});

test('Missing episodes: initial import is accepted', async () => {
    await withTestTables(async client => {
        await validateMissingEpisodes(client, 0);
    });
});

// Sample episodes

test('Sample episodes: complete samples are accepted', async () => {
    await withTestTables(async client => {
        await seedSampleEpisodes(client);

        await validateSampleEpisodes(client);
    });
});

test('Sample episodes: missing title is rejected', async () => {
    await withTestTables(async client => {
        await seedSampleEpisodes(client);

        await client.query(`
            DELETE FROM staging_episode_links
            WHERE parent_imdb_id = $1
        `, [SAMPLE_IDS[0]]);

        await client.query(`
            DELETE FROM staging_titles
            WHERE imdb_id = $1
        `, [SAMPLE_IDS[0]]);

        await assert.rejects(
            () => validateSampleEpisodes(client),
            /Missing episode sample title/
        );
    });
});

test('Sample episodes: missing episodes are rejected', async () => {
    await withTestTables(async client => {
        await seedSampleEpisodes(client);

        await client.query(`
            DELETE FROM staging_episode_links
            WHERE parent_imdb_id = $1
        `, [SAMPLE_IDS[0]]);

        await assert.rejects(
            () => validateSampleEpisodes(client),
            /Missing episodes for/
        );
    });
});

test('Sample episodes: missing seasons are rejected', async () => {
    await withTestTables(async client => {
        await seedSampleEpisodes(client);

        await client.query(`
            UPDATE staging_episode_links
            SET season_number = NULL
            WHERE parent_imdb_id = $1
        `, [SAMPLE_IDS[0]]);

        await assert.rejects(
            () => validateSampleEpisodes(client),
            /Missing seasons for/
        );
    });
});

test('Sample episodes: missing basics are rejected', async () => {
    await withTestTables(async client => {
        await seedSampleEpisodes(client);

        await client.query(`
            DELETE FROM staging_episode_basics
            WHERE imdb_id = $1
        `, [`episode_${SAMPLE_IDS[0]}`]);

        await assert.rejects(
            () => validateSampleEpisodes(client),
            /Missing episode basics for/
        );
    });
});

test('Sample episodes: missing ratings are rejected', async () => {
    await withTestTables(async client => {
        await seedSampleEpisodes(client);

        await client.query(`
            DELETE FROM staging_episode_ratings
            WHERE imdb_id = $1
        `, [`episode_${SAMPLE_IDS[0]}`]);

        await assert.rejects(
            () => validateSampleEpisodes(client),
            /Missing episode ratings for/
        );
    });
});
