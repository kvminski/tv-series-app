
import assert from "node:assert/strict";

export async function testArtwork(client, runner) {
    const { check, expectError } = runner;

    const { rows: providers } = await client.query(`
        SELECT id, code
        FROM metadata_providers
        WHERE code IN ('tmdb', 'qa_provider')
    `);

    const tmdb = providers.find(
        (row) => row.code === "tmdb"
    ).id;

    const qaProvider = providers.find(
        (row) => row.code === "qa_provider"
    ).id;

    const { rows: [series] } = await client.query(`
        SELECT mapping_id
        FROM series_metadata
        ORDER BY mapping_id
        LIMIT 1
    `);

    const { rows: [season] } = await client.query(`
        SELECT id
        FROM season_metadata
        WHERE mapping_id = $1
        ORDER BY id
        LIMIT 1
    `, [series.mapping_id]);

    const { rows: [episode] } = await client.query(`
        SELECT id
        FROM episode_metadata
        WHERE season_id = $1
        ORDER BY id
        LIMIT 1
    `, [season.id]);

    const hash = "a".repeat(64);
    const secondHash = "b".repeat(64);

    const storagePath = (provider, contentHash, ext = "webp") =>
        `${provider}/${contentHash.slice(0, 2)}/${contentHash}.${ext}`;

    const insertFile = `
        INSERT INTO artwork_files (
            provider_id,
            content_hash,
            storage_path,
            mime_type,
            size_bytes,
            width,
            height
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
    `;

    const validFile = [
        tmdb,
        hash,
        storagePath("tmdb", hash),
        "image/webp",
        25000,
        342,
        513,
    ];

    let fileId;
    let foreignFileId;
    let referenceId;

    await check("Valid artwork file insertion", async () => {
        const { rows } = await client.query(
            insertFile,
            validFile
        );

        fileId = rows[0].id;

        assert.equal(rows[0].content_hash, hash);
        assert.equal(rows[0].size_bytes, "25000");
        assert.equal(rows[0].mime_type, "image/webp");
    });

    await check("Duplicate artwork hash rejected", async () => {
        await expectError(
            insertFile,
            validFile,
            "23505"
        );
    });

    await check("Same hash allowed for another provider", async () => {
        const { rows } = await client.query(
            insertFile,
            [
                qaProvider,
                hash,
                storagePath("qa_provider", hash),
                "image/webp",
                25000,
                342,
                513,
            ]
        );

        foreignFileId = rows[0].id;

        assert.notEqual(foreignFileId, fileId);
    });

    const invalidFiles = [
        ["Invalid content hash", 1, "invalid"],
        ["Absolute storage path", 2, "/tmp/image.webp"],
        ["Storage path traversal", 2, "../image.webp"],
        ["Incorrect hash directory", 2, `tmdb/cc/${secondHash}.webp`],
        ["Incorrect filename hash", 2, storagePath("tmdb", hash)],
        ["Incorrect provider namespace", 2, storagePath("qa_provider", secondHash)],
        ["Unsupported MIME type", 3, "image/gif"],
        ["MIME and extension mismatch", 3, "image/png"],
        ["Zero file size", 4, 0],
        ["Negative file size", 4, -1],
        ["Oversized artwork file", 4, 5242881],
        ["Zero image width", 5, 0],
        ["Negative image height", 6, -1],
        ["Excessive image width", 5, 10001],
        ["Excessive image height", 6, 10001],
    ];

    for (const [name, index, value] of invalidFiles) {
        await check(name, async () => {
            const params = [
                tmdb,
                secondHash,
                storagePath("tmdb", secondHash),
                "image/webp",
                25000,
                342,
                513,
            ];

            params[index] = value;

            await expectError(
                insertFile,
                params,
                "23514"
            );
        });
    }

    for (const [mime, ext] of [
        ["image/jpeg", "jpg"],
        ["image/png", "png"],
    ]) {
        await check(`Supported artwork format: ${mime}`, async () => {
            const contentHash = (
                ext === "jpg" ? "c" : "d"
            ).repeat(64);

            const { rows } = await client.query(
                insertFile,
                [
                    tmdb,
                    contentHash,
                    storagePath("tmdb", contentHash, ext),
                    mime,
                    10000,
                    342,
                    513,
                ]
            );

            assert.equal(rows[0].mime_type, mime);
        });
    }

    await check("Artwork file identity protected", async () => {
        await expectError(
            `UPDATE artwork_files
             SET size_bytes = 30000
             WHERE id = $1`,
            [fileId],
            "23514"
        );
    });

    await check("Invalid artwork verification timestamp rejected", async () => {
        await expectError(
            `UPDATE artwork_files
             SET last_verified_at =
                 downloaded_at - INTERVAL '1 second'
             WHERE id = $1`,
            [fileId],
            "23514"
        );
    });

    const insertReference = `
        INSERT INTO artwork_references (
            series_mapping_id,
            season_id,
            episode_id,
            artwork_type,
            provider_path,
            variant
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
    `;

    const poster = [
        series.mapping_id,
        null,
        null,
        "series_poster",
        "/qa_poster.jpg",
        "w342",
    ];

    await check("Pending artwork reference allowed", async () => {
        const { rows } = await client.query(
            insertReference,
            poster
        );

        referenceId = rows[0].id;

        assert.equal(rows[0].artwork_file_id, null);
        assert.equal(rows[0].stored_provider_path, null);
        assert.equal(rows[0].stored_variant, null);
    });

    await check("Duplicate series poster rejected", async () => {
        await expectError(
            insertReference,
            poster,
            "23505"
        );
    });

    const validReferences = [
        [
            "Series backdrop",
            [series.mapping_id, null, null,
                "series_backdrop", "/backdrop.jpg", "w780"],
        ],
        [
            "Season poster",
            [null, season.id, null,
                "season_poster", "/season.jpg", "w185"],
        ],
        [
            "Episode still",
            [null, null, episode.id,
                "episode_still", "/still.jpg", "w300"],
        ],
    ];

    for (const [name, params] of validReferences) {
        await check(`Valid ${name} reference`, async () => {
            const { rows } = await client.query(
                insertReference,
                params
            );

            assert.equal(rows[0].artwork_type, params[3]);
        });

        await check(`Duplicate ${name} rejected`, async () => {
            await expectError(
                insertReference,
                params,
                "23505"
            );
        });
    }

    const invalidReferences = [
        [
            "Artwork without owner",
            [null, null, null, "series_poster"],
        ],
        [
            "Artwork with multiple owners",
            [series.mapping_id, season.id, null, "series_poster"],
        ],
        [
            "Incorrect artwork type for series",
            [series.mapping_id, null, null, "episode_still"],
        ],
        [
            "Incorrect artwork type for season",
            [null, season.id, null, "series_poster"],
        ],
        [
            "Incorrect artwork type for episode",
            [null, null, episode.id, "season_poster"],
        ],
        [
            "Unknown artwork type",
            [series.mapping_id, null, null, "unknown"],
        ],
    ];

    for (const [name, params] of invalidReferences) {
        await check(name, async () => {
            await expectError(
                insertReference,
                [...params, "/test.jpg", "w342"],
                "23514"
            );
        });
    }

    const invalidPaths = [
        "",
        "poster.jpg",
        "/../poster.jpg",
        "/folder/poster.jpg",
        "/poster.gif",
        "/poster.jpg?token=test",
        "https://example.com/poster.jpg",
    ];

    for (const path of invalidPaths) {
        await check(
            `Invalid provider path: ${JSON.stringify(path)}`,
            async () => {
                await expectError(
                    `UPDATE artwork_references
                     SET provider_path = $1
                     WHERE id = $2`,
                    [path, referenceId],
                    "23514",
                    "artwork_references_provider_path_check"
                );
            }
        );
    }

    for (const variant of ["", "../original", "a".repeat(33)]) {
        await check(
            `Invalid artwork variant: ${JSON.stringify(variant)}`,
            async () => {
                await expectError(
                    `UPDATE artwork_references
                     SET variant = $1
                     WHERE id = $2`,
                    [variant, referenceId],
                    "23514"
                );
            }
        );
    }

    await check("Incomplete stored artwork state rejected", async () => {
        await expectError(
            `UPDATE artwork_references
             SET artwork_file_id = $1
             WHERE id = $2`,
            [fileId, referenceId],
            "23514"
        );
    });

    await check("Cross-provider artwork rejected", async () => {
        await expectError(
            `UPDATE artwork_references
             SET
                 artwork_file_id = $1,
                 stored_provider_path = provider_path,
                 stored_variant = variant
             WHERE id = $2`,
            [foreignFileId, referenceId],
            "23514"
        );
    });

    await check("Downloaded artwork linked successfully", async () => {
        const { rows } = await client.query(`
            UPDATE artwork_references
            SET
                artwork_file_id = $1,
                stored_provider_path = provider_path,
                stored_variant = variant,
                last_checked_at = NOW()
            WHERE id = $2
            RETURNING *
        `, [fileId, referenceId]);

        assert.equal(rows[0].artwork_file_id, fileId);
        assert.equal(rows[0].stored_provider_path, "/qa_poster.jpg");
        assert.equal(rows[0].stored_variant, "w342");
    });

    await check("Changed artwork path preserves previous file", async () => {
        const { rows } = await client.query(`
            UPDATE artwork_references
            SET provider_path = '/new_poster.jpg'
            WHERE id = $1
            RETURNING *
        `, [referenceId]);

        assert.equal(rows[0].provider_path, "/new_poster.jpg");
        assert.equal(rows[0].stored_provider_path, "/qa_poster.jpg");
        assert.equal(rows[0].artwork_file_id, fileId);
    });

    await check("Physical artwork shared across references", async () => {
        await client.query(`
            UPDATE artwork_references
            SET
                artwork_file_id = $1,
                stored_provider_path = provider_path,
                stored_variant = variant
            WHERE series_mapping_id = $2
              AND artwork_type = 'series_backdrop'
        `, [fileId, series.mapping_id]);

        const { rows } = await client.query(`
            SELECT COUNT(*)::INTEGER AS count
            FROM artwork_references
            WHERE artwork_file_id = $1
        `, [fileId]);

        assert.equal(rows[0].count, 2);
    });

    await check("Referenced artwork file cannot be deleted", async () => {
        await expectError(
            "DELETE FROM artwork_files WHERE id = $1",
            [fileId],
            "23503"
        );
    });

    await check("Invalid artwork reference timestamps rejected", async () => {
        await expectError(
            `UPDATE artwork_references
             SET updated_at = created_at - INTERVAL '1 second'
             WHERE id = $1`,
            [referenceId],
            "23514"
        );
    });

    await check("Unreferenced artwork file can be deleted", async () => {
        const result = await client.query(
            "DELETE FROM artwork_files WHERE id = $1",
            [foreignFileId]
        );

        assert.equal(result.rowCount, 1);
    });
}
