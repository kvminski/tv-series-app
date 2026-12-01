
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

    await client.query(`
        CREATE TEMP TABLE staging_episode_links (
            imdb_id TEXT NOT NULL,
            parent_imdb_id TEXT NOT NULL,
            season_number INTEGER,
            episode_number INTEGER,

            CHECK (season_number >= 0),
            CHECK (episode_number >= 0)
        ) ON COMMIT PRESERVE ROWS
    `);

    await client.query(`
        CREATE TEMP TABLE staging_episode_basics (
            imdb_id TEXT NOT NULL,
            primary_title TEXT,
            original_title TEXT,
            start_year SMALLINT,
            runtime_minutes INTEGER,

            CHECK (runtime_minutes >= 0)
        ) ON COMMIT PRESERVE ROWS
    `);

    await client.query(`
        CREATE TEMP TABLE staging_episode_ratings (
            imdb_id TEXT NOT NULL,
            average_rating NUMERIC(3, 1) NOT NULL,
            num_votes INTEGER NOT NULL,

            CHECK (average_rating BETWEEN 0 AND 10),
            CHECK (num_votes >= 0)
        ) ON COMMIT PRESERVE ROWS
    `);
}

export async function prepareEpisodeStagingTables(client) {
    console.log('Preparing episode staging tables...');

    await client.query(`
        ALTER TABLE staging_episode_links
        ADD PRIMARY KEY (imdb_id)
    `);

    await client.query(`
        ALTER TABLE staging_episode_basics
        ADD PRIMARY KEY (imdb_id)
    `);

    await client.query(`
        ALTER TABLE staging_episode_ratings
        ADD PRIMARY KEY (imdb_id)
    `);

    await client.query(`
        CREATE INDEX staging_episode_links_parent_idx
        ON staging_episode_links (parent_imdb_id)
    `);

    await client.query(`
        ALTER TABLE staging_episode_links
        ADD CONSTRAINT staging_episode_links_parent_fkey
        FOREIGN KEY (parent_imdb_id)
        REFERENCES staging_titles(imdb_id)
    `);

    await client.query(`
        ANALYZE staging_episode_links
    `);

    await client.query(`
        ANALYZE staging_episode_basics
    `);

    await client.query(`
        ANALYZE staging_episode_ratings
    `);

    console.log('Episode staging tables prepared.');
}
