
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

    const repeated = await run();

    assert.equal(repeated.run.status, "completed");
    assert.equal(repeated.run.unchanged_count, 2);
    pass("Repeated synchronization is idempotent");

    assert.equal(repeated.requests.requests, 2);
    pass("Confirmed mapping reused without API request");

    overview = "Updated test overview";

    const updated = await run();

    assert.equal(updated.run.updated_count, 1);
    assert.equal(updated.run.unchanged_count, 1);
    pass("Changed metadata detected");

    const changed = await repositories.series
        .getSeriesMetadata(client, mapping.id);

    assert.equal(changed.overview, overview);
    pass("Updated metadata persisted");

    mode = "not_found";

    const partial = await run();

    assert.equal(partial.run.status, "partial");
    assert.equal(partial.run.failed_count, 1);
    assert.equal(partial.failures.length, 1);
    pass("Missing resource produces partial run");

    const preserved = await repositories.series
        .getSeriesMetadata(client, mapping.id);

    assert.equal(preserved.overview, overview);
    pass("Failed request preserves existing metadata");

    mode = "forbidden";

    await assert.rejects(
        run(),
        error => error.code === "FORBIDDEN"
    );
    pass("Critical provider error stops synchronization");

    const { rows: [failed] } = await client.query(`
        SELECT *
        FROM metadata_sync_runs
        ORDER BY id DESC
        LIMIT 1
    `);

    assert.equal(failed.status, "failed");
    assert.equal(failed.error_code, "FORBIDDEN");
    pass("Critical failure recorded");

    const { rows: [active] } = await client.query(`
        SELECT COUNT(*)::int AS count
        FROM metadata_sync_runs
        WHERE status = 'running'
    `);

    assert.equal(active.count, 0);
    pass("No unfinished synchronization runs");

    mode = "normal";

    const recovered = await run();

    assert.equal(recovered.run.status, "completed");
    pass("Synchronization works after failure");

    assert.ok(requests > 0);
    pass("Simulated provider exercised");


    const missingProvider = {
        name: "tmdb",

        async findByImdbId() {
            return [];
        },

        async getSeriesDetails() {
            throw new Error("Unexpected metadata request");
        },

        async getSeasonDetails() {
            throw new Error("Unexpected season request");
        },
    };

    const missing = await runMetadataSynchronization(
        {
            limit: 2,
            dryRun: false,
            confirmed: true,
        },
        {
            database,
            provider: {
                ...missingProvider,

                async getSeriesDetails() {
                    throw new TmdbError("Missing resource", {
                        code: "NOT_FOUND",
                        statusCode: 404,
                    });
                },
            },
            env: {
                METADATA_SYNC_ENABLED: "true",
            },
        }
    );

    assert.equal(missing.run.status, "partial");
    pass("Recoverable failure produces partial run");

    assert.equal(missing.failures.length, 1);
    assert.equal(missing.results.length, 1);
    pass("Synchronization continues after missing resource");

    assert.equal(missing.results[0].matching.status, "not_found");
    pass("Missing mapping recorded");

    assert.equal(missing.results[0].metadata.outcome, "skipped");
    pass("Unmatched series metadata skipped");

    assert.equal(missing.run.processed_count, 4);
    assert.equal(missing.run.skipped_count, 2);
    assert.equal(missing.run.failed_count, 1);
    pass("Mixed synchronization outcomes counted correctly");



    await client.query("ROLLBACK");

    assert.equal(
        await repositories.series.getSeriesMetadata(
            client, mapping.id
        ),
        null
    );

    pass("Test metadata removed by rollback");

    console.log(`All ${passed} checks passed`);
} finally {
    try {
        await client.query("ROLLBACK");
    } finally {
        client.release(true);
        await pool.end();
    }
}
