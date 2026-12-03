
import assert from "node:assert/strict";

export async function testSeasonsEpisodes(client, runner) {
    const { check, expectError } = runner;

    const { rows: seriesRows } = await client.query(`
        SELECT mapping_id
        FROM series_metadata
        ORDER BY mapping_id
        LIMIT 1
    `);

    assert.equal(seriesRows.length, 1);

    const mappingId = seriesRows[0].mapping_id;

    const insertSeason = `
        INSERT INTO season_metadata (
            mapping_id,
            external_id,
            season_number,
            fetched_at
        )
        VALUES ($1, $2, $3, NOW())
        RETURNING *
    `;

    const insertEpisode = `
        INSERT INTO episode_metadata (
            season_id,
            external_id,
            episode_number,
            fetched_at
        )
        VALUES ($1, $2, $3, NOW())
        RETURNING *
    `;

    let seasonId;
    let secondSeasonId;
    let episodeId;

    await check("Valid season insertion", async () => {
        const { rows } = await client.query(
            insertSeason,
            [mappingId, "10001", 1]
        );

        seasonId = rows[0].id;

        assert.equal(rows[0].season_number, 1);
        assert.equal(rows[0].mapping_id, mappingId);
        assert.equal(rows[0].episode_count, null);
    });

    await check("Special season zero allowed", async () => {
        const { rows } = await client.query(
            insertSeason,
            [mappingId, "10000", 0]
        );

        assert.equal(rows[0].season_number, 0);
    });

    await check("Second regular season allowed", async () => {
        const { rows } = await client.query(
            insertSeason,
            [mappingId, "10002", 2]
        );

        secondSeasonId = rows[0].id;

        assert.equal(rows[0].season_number, 2);
    });

    await check("Duplicate season number rejected", async () => {
        await expectError(
            insertSeason,
            [mappingId, "10003", 1],
            "23505",
            "season_metadata_number_key"
        );
    });

    await check("Duplicate season external ID rejected", async () => {
        await expectError(
            insertSeason,
            [mappingId, "10001", 3],
            "23505",
            "season_metadata_external_key"
        );
    });

    await check("Unknown series rejected for season", async () => {
        await expectError(
            insertSeason,
            [-1, "10003", 3],
            "23503"
        );
    });

    await check("Negative season number rejected", async () => {
        await expectError(
            insertSeason,
            [mappingId, "10003", -1],
            "23514",
            "season_metadata_number_check"
        );
    });

    await check("Invalid season external ID rejected", async () => {
        await expectError(
            insertSeason,
            [mappingId, "invalid id", 3],
            "23514",
            "season_metadata_external_id_check"
        );
    });

    const invalidSeasonUpdates = [
        ["Empty season name", "name = ''", "name"],
        ["Oversized season name", "name = REPEAT('a', 1001)", "name"],
        ["Empty season overview", "overview = ''", "overview"],
        ["Oversized season overview", "overview = REPEAT('a', 50001)", "overview"],
        ["Negative season episode count", "episode_count = -1", "episode_count"],
        ["Invalid season timestamps", "updated_at = created_at - INTERVAL '1 second'", "timestamps"],
    ];

    for (const [name, assignment, constraint] of invalidSeasonUpdates) {
        await check(name, async () => {
            await expectError(
                `UPDATE season_metadata
                 SET ${assignment}
                 WHERE id = $1`,
                [seasonId],
                "23514",
                `season_metadata_${constraint}_check`
            );
        });
    }

    await check("Season external identity protected", async () => {
        await expectError(
            `UPDATE season_metadata
             SET external_id = '99999'
             WHERE id = $1`,
            [seasonId],
            "23514"
        );
    });

    await check("Season parent identity protected", async () => {
        await expectError(
            `UPDATE season_metadata
             SET mapping_id = -1
             WHERE id = $1`,
            [seasonId],
            "23514"
        );
    });

    await check("Valid complete season metadata", async () => {
        const { rows } = await client.query(`
            UPDATE season_metadata
            SET
                name = 'Season 1',
                overview = 'Example season description.',
                air_date = '2020-01-01',
                episode_count = 10
            WHERE id = $1
            RETURNING *
        `, [seasonId]);

        assert.equal(rows[0].name, "Season 1");
        assert.equal(rows[0].episode_count, 10);
    });

    await check("Season fetch may precede insertion", async () => {
        const { rows } = await client.query(`
            UPDATE season_metadata
            SET fetched_at = created_at - INTERVAL '1 minute'
            WHERE id = $1
            RETURNING fetched_at, created_at
        `, [seasonId]);

        assert.ok(rows[0].fetched_at < rows[0].created_at);
    });

    await check("Valid episode insertion", async () => {
        const { rows } = await client.query(
            insertEpisode,
            [seasonId, "20001", 1]
        );

        episodeId = rows[0].id;

        assert.equal(rows[0].episode_number, 1);
        assert.equal(rows[0].season_id, seasonId);
        assert.equal(rows[0].runtime_minutes, null);
    });

    await check("Episode number zero allowed", async () => {
        const { rows } = await client.query(
            insertEpisode,
            [seasonId, "20000", 0]
        );

        assert.equal(rows[0].episode_number, 0);
    });

    await check("Duplicate episode number rejected", async () => {
        await expectError(
            insertEpisode,
            [seasonId, "20002", 1],
            "23505",
            "episode_metadata_number_key"
        );
    });

    await check("Duplicate episode external ID rejected", async () => {
        await expectError(
            insertEpisode,
            [seasonId, "20001", 2],
            "23505",
            "episode_metadata_external_key"
        );
    });

    await check("Same episode number in another season allowed", async () => {
        const { rows } = await client.query(
            insertEpisode,
            [secondSeasonId, "30001", 1]
        );

        assert.equal(rows[0].episode_number, 1);
        assert.equal(rows[0].season_id, secondSeasonId);
    });

    await check("Unknown season rejected for episode", async () => {
        await expectError(
            insertEpisode,
            [-1, "20002", 2],
            "23503"
        );
    });

    await check("Negative episode number rejected", async () => {
        await expectError(
            insertEpisode,
            [seasonId, "20002", -1],
            "23514",
            "episode_metadata_number_check"
        );
    });

    await check("Invalid episode external ID rejected", async () => {
        await expectError(
            insertEpisode,
            [seasonId, "invalid id", 2],
            "23514",
            "episode_metadata_external_id_check"
        );
    });

    const invalidEpisodeUpdates = [
        ["Empty episode name", "name = ''", "name"],
        ["Oversized episode name", "name = REPEAT('a', 1001)", "name"],
        ["Empty episode overview", "overview = ''", "overview"],
        ["Oversized episode overview", "overview = REPEAT('a', 50001)", "overview"],
        ["Negative episode runtime", "runtime_minutes = -1", "runtime"],
        ["Invalid episode timestamps", "updated_at = created_at - INTERVAL '1 second'", "timestamps"],
    ];

    for (const [name, assignment, constraint] of invalidEpisodeUpdates) {
        await check(name, async () => {
            await expectError(
                `UPDATE episode_metadata
                 SET ${assignment}
                 WHERE id = $1`,
                [episodeId],
                "23514",
                `episode_metadata_${constraint}_check`
            );
        });
    }

    await check("Episode external identity protected", async () => {
        await expectError(
            `UPDATE episode_metadata
             SET external_id = '99999'
             WHERE id = $1`,
            [episodeId],
            "23514"
        );
    });

    await check("Episode parent identity protected", async () => {
        await expectError(
            `UPDATE episode_metadata
             SET season_id = $1
             WHERE id = $2`,
            [secondSeasonId, episodeId],
            "23514"
        );
    });

    await check("Valid complete episode metadata", async () => {
        const { rows } = await client.query(`
            UPDATE episode_metadata
            SET
                name = 'Pilot',
                overview = 'Example episode description.',
                air_date = '2020-01-01',
                runtime_minutes = 45
            WHERE id = $1
            RETURNING *
        `, [episodeId]);

        assert.equal(rows[0].name, "Pilot");
        assert.equal(rows[0].runtime_minutes, 45);
    });

    await check("Zero episode runtime allowed", async () => {
        const { rows } = await client.query(`
            UPDATE episode_metadata
            SET runtime_minutes = 0
            WHERE id = $1
            RETURNING runtime_minutes
        `, [episodeId]);

        assert.equal(rows[0].runtime_minutes, 0);
    });

    await check("Unknown episode runtime allowed", async () => {
        const { rows } = await client.query(`
            UPDATE episode_metadata
            SET runtime_minutes = NULL
            WHERE id = $1
            RETURNING runtime_minutes
        `, [episodeId]);

        assert.equal(rows[0].runtime_minutes, null);
    });

    await check("Episode fetch may precede insertion", async () => {
        const { rows } = await client.query(`
            UPDATE episode_metadata
            SET fetched_at = created_at - INTERVAL '1 minute'
            WHERE id = $1
            RETURNING fetched_at, created_at
        `, [episodeId]);

        assert.ok(rows[0].fetched_at < rows[0].created_at);
    });

    await check("Seasons returned in correct order", async () => {
        const { rows } = await client.query(`
            SELECT season_number
            FROM season_metadata
            WHERE mapping_id = $1
            ORDER BY season_number
        `, [mappingId]);

        assert.deepEqual(
            rows.map((row) => row.season_number),
            [0, 1, 2]
        );
    });

    await check("Episodes returned in correct order", async () => {
        const { rows } = await client.query(`
            SELECT episode_number
            FROM episode_metadata
            WHERE season_id = $1
            ORDER BY episode_number
        `, [seasonId]);

        assert.deepEqual(
            rows.map((row) => row.episode_number),
            [0, 1]
        );
    });

    await check("Episode belongs to correct series hierarchy", async () => {
        const { rows } = await client.query(`
            SELECT
                series.mapping_id,
                season.season_number,
                episode.episode_number
            FROM episode_metadata AS episode
            JOIN season_metadata AS season
                ON season.id = episode.season_id
            JOIN series_metadata AS series
                ON series.mapping_id = season.mapping_id
            WHERE episode.id = $1
        `, [episodeId]);

        assert.equal(rows.length, 1);
        assert.equal(rows[0].mapping_id, mappingId);
        assert.equal(rows[0].season_number, 1);
        assert.equal(rows[0].episode_number, 1);
    });
}
