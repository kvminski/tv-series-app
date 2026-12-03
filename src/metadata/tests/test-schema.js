import { testIntegrity } from "./integrity.js";
import { testSynchronization } from "./synchronization.js";
import { testArtwork } from "./artwork.js";
import { testEpisodeMappings } from "./episode-mappings.js";
import { testSeasonsEpisodes } from "./seasons-episodes.js";
import { testSeries } from "./series.js";
import { testMappings } from "./mappings.js";

import assert from "node:assert/strict";
import pool from "../../db.js";

import {
    withTestDatabase,
    createTestRunner,
} from "./database.js";

async function runTests() {
    await withTestDatabase(async (client) => {
        const {
            check,
            expectError,
            finish,
        } = createTestRunner(client);

        await check("TMDB provider exists", async () => {
            const { rows } = await client.query(`
                SELECT id, code, name, is_enabled
                FROM metadata_providers
                WHERE code = 'tmdb'
            `);

            assert.equal(rows.length, 1);
            assert.equal(rows[0].code, "tmdb");
            assert.equal(
                rows[0].name,
                "The Movie Database"
            );
            assert.equal(rows[0].is_enabled, true);
        });

        await check("Valid provider insertion", async () => {
            const { rows } = await client.query(`
                INSERT INTO metadata_providers (
                    code,
                    name
                )
                VALUES ('qa_provider', 'QA Provider')
                RETURNING *
            `);

            assert.equal(rows.length, 1);
            assert.equal(rows[0].code, "qa_provider");
            assert.equal(rows[0].is_enabled, true);
        });

        await check("Duplicate provider rejected", async () => {
            await expectError(
                `INSERT INTO metadata_providers (code, name)
                 VALUES ($1, $2)`,
                ["tmdb", "Duplicate TMDB"],
                "23505"
            );
        });

        const invalidCodes = [
            "",
            "TMDB",
            "1provider",
            "provider name",
            "provider-name",
            "provider/name",
            "provider.name",
            "a".repeat(33),
        ];

        for (const code of invalidCodes) {
            await check(
                `Invalid provider code: ${JSON.stringify(code)}`,
                async () => {
                    await expectError(
                        `INSERT INTO metadata_providers (
                            code,
                            name
                        )
                        VALUES ($1, $2)`,
                        [code, "Invalid Provider"],
                        "23514",
                        "metadata_providers_code_check"
                    );
                }
            );
        }

        const invalidNames = [
            "",
            " ",
            "\t",
            " Leading space",
            "Trailing space ",
            "a".repeat(129),
        ];

        for (const name of invalidNames) {
            await check(
                `Invalid provider name: ${JSON.stringify(name)}`,
                async () => {
                    await expectError(
                        `INSERT INTO metadata_providers (
                            code,
                            name
                        )
                        VALUES ($1, $2)`,
                        ["invalid_name_provider", name],
                        "23514",
                        "metadata_providers_name_check"
                    );
                }
            );
        }

        await check("Null provider code rejected", async () => {
            await expectError(
                `INSERT INTO metadata_providers (code, name)
                 VALUES (NULL, 'Invalid Provider')`,
                [],
                "23502"
            );
        });

        await check("Null provider name rejected", async () => {
            await expectError(
                `INSERT INTO metadata_providers (code, name)
                 VALUES ('null_name_provider', NULL)`,
                [],
                "23502"
            );
        });

        await check("Provider identity is protected", async () => {
            await expectError(
                `UPDATE metadata_providers
                 SET code = 'changed_tmdb'
                 WHERE code = 'tmdb'`,
                [],
                "23514"
            );
        });

        await check("Invalid timestamps rejected", async () => {
            await expectError(
                `UPDATE metadata_providers
                 SET updated_at = created_at - INTERVAL '1 second'
                 WHERE code = 'tmdb'`,
                [],
                "23514",
                "metadata_providers_timestamps_check"
            );
        });

        await check("Provider can be disabled", async () => {
            const { rows } = await client.query(`
                UPDATE metadata_providers
                SET is_enabled = FALSE
                WHERE code = 'qa_provider'
                RETURNING is_enabled
            `);

            assert.equal(rows.length, 1);
            assert.equal(rows[0].is_enabled, false);
        });

        await testMappings(client, { check, expectError });

        await testSeries(client, { check, expectError });

        await testSeasonsEpisodes(client, { check, expectError });

        await testEpisodeMappings(client, { check, expectError });

        await testArtwork(client, { check, expectError });

        await testSynchronization(client, { check, expectError });

        await testIntegrity(client, { check, expectError });

        finish();
    });
}

try {
    await runTests();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
} finally {
    await pool.end();
}
