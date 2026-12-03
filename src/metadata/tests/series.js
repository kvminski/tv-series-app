
import assert from "node:assert/strict";

export async function testSeries(client, runner) {
    const { check, expectError } = runner;

    const { rows: mappings } = await client.query(`
        SELECT m.*
        FROM series_provider_mappings AS m
        JOIN metadata_providers AS p
            ON p.id = m.provider_id
        WHERE p.code = 'tmdb'
        ORDER BY m.id
    `);

    const matched = mappings.find(
        (mapping) => mapping.match_status === "matched"
    );

    const pending = mappings.find(
        (mapping) => mapping.match_status === "pending"
    );

    assert.ok(matched);
    assert.ok(pending);

    const mappingId = matched.id;

    const insertSeries = `
        INSERT INTO series_metadata (
            mapping_id,
            provider_id,
            external_id,
            name,
            metadata_language,
            fetched_at
        )
        VALUES ($1, $2, $3, $4, 'en-US', NOW())
        RETURNING *
    `;

    await check("Valid series metadata insertion", async () => {
        const { rows } = await client.query(
            insertSeries,
            [
                mappingId,
                matched.provider_id,
                matched.external_id,
                "QA Series",
            ]
        );

        assert.equal(rows[0].name, "QA Series");
        assert.equal(rows[0].mapping_id, mappingId);
        assert.equal(rows[0].average_rating, null);
        assert.equal(rows[0].num_votes, null);
        assert.deepEqual(rows[0].origin_countries, []);
        assert.deepEqual(rows[0].spoken_languages, []);
    });

    await check("Duplicate series metadata rejected", async () => {
        await expectError(
            insertSeries,
            [
                mappingId,
                matched.provider_id,
                matched.external_id,
                "Duplicate Series",
            ],
            "23505"
        );
    });

    await check("Pending mapping cannot have metadata", async () => {
        await expectError(
            insertSeries,
            [
                pending.id,
                pending.provider_id,
                "99999",
                "Unconfirmed Series",
            ],
            "23503"
        );
    });

    await check("Unknown mapping rejected", async () => {
        await expectError(
            insertSeries,
            [-1, matched.provider_id, "12345", "Unknown"],
            "23503"
        );
    });

    await check("Confirmed external identity protected", async () => {
        await expectError(
            `UPDATE series_provider_mappings
             SET external_id = '99999'
             WHERE id = $1`,
            [mappingId],
            "23503"
        );
    });

    await check("Series metadata identity protected", async () => {
        await expectError(
            `UPDATE series_metadata
             SET external_id = '99999'
             WHERE mapping_id = $1`,
            [mappingId],
            "23514"
        );
    });

    const invalidUpdates = [
        ["Empty series name", "name = ''", "name"],
        ["Whitespace series name", "name = ' '", "name"],
        ["Null series name", "name = NULL", null, "23502"],
        ["Oversized series name", "name = REPEAT('a', 1001)", "name"],
        ["Empty original name", "original_name = ''", "original_name"],
        ["Empty overview", "overview = ''", "overview"],
        ["Oversized overview", "overview = REPEAT('a', 50001)", "overview"],
        ["Invalid original language", "original_language = 'EN'", "original_language"],
        ["Invalid spoken language", "spoken_languages = ARRAY['english']", "spoken_languages"],
        ["Duplicate spoken language", "spoken_languages = ARRAY['en', 'en']", "spoken_languages"],
        ["Null spoken language", "spoken_languages = ARRAY['en', NULL]", "spoken_languages"],
        ["Combined language codes", "spoken_languages = ARRAY['en,pl']", "spoken_languages"],
        ["Invalid country code", "origin_countries = ARRAY['USA']", "origin_countries"],
        ["Lowercase country code", "origin_countries = ARRAY['pl']", "origin_countries"],
        ["Duplicate country code", "origin_countries = ARRAY['PL', 'PL']", "origin_countries"],
        ["Null country code", "origin_countries = ARRAY['PL', NULL]", "origin_countries"],
        ["Combined country codes", "origin_countries = ARRAY['PL,US']", "origin_countries"],
        ["Multidimensional countries", "origin_countries = ARRAY[['PL', 'US']]", "origin_countries"],
        ["Invalid production country", "production_countries = ARRAY['pol']", "production_countries"],
        ["Negative season count", "season_count = -1", "season_count"],
        ["Negative episode count", "episode_count = -1", "episode_count"],
        ["Empty series status", "status = ''", "status"],
        ["Empty series type", "type = ''", "type"],
        ["Invalid genres structure", "genres = '{}'::JSONB", "genres"],
        ["Invalid networks structure", "networks = '{}'::JSONB", "networks"],
        ["Invalid creators structure", "creators = '{}'::JSONB", "creators"],
        ["Negative provider rating", "average_rating = -1, num_votes = 10", "rating"],
        ["Provider rating above ten", "average_rating = 10.001, num_votes = 10", "rating"],
        ["Negative provider votes", "num_votes = -1", "votes"],
        ["Rating without votes", "average_rating = 8.5, num_votes = NULL", "rating_votes"],
        ["Rating with zero votes", "average_rating = 8.5, num_votes = 0", "rating_votes"],
        ["Invalid metadata locale", "metadata_language = 'english'", "language"],
        ["Invalid date chronology", "first_air_date = '2025-01-01', last_air_date = '2024-01-01'", "dates"],
        ["Invalid timestamps", "updated_at = created_at - INTERVAL '1 second'", "timestamps"],
    ];

    for (const [
        name,
        assignment,
        constraint,
        code = "23514",
    ] of invalidUpdates) {
        await check(name, async () => {
            await expectError(
                `UPDATE series_metadata
                 SET ${assignment}
                 WHERE mapping_id = $1`,
                [mappingId],
                code,
                constraint === null
                    ? null
                    : `series_metadata_${constraint}_check`
            );
        });
    }

    await check("Valid complete series metadata", async () => {
        const { rows } = await client.query(`
            UPDATE series_metadata
            SET
                original_name = 'QA Original Series',
                overview = 'Example series description.',
                original_language = 'pl',
                spoken_languages = ARRAY['pl', 'en'],
                origin_countries = ARRAY['PL'],
                production_countries = ARRAY['PL', 'US'],
                first_air_date = '2020-01-01',
                last_air_date = '2024-01-01',
                status = 'Ended',
                type = 'Scripted',
                in_production = FALSE,
                season_count = 3,
                episode_count = 24,
                genres = '[{"id": 18, "name": "Drama"}]',
                networks = '[{"id": 1, "name": "QA Network"}]',
                creators = '[{"id": 1, "name": "QA Creator"}]',
                average_rating = 8.725,
                num_votes = 1500
            WHERE mapping_id = $1
            RETURNING *
        `, [mappingId]);

        const series = rows[0];

        assert.equal(series.original_language, "pl");
        assert.deepEqual(series.spoken_languages, ["pl", "en"]);
        assert.deepEqual(series.origin_countries, ["PL"]);
        assert.equal(series.in_production, false);
        assert.equal(series.season_count, 3);
        assert.equal(series.episode_count, 24);
        assert.equal(series.average_rating, "8.725");
        assert.equal(series.num_votes, 1500);
        assert.equal(series.genres[0].name, "Drama");
    });

    await check("Zero votes without rating allowed", async () => {
        const { rows } = await client.query(`
            UPDATE series_metadata
            SET average_rating = NULL, num_votes = 0
            WHERE mapping_id = $1
            RETURNING average_rating, num_votes
        `, [mappingId]);

        assert.equal(rows[0].average_rating, null);
        assert.equal(rows[0].num_votes, 0);
    });

    await check("Maximum provider rating allowed", async () => {
        const { rows } = await client.query(`
            UPDATE series_metadata
            SET average_rating = 10, num_votes = 100
            WHERE mapping_id = $1
            RETURNING average_rating
        `, [mappingId]);

        assert.equal(rows[0].average_rating, "10.000");
    });

    await check("Fetch timestamp may precede database insertion", async () => {
        const { rows } = await client.query(`
            UPDATE series_metadata
            SET fetched_at = created_at - INTERVAL '1 minute'
            WHERE mapping_id = $1
            RETURNING fetched_at, created_at
        `, [mappingId]);

        assert.ok(
            rows[0].fetched_at < rows[0].created_at
        );
    });

    await check("Country and language filtering", async () => {
        const { rows } = await client.query(`
            SELECT mapping_id
            FROM series_metadata
            WHERE origin_countries @> ARRAY['PL']
              AND spoken_languages @> ARRAY['en']
              AND mapping_id = $1
        `, [mappingId]);

        assert.equal(rows.length, 1);
        assert.equal(rows[0].mapping_id, mappingId);
    });

    await check("IMDb rating remains independent", async () => {
        const { rows: before } = await client.query(`
            SELECT *
            FROM ratings
            WHERE title_id = $1
            ORDER BY source
        `, [matched.title_id]);

        await client.query(`
            UPDATE series_metadata
            SET average_rating = 7.456, num_votes = 2500
            WHERE mapping_id = $1
        `, [mappingId]);

        const { rows: after } = await client.query(`
            SELECT *
            FROM ratings
            WHERE title_id = $1
            ORDER BY source
        `, [matched.title_id]);

        assert.deepEqual(after, before);
    });
}
