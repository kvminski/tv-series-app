import { verifyMetadataApi } from "../../api/tests/database-integration.js";
import { persistDownloadedArtwork } from "../artwork/synchronization/persistence.js";
import { createArtworkSyncConfig } from "../artwork/synchronization/config.js";
import { prepareArtworkSynchronization } from "../artwork/synchronization/index.js";

import { downloadArtwork } from "../artwork/client.js";


import { mkdtemp, rm, mkdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    runArtworkSynchronization
} from "../artwork/synchronization/index.js";


import assert from "node:assert/strict";
import pool from "../../db.js";

import {
    runMetadataSynchronization,
} from "../synchronization/index.js";

import {
    repositories,
} from "../persistence/index.js";

import {
    TmdbError,
} from "../providers/tmdb/errors.js";

const directory = await mkdtemp(join(tmpdir(), "watchlist-artwork-e2e-"));
const client = await pool.connect();

let passed = 0;
let requests = 0;
let mode = "normal";
let overview = "Initial test overview";

function pass(message) {
    passed++;
    console.log(`PASS: ${message}`);
}

const database = {
    async connect() {
        return {
            async query(sql, params) {
                if (
                    sql === "BEGIN" ||
                    sql.startsWith("BEGIN ISOLATION LEVEL")
                ) {
                    return client.query("SAVEPOINT sync_e2e");
                }

                if (sql === "COMMIT") {
                    return client.query(
                        "RELEASE SAVEPOINT sync_e2e"
                    );
                }

                if (sql === "ROLLBACK") {
                    await client.query(
                        "ROLLBACK TO SAVEPOINT sync_e2e"
                    );

                    return client.query(
                        "RELEASE SAVEPOINT sync_e2e"
                    );
                }

                return client.query(sql, params);
            },

            release() {},
        };
    },
};

try {
    const { rows: [db] } = await client.query(
        "SELECT current_database() AS name"
    );

    assert.equal(db.name, "watchlist_sync_test");

    await client.query("BEGIN");

    const dryRun = await runMetadataSynchronization(
        { limit: 1 },
        { database }
    );

    const target = dryRun.catalogue.targets[0];
    const source = target.source;

    assert.equal(dryRun.dryRun, true);
    pass("Dry run prepared");

    const season = {
        provider: "tmdb",
        providerId: 900002,
        seriesProviderId: 900001,
        seasonNumber: 1,
        name: "Season 1",
        overview: "Test season",
        airDate: null,
        episodeCount: 1,
        posterPath: "/test-season.jpg",
    };

    const episode = {
        provider: "tmdb",
        providerId: 900003,
        seriesProviderId: 900001,
        seasonProviderId: 900002,
        seasonNumber: 1,
        episodeNumber: 1,
        name: "Episode 1",
        overview: "Test episode",
        airDate: null,
        runtimeMinutes: 45,
        stillPath: "/test-still.jpg",
    };

    const provider = {
        name: "tmdb",

        async findByImdbId(imdbId) {
            requests++;

            assert.equal(imdbId, source.imdbId);

            if (mode === "missing") {
                return [];
            }

            return [{
                provider: "tmdb",
                providerId: 900001,
                name: source.primaryTitle,
                originalName: source.originalTitle,
                firstAirDate: `${source.startYear}-01-01`,
            }];
        },

        async getSeriesDetails(id) {
            requests++;

            assert.equal(id, 900001);

            if (mode === "not_found") {
                throw new TmdbError("Simulated missing resource", {
                    code: "NOT_FOUND",
                    statusCode: 404,
                });
            }

            if (mode === "forbidden") {
                throw new TmdbError("Simulated forbidden request", {
                    code: "FORBIDDEN",
                    statusCode: 403,
                });
            }

            return {
                series: {
                    provider: "tmdb",
                    providerId: 900001,
                    name: source.primaryTitle,
                    originalName: source.originalTitle,
                    overview,
                    originalLanguage: "en",
                    originCountries: ["US"],
                    productionCountries: ["US"],
                    spokenLanguages: ["en"],
                    firstAirDate: `${source.startYear}-01-01`,
                    lastAirDate: null,
                    status: "Ended",
                    type: "Scripted",
                    inProduction: false,
                    seasonCount: 1,
                    episodeCount: 1,
                    genres: [],
                    networks: [],
                    creators: [],
                    averageRating: 8.5,
                    numVotes: 1000,
                    posterPath: "/test-poster.jpg",
                    backdropPath: "/test-backdrop.jpg",
                },

                seasons: [season],
            };
        },

        async getSeasonDetails(id, number) {
            requests++;

            assert.equal(id, 900001);
            assert.equal(number, 1);

            return {
                season,
                episodes: [episode],
            };
        },
    };

    const run = (options = {}) =>
        runMetadataSynchronization(
            {
                limit: 1,
                dryRun: false,
                confirmed: true,
                ...options,
            },
            {
                database,
                provider,
                env: {
                    METADATA_SYNC_ENABLED: "true",
                },
            }
        );

    const first = await run();

    assert.equal(first.run.status, "completed");
    pass("First synchronization completed");

    assert.equal(first.run.updated_count, 2);
    pass("Matching and metadata recorded");

    assert.equal(first.requests.requests, 3);
    pass("Initial API request count correct");

    const mapping = await repositories.mappings
        .ensureMappingByImdbId(
            client,
            source.imdbId,
            "tmdb"
        );

    assert.equal(mapping.external_id, "900001");
    pass("Provider identity persisted");

    const stored = await repositories.series
        .getSeriesMetadata(client, mapping.id);

    assert.equal(stored.overview, overview);
    assert.equal(Number(stored.average_rating), 8.5);
    pass("Metadata and rating persisted");

    const seasons = await repositories.seasons
        .listSeasonMetadata(client, mapping.id);

    assert.equal(seasons.length, 1);

    const episodes = await repositories.episodes
        .listEpisodeMetadata(client, seasons[0].id);

    assert.equal(episodes.length, 1);
    pass("Season and episode persisted");

    const artwork = await repositories.artwork
        .listArtworkReferences(client, mapping.id);

    assert.equal(artwork.length, 4);
    pass("Artwork references persisted");


    const buffer = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64"
    );

    let artworkRequests = 0;
    let responseStatus = 200;

    const env = {
        METADATA_SYNC_ENABLED: "true",
        ARTWORK_STORAGE_DIR: directory,
    };

    const downloadOptions = {
        download(url, options) {
            return downloadArtwork(url, {
                ...options,
                fetchImpl: mockFetch,
            });
        },
    };

    async function mockFetch() {
            artworkRequests++;

            if (responseStatus !== 200) {
                return new Response(null, {
                    status: responseStatus,
                });
            }

            return new Response(buffer, {
                status: 200,
                headers: {
                    "content-type": "image/webp",
                    "content-length": String(buffer.length),
                },
            });
    }

    const runArtwork = (options = {}) =>
        runArtworkSynchronization({
            limit: 1,
            dryRun: false,
            confirmed: true,
            ...options,
        }, {
            database,
            env,
            downloadOptions,
        });

    const preview = await runArtwork({
        dryRun: true,
        confirmed: false,
    });

    assert.equal(preview.verification.pending, 4);
    assert.equal(preview.plan.plannedRequests, 4);
    assert.equal(artworkRequests, 0);
    pass("Artwork dry run performs no downloads");

    const initial = await runArtwork();

    assert.equal(initial.run.status, "completed");
    assert.equal(initial.run.updated_count, 1);
    pass("First artwork synchronization completed");

    assert.equal(initial.requests.requests, 4);
    assert.equal(artworkRequests, 4);
    pass("Initial request count correct");

    assert.equal(initial.storage.createdFiles, 1);
    assert.equal(initial.storage.reusedFiles, 3);
    pass("Identical image content deduplicated");

    assert.equal(initial.storage.attachedReferences, 4);
    pass("All artwork references attached");

    assert.equal(Number(initial.run.downloaded_bytes), buffer.length * 4);
    assert.equal(initial.run.artwork_request_count, 4);
    pass("Download counters persisted");

    const references = await repositories.artwork
        .listArtworkReferences(client, mapping.id);

    assert.equal(references.length, 4);
    assert.ok(references.every(ref => ref.artwork_file_id));
    assert.equal(
        new Set(references.map(ref => ref.artwork_file_id)).size,
        1
    );
    pass("Database references share one physical file");


    passed += await verifyMetadataApi({
        client,
        imdbId: source.imdbId,
        directory,
        buffer,
    });

    const path = join(directory, references[0].storage_path);

    const repeated = await runArtwork();

    assert.equal(repeated.run.status, "completed");
    assert.equal(repeated.run.unchanged_count, 1);
    assert.equal(repeated.verification.valid, 4);
    assert.equal(repeated.requests.requests, 0);
    pass("Repeated synchronization avoids downloads");

    await unlink(path);

    const restored = await runArtwork();

    assert.equal(restored.verification.missing, 4);
    assert.equal(restored.storage.createdFiles, 1);
    assert.equal(restored.run.status, "completed");
    pass("Missing artwork restored");

    const corrupted = Buffer.from(buffer);
    corrupted[corrupted.length - 1] ^= 1;

    await writeFile(path, corrupted);

    const repaired = await runArtwork();

    assert.equal(repaired.verification.corrupted, 4);
    assert.equal(repaired.storage.repairedFiles, 1);
    assert.equal(repaired.run.status, "completed");
    pass("Corrupted artwork repaired");

    const forced = await runArtwork({ force: true });

    assert.equal(forced.verification.forced, 4);
    assert.equal(forced.requests.requests, 4);
    assert.equal(forced.storage.createdFiles, 0);
    pass("Forced synchronization reuses identical files");

    responseStatus = 404;

    const partial = await runArtwork({ force: true });

    assert.equal(partial.run.status, "partial");
    assert.equal(partial.storage.failedTasks, 4);
    assert.equal(partial.run.failed_count, 1);
    pass("Missing remote artwork produces partial run");

    responseStatus = 403;

    await assert.rejects(
        runArtwork({ force: true })
    );

    const { rows: [failed] } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        ORDER BY id DESC
        LIMIT 1
    `);

    assert.equal(failed.status, "failed");
    pass("Critical download failure recorded");

    const preserved = await repositories.artwork
        .listArtworkReferences(client, mapping.id);

    assert.deepEqual(
        preserved.map(ref => ref.artwork_file_id),
        references.map(ref => ref.artwork_file_id)
    );
    pass("Failed downloads preserve artwork references");

    responseStatus = 200;

    const final = await runArtwork();

    assert.equal(final.run.status, "completed");
    assert.equal(final.verification.valid, 4);
    assert.equal(final.requests.requests, 0);
    pass("Synchronization works after failure");

    const artworkConfig = createArtworkSyncConfig({
        limit: 1,
        dryRun: false,
        confirmed: true
    }, env);

    const beforeChange = await repositories.artwork
        .listArtworkReferences(client, mapping.id);

    const poster = beforeChange.find(
        ref => ref.artwork_type === "series_poster"
    );

    assert.ok(poster);

    await client.query(`
        UPDATE artwork_references
        SET provider_path = $1
        WHERE id = $2
    `, ["/updated-poster.png", poster.id]);

    const changedPreview = await runArtwork({
        dryRun: true,
        confirmed: false
    });

    assert.equal(changedPreview.verification.outdated, 1);
    assert.equal(changedPreview.plan.plannedRequests, 1);
    pass("Changed artwork path detected");

    const prepared = await prepareArtworkSynchronization(
        database,
        artworkConfig
    );

    const task = prepared.plan.tasks[0];

    const invalidTask = {
        ...task,
        references: [
            ...task.references,
            {
                ...task.references[0],
                id: "9223372036854775807"
            }
        ]
    };

    await assert.rejects(
        persistDownloadedArtwork(invalidTask, {
            url: task.url,
            buffer,
            contentType: "image/png",
            sizeBytes: buffer.length
        }, artworkConfig, { database })
    );

    const afterRollback = await repositories.artwork
        .listArtworkReferences(client, mapping.id);

    const rolledBackPoster = afterRollback.find(
        ref => ref.id === poster.id
    );

    assert.equal(rolledBackPoster.needs_download, true);
    assert.equal(
        rolledBackPoster.artwork_file_id,
        poster.artwork_file_id
    );

    pass("Failed attachment transaction rolled back");

    const changed = await runArtwork();

    assert.equal(changed.run.status, "completed");
    assert.equal(changed.requests.requests, 1);
    assert.equal(changed.storage.attachedReferences, 1);
    assert.equal(changed.storage.reusedFiles, 1);

    pass("Changed artwork synchronized incrementally");

    const afterChange = await runArtwork();

    assert.equal(afterChange.verification.valid, 4);
    assert.equal(afterChange.requests.requests, 0);

    pass("Updated artwork requires no further downloads");

    const { rows: [active] } = await client.query(`
        SELECT COUNT(*)::int AS count
        FROM metadata_sync_runs
        WHERE status = 'running'
    `);

    assert.equal(active.count, 0);
    pass("No unfinished synchronization runs");

    await client.query("ROLLBACK");

    assert.equal(
        await repositories.series.getSeriesMetadata(
            client,
            mapping.id
        ),
        null
    );

    pass("Test metadata rolled back");

    console.log(`All ${passed} checks passed`);
} finally {
    try {
        await client.query("ROLLBACK");
    } finally {
        client.release(true);

        try {
            await pool.end();
        } finally {
            await rm(directory, {
                recursive: true,
                force: true,
            });
        }
    }
}
