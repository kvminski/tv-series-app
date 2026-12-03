
import assert from "node:assert/strict";

export async function testIntegrity(client, runner) {
    const { check, expectError } = runner;

    const { rows: [mapping] } = await client.query(`
        SELECT m.*
        FROM series_provider_mappings AS m
        JOIN metadata_providers AS p
            ON p.id = m.provider_id
        WHERE p.code = 'tmdb'
          AND m.match_status = 'matched'
        LIMIT 1
    `);

    const { rows: [foreignMapping] } = await client.query(`
        SELECT m.*
        FROM series_provider_mappings AS m
        JOIN metadata_providers AS p
            ON p.id = m.provider_id
        WHERE p.code = 'qa_provider'
          AND m.title_id = $1
          AND m.match_status = 'matched'
    `, [mapping.title_id]);

    assert.ok(mapping);
    assert.ok(foreignMapping);

    async function count(sql, params = []) {
        const { rows } = await client.query(sql, params);
        return Number(rows[0].count);
    }

    async function snapshotImdb() {
        const { rows: titles } = await client.query(`
            SELECT *
            FROM titles
            WHERE id = $1
        `, [mapping.title_id]);

        const { rows: ratings } = await client.query(`
            SELECT *
            FROM ratings
            WHERE title_id = $1
            ORDER BY source
        `, [mapping.title_id]);

        const { rows: episodes } = await client.query(`
            SELECT *
            FROM episodes
            WHERE imdb_id IN (
                'tt999999999991',
                'tt999999999992'
            )
            ORDER BY id
        `);

        const { rows: episodeRatings } = await client.query(`
            SELECT r.*
            FROM episode_ratings AS r
            JOIN episodes AS e
                ON e.id = r.episode_id
            WHERE e.imdb_id IN (
                'tt999999999991',
                'tt999999999992'
            )
            ORDER BY r.episode_id, r.source
        `);

        return {
            titles,
            ratings,
            episodes,
            episodeRatings,
        };
    }

    const imdbBefore = await snapshotImdb();

    const { rows: seasons } = await client.query(`
        SELECT id
        FROM season_metadata
        WHERE mapping_id = $1
        ORDER BY id
    `, [mapping.id]);

    const seasonIds = seasons.map((row) => row.id);

    const { rows: episodes } = await client.query(`
        SELECT id
        FROM episode_metadata
        WHERE season_id = ANY($1::BIGINT[])
        ORDER BY id
    `, [seasonIds]);

    const episodeIds = episodes.map((row) => row.id);

    assert.ok(seasonIds.length > 0);
    assert.ok(episodeIds.length > 0);

    let foreignSeasonId;
    let foreignEpisodeId;

    await check("Second provider metadata allowed", async () => {
        await client.query(`
            INSERT INTO series_metadata (
                mapping_id,
                provider_id,
                external_id,
                name,
                metadata_language,
                fetched_at
            )
            VALUES ($1, $2, $3, 'QA Foreign Series', 'en-US', NOW())
        `, [
            foreignMapping.id,
            foreignMapping.provider_id,
            foreignMapping.external_id,
        ]);

        const total = await count(`
            SELECT COUNT(*)
            FROM series_metadata
            WHERE mapping_id IN ($1, $2)
        `, [mapping.id, foreignMapping.id]);

        assert.equal(total, 2);
    });

    await check("Second provider season allowed", async () => {
        const { rows: [season] } = await client.query(`
            INSERT INTO season_metadata (
                mapping_id,
                external_id,
                season_number,
                fetched_at
            )
            VALUES ($1, '10001', 1, NOW())
            RETURNING id
        `, [foreignMapping.id]);

        foreignSeasonId = season.id;

        assert.ok(foreignSeasonId);
    });

    await check("Second provider episode allowed", async () => {
        const { rows: [episode] } = await client.query(`
            INSERT INTO episode_metadata (
                season_id,
                external_id,
                episode_number,
                fetched_at
            )
            VALUES ($1, '20001', 1, NOW())
            RETURNING id
        `, [foreignSeasonId]);

        foreignEpisodeId = episode.id;

        assert.ok(foreignEpisodeId);
    });

    await check("IMDb episode shared across providers", async () => {
        const { rows: [imdbEpisode] } = await client.query(`
            SELECT id
            FROM episodes
            WHERE imdb_id = 'tt999999999991'
        `);

        await client.query(`
            INSERT INTO episode_imdb_mappings (
                episode_metadata_id,
                imdb_episode_id,
                match_method,
                match_evidence
            )
            VALUES (
                $1,
                $2,
                'manual',
                '{"verified": true}'::JSONB
            )
        `, [foreignEpisodeId, imdbEpisode.id]);

        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM episode_imdb_mappings
                WHERE imdb_episode_id = $1
            `, [imdbEpisode.id]),
            2
        );
    });

    await check("Provider metadata updates remain isolated", async () => {
        await client.query(`
            UPDATE series_metadata
            SET name = 'QA Updated Foreign Series'
            WHERE mapping_id = $1
        `, [foreignMapping.id]);

        const { rows: [series] } = await client.query(`
            SELECT name
            FROM series_metadata
            WHERE mapping_id = $1
        `, [mapping.id]);

        assert.equal(series.name, "QA Series");
    });

    await check("Cross-provider series identity rejected", async () => {
        await expectError(
            `UPDATE series_metadata
             SET provider_id = $1
             WHERE mapping_id = $2`,
            [foreignMapping.provider_id, mapping.id],
            "23514"
        );
    });

    const { rows: artworkFilesBefore } = await client.query(`
        SELECT id
        FROM artwork_files
        ORDER BY id
    `);

    const { rows: syncRunsBefore } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        ORDER BY id
    `);

    await check("Mapping deletion succeeds", async () => {
        const result = await client.query(`
            DELETE FROM series_provider_mappings
            WHERE id = $1
        `, [mapping.id]);

        assert.equal(result.rowCount, 1);
    });

    await check("Series metadata cascade", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM series_metadata
                WHERE mapping_id = $1
            `, [mapping.id]),
            0
        );
    });

    await check("Season metadata cascade", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM season_metadata
                WHERE id = ANY($1::BIGINT[])
            `, [seasonIds]),
            0
        );
    });

    await check("Episode metadata cascade", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM episode_metadata
                WHERE id = ANY($1::BIGINT[])
            `, [episodeIds]),
            0
        );
    });

    await check("IMDb episode mapping cascade", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM episode_imdb_mappings
                WHERE episode_metadata_id = ANY($1::BIGINT[])
            `, [episodeIds]),
            0
        );
    });

    await check("Artwork reference cascade", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM artwork_references
                WHERE series_mapping_id = $1
                   OR season_id = ANY($2::BIGINT[])
                   OR episode_id = ANY($3::BIGINT[])
            `, [mapping.id, seasonIds, episodeIds]),
            0
        );
    });

    await check("Synchronization state cascade", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM metadata_sync_state
                WHERE mapping_id = $1
            `, [mapping.id]),
            0
        );
    });

    await check("Artwork file records preserved", async () => {
        const { rows } = await client.query(`
            SELECT id
            FROM artwork_files
            ORDER BY id
        `);

        assert.deepEqual(rows, artworkFilesBefore);
    });

    await check("Synchronization history preserved", async () => {
        const { rows } = await client.query(`
            SELECT *
            FROM metadata_sync_runs
            ORDER BY id
        `);

        assert.deepEqual(rows, syncRunsBefore);
    });

    await check("Other provider mapping preserved", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM series_provider_mappings
                WHERE id = $1
            `, [foreignMapping.id]),
            1
        );
    });

    await check("Other provider series preserved", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM series_metadata
                WHERE mapping_id = $1
            `, [foreignMapping.id]),
            1
        );
    });

    await check("Other provider season preserved", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM season_metadata
                WHERE id = $1
            `, [foreignSeasonId]),
            1
        );
    });

    await check("Other provider episode preserved", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM episode_metadata
                WHERE id = $1
            `, [foreignEpisodeId]),
            1
        );
    });

    await check("Other provider IMDb mapping preserved", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM episode_imdb_mappings
                WHERE episode_metadata_id = $1
            `, [foreignEpisodeId]),
            1
        );
    });

    await check("Original IMDb data fully preserved", async () => {
        assert.deepEqual(
            await snapshotImdb(),
            imdbBefore
        );
    });

    await check("No orphaned season metadata", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM season_metadata AS s
                LEFT JOIN series_metadata AS m
                    ON m.mapping_id = s.mapping_id
                WHERE m.mapping_id IS NULL
            `),
            0
        );
    });

    await check("No orphaned episode metadata", async () => {
        assert.equal(
            await count(`
                SELECT COUNT(*)
                FROM episode_metadata AS e
                LEFT JOIN season_metadata AS s
                    ON s.id = e.season_id
                WHERE s.id IS NULL
            `),
            0
        );
    });
}
