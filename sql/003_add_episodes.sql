
CREATE TABLE episodes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title_id BIGINT NOT NULL
        REFERENCES titles(id) ON DELETE CASCADE,
    imdb_id TEXT NOT NULL UNIQUE,
    season_number INTEGER,
    episode_number INTEGER,
    primary_title TEXT,
    original_title TEXT,
    start_year SMALLINT,
    runtime_minutes INTEGER,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    CHECK (season_number >= 0),
    CHECK (episode_number >= 0),
    CHECK (runtime_minutes >= 0)
);

CREATE TABLE episode_ratings (
    episode_id BIGINT NOT NULL
        REFERENCES episodes(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    average_rating NUMERIC(3, 1) NOT NULL,
    num_votes INTEGER NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (episode_id, source),

    CHECK (average_rating BETWEEN 0 AND 10),
    CHECK (num_votes >= 0)
);

CREATE INDEX episodes_title_id_idx
    ON episodes (title_id);

CREATE INDEX episodes_active_title_season_episode_idx
    ON episodes (
        title_id,
        season_number,
        episode_number
    )
    WHERE is_active = TRUE;
