
import assert from 'node:assert/strict';

const TEST_DATABASE = 'tv_series_sync_test';

export async function verifyTestDatabase(client) {
    const result = await client.query(`
        SELECT current_database() AS database_name
    `);

    assert.equal(
        result.rows[0].database_name,
        TEST_DATABASE,
        'Test requires the test database.'
    );
}

export async function createTestTables(client) {
    await verifyTestDatabase(client);

    await client.query(`
        SET search_path TO pg_temp, public;

        CREATE TEMP TABLE titles (
            LIKE public.titles INCLUDING ALL
        );

        CREATE TEMP TABLE genres (
            LIKE public.genres INCLUDING ALL
        );

        CREATE TEMP TABLE ratings (
            LIKE public.ratings INCLUDING ALL
        );

        CREATE TEMP TABLE title_genres (
            LIKE public.title_genres INCLUDING ALL
        );

        CREATE TEMP TABLE title_aliases (
            LIKE public.title_aliases INCLUDING ALL
        );

        CREATE TEMP TABLE episodes (
            LIKE public.episodes INCLUDING ALL
        );

        CREATE TEMP TABLE episode_ratings (
            LIKE public.episode_ratings INCLUDING ALL
        );

        ALTER TABLE ratings
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE title_genres
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE title_genres
            ADD FOREIGN KEY (genre_id)
            REFERENCES genres(id)
            ON DELETE CASCADE;

        ALTER TABLE title_aliases
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE episodes
            ADD FOREIGN KEY (title_id)
            REFERENCES titles(id)
            ON DELETE CASCADE;

        ALTER TABLE episode_ratings
            ADD FOREIGN KEY (episode_id)
            REFERENCES episodes(id)
            ON DELETE CASCADE;
    `);

    console.log('Temporary test tables created.');
}
