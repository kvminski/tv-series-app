
import assert from "node:assert/strict";

export async function testEpisodeMappings(client, runner) {
    const { check, expectError } = runner;

    const { rows: metadata } = await client.query(`
        SELECT
            e.id,
            m.title_id
        FROM episode_metadata AS e
        JOIN season_metadata AS s
            ON s.id = e.season_id
        JOIN series_provider_mappings AS m
            ON m.id = s.mapping_id
        ORDER BY e.id
        LIMIT 2
    `);

    assert.equal(metadata.length, 2);

    const [first, second] = metadata;

    assert.equal(first.title_id, second.title_id);

    // Create deterministic IMDb fixtures.
    const { rows: fixtures } = await client.query(`
        INSERT INTO episodes (
            title_id,
            imdb_id,
            primary_title,
            original_title,
            season_number,
            episode_number
        )
        VALUES
            ($1, 'tt999999999991', 'QA Episode A', 'QA Episode A', 1, 1),
            ($1, 'tt999999999992', 'QA Episode B', 'QA Episode B', 1, 2),
            (
                (SELECT id FROM titles
                 WHERE id <> $1 ORDER BY id LIMIT 1),
                'tt999999999993',
                'QA Foreign Episode',
                'QA Foreign Episode',
                1,
                1
            )
        RETURNING id, imdb_id
    `, [first.title_id]);

    const imdbFirst = fixtures.find(
        (row) => row.imdb_id === "tt999999999991"
    ).id;

    const imdbSecond = fixtures.find(
        (row) => row.imdb_id === "tt999999999992"
    ).id;

    const imdbForeign = fixtures.find(
        (row) => row.imdb_id === "tt999999999993"
    ).id;

    const insertMapping = `
        INSERT INTO episode_imdb_mappings (
            episode_metadata_id,
            imdb_episode_id,
            match_method,
            match_evidence
        )
        VALUES ($1, $2, $3, $4::JSONB)
        RETURNING *
    `;

    const evidence = JSON.stringify({
        verified: true,
        source: "qa_fixture",
    });

    await check("Valid IMDb episode mapping", async () => {
        const { rows } = await client.query(
            insertMapping,
            [first.id, imdbFirst, "manual", evidence]
        );

        assert.equal(rows[0].episode_metadata_id, first.id);
        assert.equal(rows[0].imdb_episode_id, imdbFirst);
        assert.equal(rows[0].match_method, "manual");
    });

    await check("Duplicate metadata episode mapping rejected", async () => {
        await expectError(
            insertMapping,
            [first.id, imdbSecond, "manual", evidence],
            "23505"
        );
    });

    await check("Duplicate IMDb episode within provider rejected", async () => {
        await expectError(
            insertMapping,
            [second.id, imdbFirst, "manual", evidence],
            "23505"
        );
    });

    await check("Cross-series episode mapping rejected", async () => {
        await expectError(
            insertMapping,
            [second.id, imdbForeign, "manual", evidence],
            "23514"
        );
    });

    await check("Unknown IMDb episode rejected", async () => {
        await expectError(
            insertMapping,
            [second.id, -1, "manual", evidence],
            "23514"
        );
    });

    await check("Unknown metadata episode rejected", async () => {
        await expectError(
            insertMapping,
            [-1, imdbSecond, "manual", evidence],
            "23514"
        );
    });

    await check("Unknown matching method rejected", async () => {
        await expectError(
            insertMapping,
            [second.id, imdbSecond, "unknown", evidence],
            "23514",
            "episode_imdb_mappings_method_check"
        );
    });

    const invalidEvidence = [
        "{}",
        "[]",
        "null",
        '"invalid"',
        JSON.stringify({ data: "a".repeat(32768) }),
    ];

    for (const [index, value] of invalidEvidence.entries()) {
        await check(
            `Invalid episode match evidence ${index + 1}`,
            async () => {
                await expectError(
                    insertMapping,
                    [second.id, imdbSecond, "manual", value],
                    "23514",
                    "episode_imdb_mappings_evidence_check"
                );
            }
        );
    }

    await check("Null episode match evidence rejected", async () => {
        await expectError(
            insertMapping,
            [second.id, imdbSecond, "manual", null],
            "23502"
        );
    });

    await check("Automatic episode mapping allowed", async () => {
        const { rows } = await client.query(
            insertMapping,
            [second.id, imdbSecond, "automatic", evidence]
        );

        assert.equal(rows[0].match_method, "automatic");
    });

    await check("Invalid episode mapping timestamps rejected", async () => {
        await expectError(
            `UPDATE episode_imdb_mappings
             SET matched_at = created_at - INTERVAL '1 second'
             WHERE episode_metadata_id = $1`,
            [first.id],
            "23514",
            "episode_imdb_mappings_timestamps_check"
        );
    });

    await check("Cross-series mapping update rejected", async () => {
        await expectError(
            `UPDATE episode_imdb_mappings
             SET imdb_episode_id = $1
             WHERE episode_metadata_id = $2`,
            [imdbForeign, first.id],
            "23514"
        );
    });

    await check("IMDb rating accessible through verified mapping", async () => {
        await client.query(`
            INSERT INTO episode_ratings (
                episode_id,
                source,
                average_rating,
                num_votes
            )
            VALUES ($1, 'imdb', 9.2, 1000)
        `, [imdbFirst]);

        const { rows } = await client.query(`
            SELECT
                r.average_rating,
                r.num_votes
            FROM episode_imdb_mappings AS m
            JOIN episode_ratings AS r
                ON r.episode_id = m.imdb_episode_id
            WHERE m.episode_metadata_id = $1
              AND r.source = 'imdb'
        `, [first.id]);

        assert.equal(rows.length, 1);
        assert.equal(rows[0].average_rating, "9.2");
        assert.equal(rows[0].num_votes, 1000);
    });

    await check("Mapping deletion preserves IMDb episode and rating", async () => {
        await client.query(`
            DELETE FROM episode_imdb_mappings
            WHERE episode_metadata_id = $1
        `, [first.id]);

        const { rows } = await client.query(`
            SELECT e.id, r.average_rating
            FROM episodes AS e
            JOIN episode_ratings AS r
                ON r.episode_id = e.id
            WHERE e.id = $1
              AND r.source = 'imdb'
        `, [imdbFirst]);

        assert.equal(rows.length, 1);
        assert.equal(rows[0].average_rating, "9.2");

        await client.query(
            insertMapping,
            [first.id, imdbFirst, "manual", evidence]
        );
    });
}
