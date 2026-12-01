export async function createStagingTables(client) {
    await client.query(`
        CREATE TEMP TABLE staging_titles (
            imdb_id TEXT PRIMARY KEY,
            title_type TEXT NOT NULL,
            primary_title TEXT NOT NULL,
            original_title TEXT,
            is_adult BOOLEAN NOT NULL,
            start_year SMALLINT,
            end_year SMALLINT,
            runtime_minutes INTEGER,

            CHECK (title_type IN ('tvSeries', 'tvMiniSeries'))
        ) ON COMMIT PRESERVE ROWS
    `);

    await client.query(`
        CREATE TEMP TABLE staging_ratings (
            imdb_id TEXT PRIMARY KEY
                REFERENCES staging_titles(imdb_id),
            average_rating NUMERIC(3, 1) NOT NULL,
            num_votes INTEGER NOT NULL,

            CHECK (average_rating BETWEEN 0 AND 10),
            CHECK (num_votes >= 0)
        ) ON COMMIT PRESERVE ROWS
    `);

    await client.query(`
        CREATE TEMP TABLE staging_title_genres (
            imdb_id TEXT NOT NULL
                REFERENCES staging_titles(imdb_id),
            genre_name TEXT NOT NULL,

            PRIMARY KEY (imdb_id, genre_name)
        ) ON COMMIT PRESERVE ROWS
    `);

    await client.query(`
        CREATE TEMP TABLE staging_title_aliases (
            imdb_id TEXT NOT NULL
                REFERENCES staging_titles(imdb_id),
            ordering INTEGER NOT NULL,
            title TEXT NOT NULL,
            region TEXT,
            language TEXT,
            types TEXT[],
            attributes TEXT[],
            is_original_title BOOLEAN,

            PRIMARY KEY (imdb_id, ordering)
        ) ON COMMIT PRESERVE ROWS
    `);
}