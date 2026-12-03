
import assert from "node:assert/strict";

export async function testMappings(client, runner) {
    const { check, expectError } = runner;

    const { rows: providers } = await client.query(`
        SELECT id, code
        FROM metadata_providers
        WHERE code IN ('tmdb', 'qa_provider')
    `);

    const tmdb = providers.find(
        (provider) => provider.code === "tmdb"
    ).id;

    const qaProvider = providers.find(
        (provider) => provider.code === "qa_provider"
    ).id;

    const { rows: titles } = await client.query(`
        SELECT id
        FROM titles
        WHERE is_active = TRUE
        ORDER BY id
        LIMIT 3
    `);

    assert.equal(titles.length, 3);

    const [first, second, third] = titles.map(
        (title) => title.id
    );

    const insertPending = `
        INSERT INTO series_provider_mappings (
            title_id,
            provider_id
        )
        VALUES ($1, $2)
        RETURNING *
    `;

    const insertMatched = `
        INSERT INTO series_provider_mappings (
            title_id,
            provider_id,
            external_id,
            match_status,
            match_method,
            match_evidence,
            matched_at
        )
        VALUES (
            $1, $2, $3,
            'matched',
            'manual',
            '{"verified": true}'::JSONB,
            NOW()
        )
        RETURNING *
    `;

    let mappingId;

    await check("Pending mapping insertion", async () => {
        const { rows } = await client.query(
            insertPending,
            [first, tmdb]
        );

        mappingId = rows[0].id;

        assert.equal(rows[0].match_status, "pending");
        assert.equal(rows[0].external_id, null);
        assert.equal(rows[0].revision, "0");
        assert.equal(rows[0].review_required, false);
    });

    await check("Duplicate title-provider mapping rejected", async () => {
        await expectError(
            insertPending,
            [first, tmdb],
            "23505",
            "series_provider_mappings_title_provider_key"
        );
    });

    await check("Unknown title rejected", async () => {
        await expectError(
            insertPending,
            [-1, tmdb],
            "23503"
        );
    });

    await check("Unknown provider rejected", async () => {
        await expectError(
            insertPending,
            [first, -1],
            "23503"
        );
    });

    await check("Second pending mapping allowed", async () => {
        const { rows } = await client.query(
            insertPending,
            [second, tmdb]
        );

        assert.equal(rows[0].external_id, null);
    });

    const invalidIds = [
        "",
        " ",
        "123 456",
        "123\t456",
        "123\n456",
        "123\u007f",
        "a".repeat(129),
    ];

    for (const externalId of invalidIds) {
        await check(
            `Invalid external ID: ${JSON.stringify(externalId)}`,
            async () => {
                await expectError(
                    insertMatched,
                    [third, tmdb, externalId],
                    "23514",
                    "series_provider_mappings_external_id_check"
                );
            }
        );
    }

    await check("Valid confirmed mapping", async () => {
        const { rows } = await client.query(`
            UPDATE series_provider_mappings
            SET
                external_id = '12345',
                match_status = 'matched',
                match_method = 'automatic',
                match_evidence = '{"verified": true}',
                last_match_status = 'matched',
                last_match_evidence = '{"verified": true}',
                candidate_count = 1,
                last_match_attempt_at = NOW(),
                matched_at = NOW(),
                updated_at = NOW(),
                revision = revision + 1
            WHERE id = $1
            RETURNING *
        `, [mappingId]);

        assert.equal(rows[0].external_id, "12345");
        assert.equal(rows[0].match_status, "matched");
        assert.equal(rows[0].revision, "1");
    });

    await check("Duplicate provider external ID rejected", async () => {
        await expectError(
            insertMatched,
            [third, tmdb, "12345"],
            "23505",
            "series_provider_mappings_external_key"
        );
    });

    await check("Same external ID allowed for another provider", async () => {
        const { rows } = await client.query(
            insertMatched,
            [first, qaProvider, "12345"]
        );

        assert.equal(rows[0].external_id, "12345");
        assert.equal(rows[0].provider_id, qaProvider);
    });

    await check("Leading zeros preserved", async () => {
        const { rows } = await client.query(
            insertMatched,
            [second, qaProvider, "0012345"]
        );

        assert.equal(rows[0].external_id, "0012345");
    });

    const invalidUpdates = [
        [
            "Unknown matching status",
            "match_status = 'unknown'",
            null,
        ],
        [
            "Unknown matching method",
            "match_method = 'unknown'",
            "series_provider_mappings_method_check",
        ],
        [
            "Confirmed mapping without external ID",
            "external_id = NULL",
            "series_provider_mappings_confirmed_state_check",
        ],
        [
            "Confirmed mapping without evidence",
            "match_evidence = '{}'::JSONB",
            "series_provider_mappings_confirmed_state_check",
        ],
        [
            "Confirmed mapping without timestamp",
            "matched_at = NULL",
            "series_provider_mappings_confirmed_state_check",
        ],
        [
            "Invalid evidence type",
            "match_evidence = '[]'::JSONB",
            "series_provider_mappings_evidence_check",
        ],
        [
            "Oversized evidence",
            "match_evidence = JSONB_BUILD_OBJECT('data', REPEAT('a', 32768))",
            "series_provider_mappings_evidence_size_check",
        ],
        [
            "Negative revision",
            "revision = -1",
            "series_provider_mappings_revision_check",
        ],
        [
            "Invalid matched candidate count",
            "candidate_count = 2",
            "series_provider_mappings_candidate_count_check",
        ],
        [
            "Missing evaluation timestamp",
            "last_match_attempt_at = NULL",
            "series_provider_mappings_evaluation_check",
        ],
        [
            "Invalid review flag",
            "review_required = TRUE",
            "series_provider_mappings_review_check",
        ],
        [
            "Invalid mapping timestamps",
            "updated_at = created_at - INTERVAL '1 second'",
            "series_provider_mappings_timestamps_check",
        ],
    ];

    for (const [name, assignment, constraint] of invalidUpdates) {
        await check(name, async () => {
            await expectError(
                `UPDATE series_provider_mappings
                 SET ${assignment}
                 WHERE id = $1`,
                [mappingId],
                "23514",
                constraint
            );
        });
    }

    await check("Mapping title identity protected", async () => {
        await expectError(
            `UPDATE series_provider_mappings
             SET title_id = $1
             WHERE id = $2`,
            [third, mappingId],
            "23514"
        );
    });

    await check("Mapping provider identity protected", async () => {
        await expectError(
            `UPDATE series_provider_mappings
             SET provider_id = $1
             WHERE id = $2`,
            [qaProvider, mappingId],
            "23514"
        );
    });

    await check("Ambiguous evaluation preserves confirmed identity", async () => {
        const { rows } = await client.query(`
            UPDATE series_provider_mappings
            SET
                last_match_status = 'ambiguous',
                last_match_evidence = '{"conflict": true}',
                candidate_count = 2,
                last_match_attempt_at = NOW(),
                review_required = TRUE,
                revision = revision + 1,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
        `, [mappingId]);

        assert.equal(rows[0].external_id, "12345");
        assert.equal(rows[0].match_status, "matched");
        assert.equal(rows[0].last_match_status, "ambiguous");
        assert.equal(rows[0].review_required, true);
    });

    await check("Manual confirmation resolves review", async () => {
        const { rows } = await client.query(`
            UPDATE series_provider_mappings
            SET
                match_method = 'manual',
                match_evidence = '{"manual_review": true}',
                matched_at = NOW(),
                review_required = FALSE,
                revision = revision + 1,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
        `, [mappingId]);

        assert.equal(rows[0].external_id, "12345");
        assert.equal(rows[0].match_method, "manual");
        assert.equal(rows[0].review_required, false);
        assert.equal(rows[0].last_match_status, "ambiguous");
    });

    await check("Referenced provider cannot be deleted", async () => {
        await expectError(
            "DELETE FROM metadata_providers WHERE id = $1",
            [tmdb],
            "23503"
        );
    });
}
