CREATE TABLE titles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    imdb_id TEXT NOT NULL UNIQUE,
    title_type TEXT NOT NULL,
    primary_title TEXT NOT NULL,
    original_title TEXT,
    is_adult BOOLEAN NOT NULL DEFAULT FALSE,
    start_year SMALLINT,
    end_year SMALLINT,
    runtime_minutes INTEGER
);

CREATE TABLE ratings (
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    average_rating NUMERIC(3, 1) NOT NULL,
    num_votes INTEGER NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (title_id, source),

    CHECK (average_rating BETWEEN 0 AND 10),
    CHECK (num_votes >= 0)
);

CREATE TABLE genres (
    id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE title_genres (
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
    genre_id SMALLINT NOT NULL REFERENCES genres(id) ON DELETE CASCADE,

    PRIMARY KEY (title_id, genre_id)
);

CREATE TABLE title_aliases (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title_id BIGINT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    ordering INTEGER NOT NULL,
    title TEXT NOT NULL,
    region TEXT,
    language TEXT,
    types TEXT[],
    attributes TEXT[],
    is_original_title BOOLEAN,

    UNIQUE (title_id, source, ordering)
);