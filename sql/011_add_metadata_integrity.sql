
BEGIN;

-- Validate individual array elements.

CREATE FUNCTION metadata_codes_valid(
    codes TEXT[],
    pattern TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
IMMUTABLE
STRICT
AS $$
    SELECT
        COALESCE(ARRAY_NDIMS(codes), 1) = 1
        AND CARDINALITY(codes) <= 100
        AND NOT EXISTS (
            SELECT 1
            FROM UNNEST(codes) AS item(code)
            WHERE code IS NULL
               OR code !~ pattern
        )
        AND CARDINALITY(codes) = (
            SELECT COUNT(DISTINCT code)
            FROM UNNEST(codes) AS item(code)
        );
$$;

ALTER TABLE series_metadata
    DROP CONSTRAINT series_metadata_spoken_languages_check,
    DROP CONSTRAINT series_metadata_origin_countries_check,
    DROP CONSTRAINT series_metadata_production_countries_check,

    ADD CONSTRAINT series_metadata_spoken_languages_check
        CHECK (
            metadata_codes_valid(
                spoken_languages,
                '^[a-z]{2,3}$'
            )
        ),

    ADD CONSTRAINT series_metadata_origin_countries_check
        CHECK (
            metadata_codes_valid(
                origin_countries,
                '^[A-Z]{2}$'
            )
        ),

    ADD CONSTRAINT series_metadata_production_countries_check
        CHECK (
            metadata_codes_valid(
                production_countries,
                '^[A-Z]{2}$'
            )
        );

-- Separate fetch time from database modification time.

ALTER TABLE series_metadata
    DROP CONSTRAINT series_metadata_timestamps_check,
    ADD CONSTRAINT series_metadata_timestamps_check
        CHECK (updated_at >= created_at);

ALTER TABLE season_metadata
    DROP CONSTRAINT season_metadata_timestamps_check,
    ADD CONSTRAINT season_metadata_timestamps_check
        CHECK (updated_at >= created_at);

ALTER TABLE episode_metadata
    DROP CONSTRAINT episode_metadata_timestamps_check,
    ADD CONSTRAINT episode_metadata_timestamps_check
        CHECK (updated_at >= created_at);

-- Validate IMDb episode ownership.

CREATE FUNCTION validate_episode_imdb_mapping()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
DECLARE
    metadata_title_id BIGINT;
    metadata_provider_id SMALLINT;
    imdb_title_id BIGINT;
BEGIN
    SELECT
        mapping.title_id,
        mapping.provider_id
    INTO
        metadata_title_id,
        metadata_provider_id
    FROM episode_metadata AS episode
    JOIN season_metadata AS season
        ON season.id = episode.season_id
    JOIN series_provider_mappings AS mapping
        ON mapping.id = season.mapping_id
    WHERE episode.id = NEW.episode_metadata_id;

    SELECT title_id
    INTO imdb_title_id
    FROM episodes
    WHERE id = NEW.imdb_episode_id;

    IF metadata_title_id IS NULL
        OR imdb_title_id IS NULL
        OR metadata_title_id <> imdb_title_id
    THEN
        RAISE EXCEPTION
            'Episode mapping references different series'
            USING ERRCODE = '23514';
    END IF;

    -- Serialize mappings for the same IMDb episode.
    PERFORM 1
    FROM episodes
    WHERE id = NEW.imdb_episode_id
    FOR UPDATE;

    IF EXISTS (
        SELECT 1
        FROM episode_imdb_mappings AS existing
        JOIN episode_metadata AS episode
            ON episode.id = existing.episode_metadata_id
        JOIN season_metadata AS season
            ON season.id = episode.season_id
        JOIN series_provider_mappings AS mapping
            ON mapping.id = season.mapping_id
        WHERE existing.imdb_episode_id = NEW.imdb_episode_id
          AND existing.episode_metadata_id
              <> NEW.episode_metadata_id
          AND mapping.provider_id = metadata_provider_id
    ) THEN
        RAISE EXCEPTION
            'IMDb episode already mapped for this provider'
            USING ERRCODE = '23505';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER episode_imdb_mapping_integrity
    BEFORE INSERT OR UPDATE
    ON episode_imdb_mappings
    FOR EACH ROW
    EXECUTE FUNCTION validate_episode_imdb_mapping();

-- Validate artwork storage namespace.

CREATE FUNCTION validate_artwork_file_provider()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
DECLARE
    provider_code TEXT;
BEGIN
    SELECT code
    INTO provider_code
    FROM metadata_providers
    WHERE id = NEW.provider_id;

    IF provider_code IS NULL
        OR SPLIT_PART(NEW.storage_path, '/', 1)
            <> provider_code
    THEN
        RAISE EXCEPTION
            'Artwork storage namespace does not match provider'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER artwork_file_provider_integrity
    BEFORE INSERT OR UPDATE
    ON artwork_files
    FOR EACH ROW
    EXECUTE FUNCTION validate_artwork_file_provider();

-- Validate artwork reference ownership.

CREATE FUNCTION validate_artwork_reference_provider()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
DECLARE
    owner_provider_id SMALLINT;
    file_provider_id SMALLINT;
BEGIN
    IF NEW.artwork_file_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.series_mapping_id IS NOT NULL THEN
        SELECT provider_id
        INTO owner_provider_id
        FROM series_metadata
        WHERE mapping_id = NEW.series_mapping_id;

    ELSIF NEW.season_id IS NOT NULL THEN
        SELECT series.provider_id
        INTO owner_provider_id
        FROM season_metadata AS season
        JOIN series_metadata AS series
            ON series.mapping_id = season.mapping_id
        WHERE season.id = NEW.season_id;

    ELSIF NEW.episode_id IS NOT NULL THEN
        SELECT series.provider_id
        INTO owner_provider_id
        FROM episode_metadata AS episode
        JOIN season_metadata AS season
            ON season.id = episode.season_id
        JOIN series_metadata AS series
            ON series.mapping_id = season.mapping_id
        WHERE episode.id = NEW.episode_id;
    END IF;

    SELECT provider_id
    INTO file_provider_id
    FROM artwork_files
    WHERE id = NEW.artwork_file_id;

    IF owner_provider_id IS NULL
        OR file_provider_id IS NULL
        OR owner_provider_id <> file_provider_id
    THEN
        RAISE EXCEPTION
            'Artwork reference provider mismatch'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER artwork_reference_provider_integrity
    BEFORE INSERT OR UPDATE
    ON artwork_references
    FOR EACH ROW
    EXECUTE FUNCTION validate_artwork_reference_provider();

-- Validate synchronization run ownership.

CREATE FUNCTION validate_metadata_sync_state()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
DECLARE
    mapping_provider_id SMALLINT;
    run_provider_id SMALLINT;
    run_operation TEXT;
BEGIN
    IF NEW.last_run_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT provider_id
    INTO mapping_provider_id
    FROM series_provider_mappings
    WHERE id = NEW.mapping_id;

    SELECT provider_id, operation
    INTO run_provider_id, run_operation
    FROM metadata_sync_runs
    WHERE id = NEW.last_run_id;

    IF mapping_provider_id IS NULL
        OR run_provider_id IS NULL
        OR mapping_provider_id <> run_provider_id
    THEN
        RAISE EXCEPTION
            'Synchronization provider mismatch'
            USING ERRCODE = '23514';
    END IF;

    IF run_operation NOT IN ('full', NEW.operation) THEN
        RAISE EXCEPTION
            'Synchronization operation mismatch'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER metadata_sync_state_integrity
    BEFORE INSERT OR UPDATE
    ON metadata_sync_state
    FOR EACH ROW
    EXECUTE FUNCTION validate_metadata_sync_state();

-- Prevent uncontrolled changes to entity identity.

CREATE FUNCTION prevent_metadata_identity_change()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
DECLARE
    column_name TEXT;
BEGIN
    FOREACH column_name IN ARRAY TG_ARGV
    LOOP
        IF (TO_JSONB(OLD) -> column_name)
            IS DISTINCT FROM
            (TO_JSONB(NEW) -> column_name)
        THEN
            RAISE EXCEPTION
                'Cannot change identity column %.%',
                TG_TABLE_NAME,
                column_name
                USING ERRCODE = '23514';
        END IF;
    END LOOP;

    RETURN NEW;
END;
$$;

CREATE TRIGGER metadata_provider_identity_guard
    BEFORE UPDATE ON metadata_providers
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'id',
        'code'
    );

CREATE TRIGGER series_mapping_identity_guard
    BEFORE UPDATE ON series_provider_mappings
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'id',
        'title_id',
        'provider_id'
    );

CREATE TRIGGER series_metadata_identity_guard
    BEFORE UPDATE ON series_metadata
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'mapping_id',
        'provider_id',
        'external_id'
    );

CREATE TRIGGER season_metadata_identity_guard
    BEFORE UPDATE ON season_metadata
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'id',
        'mapping_id',
        'external_id'
    );

CREATE TRIGGER episode_metadata_identity_guard
    BEFORE UPDATE ON episode_metadata
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'id',
        'season_id',
        'external_id'
    );

CREATE TRIGGER artwork_file_identity_guard
    BEFORE UPDATE ON artwork_files
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'id',
        'provider_id',
        'content_hash',
        'storage_path',
        'mime_type',
        'size_bytes',
        'width',
        'height'
    );

CREATE TRIGGER metadata_sync_run_identity_guard
    BEFORE UPDATE ON metadata_sync_runs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_metadata_identity_change(
        'id',
        'provider_id',
        'operation'
    );

COMMIT;
