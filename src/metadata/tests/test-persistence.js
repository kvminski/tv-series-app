
import assert from "node:assert/strict";
import pool from "../../db.js";

import {
    persistSeriesSnapshot,
    repositories,
} from "../persistence/index.js";

const client = await pool.connect();

let passed = 0;

function pass(message) {
    passed++;
    console.log(`PASS: ${message}`);
}

// Keep all test writes inside the outer test transaction.
const database = {
    async connect() {
        return {
            async query(sql, params) {
                if (sql === "BEGIN") {
                    return client.query("SAVEPOINT snapshot_test");
                }

                if (sql === "COMMIT") {
                    return client.query(
                        "RELEASE SAVEPOINT snapshot_test"
                    );
                }

                if (sql === "ROLLBACK") {
                    await client.query(
                        "ROLLBACK TO SAVEPOINT snapshot_test"
                    );

                    return client.query(
                        "RELEASE SAVEPOINT snapshot_test"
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

    const pending =
        await repositories.mappings.ensureMappingByImdbId(
            client, "tt0903747", "tmdb"
        );

    const mapping =
        await repositories.mappings.confirmSeriesMapping(
            client,
            pending.id,
            pending.revision,
            1396,
            { reason: "Persistence integration test" }
        );

    const fetchedAt = new Date();

    const snapshot = {
        fetchedAt,
        language: "en-US",

        series: {
            provider: "tmdb",
            providerId: 1396,
            name: "Breaking Bad",
            originalName: "Breaking Bad",
            overview: "Integration test overview",
            originalLanguage: "en",
            originCountries: ["US"],
            productionCountries: ["US"],
            spokenLanguages: ["en"],
            firstAirDate: "2008-01-20",
            lastAirDate: "2013-09-29",
            status: "Ended",
            type: "Scripted",
            inProduction: false,
            seasonCount: 5,
            episodeCount: 62,
            genres: [],
            networks: [],
            creators: [],
            averageRating: 8.9,
            numVotes: 10000,
            posterPath: "/test-poster.jpg",
            backdropPath: "/test-backdrop.jpg",
        },

        seasons: [
            {
                fetchedAt,

                season: {
                    provider: "tmdb",
                    providerId: 100001,
                    seriesProviderId: 1396,
                    seasonNumber: 1,
                    name: "Season 1",
                    overview: "Test season",
                    airDate: "2008-01-20",
                    episodeCount: 2,
                    posterPath: "/test-season.jpg",
                },

                episodes: [1, 2].map(number => ({
                    provider: "tmdb",
                    providerId: 200000 + number,
                    seriesProviderId: 1396,
                    seasonProviderId: 100001,
                    seasonNumber: 1,
                    episodeNumber: number,
                    name: `Episode ${number}`,
                    overview: "Test episode",
                    airDate: "2008-01-20",
                    runtimeMinutes: 45,
                    stillPath: `/test-still-${number}.jpg`,
                })),
            },
        ],
    };

    const persist = data =>
        persistSeriesSnapshot(
            mapping.id,
            mapping.revision,
            data,
            { database }
        );

    const first = await persist(snapshot);

    assert.equal(first.statistics.series.inserted, 1);
    pass("Series inserted");

    assert.equal(first.statistics.seasons.inserted, 1);
    pass("Season inserted");

    assert.equal(first.statistics.episodes.inserted, 2);
    pass("Episodes inserted");

    assert.equal(first.statistics.artwork.registered, 5);
    pass("All artwork references registered");

    const stored =
        await repositories.series.getSeriesMetadata(
            client, mapping.id
        );

    assert.equal(stored.name, "Breaking Bad");
    assert.equal(Number(stored.average_rating), 8.9);
    assert.equal(stored.num_votes, 10000);
    pass("Series metadata and TMDB rating persisted");

    const references =
        await repositories.artwork.listArtworkReferences(
            client, mapping.id
        );

    assert.equal(references.length, 5);
    assert.ok(
        references.every(reference => reference.needs_download)
    );
    pass("Artwork references await download");

    const repeated = await persist(snapshot);

    assert.equal(repeated.statistics.series.unchanged, 1);
    assert.equal(repeated.statistics.seasons.unchanged, 1);
    assert.equal(repeated.statistics.episodes.unchanged, 2);
    pass("Repeated snapshot is idempotent");

    const changed = structuredClone(snapshot);

    changed.fetchedAt = new Date(
        fetchedAt.getTime() + 1000
    );

    changed.series.overview = "Updated overview";
    changed.series.posterPath = "/updated-poster.jpg";

    changed.seasons[0].fetchedAt = changed.fetchedAt;

    changed.seasons[0].episodes[0].name =
        "Updated episode";

    // Avoid timestamp precision collisions.
    await new Promise(resolve => setTimeout(resolve, 20));

    const updated = await persist(changed);

    assert.equal(updated.statistics.series.updated, 1);
    assert.equal(updated.statistics.episodes.updated, 1);
    assert.equal(updated.statistics.episodes.unchanged, 1);
    pass("Changed metadata correctly classified");

    const poster =
        await repositories.artwork.getArtworkReference(
            client, mapping.id, "series_poster"
        );

    assert.equal(
        poster.provider_path,
        "/updated-poster.jpg"
    );
    pass("Changed artwork target persisted");

    await assert.rejects(
        persist(snapshot),
        /Stale metadata snapshot/
    );
    pass("Older snapshot rejected");

    const missingArtwork = structuredClone(changed);

    missingArtwork.series.posterPath = null;

    await persist(missingArtwork);

    const preservedPoster =
        await repositories.artwork.getArtworkReference(
            client, mapping.id, "series_poster"
        );

    assert.equal(
        preservedPoster.provider_path,
        "/updated-poster.jpg"
    );
    pass("Missing artwork preserves existing reference");

    const invalid = structuredClone(changed);

    invalid.series.overview = "Must be rolled back";

    invalid.seasons[0].episodes[1].providerId = -1;

    await assert.rejects(persist(invalid));
    pass("Invalid nested episode rejected");

    const afterFailure =
        await repositories.series.getSeriesMetadata(
            client, mapping.id
        );

    assert.equal(
        afterFailure.overview,
        "Updated overview"
    );
    pass("Failed snapshot rolls back series changes");

    const duplicate = structuredClone(changed);

    duplicate.seasons[0].episodes.push(
        duplicate.seasons[0].episodes[0]
    );

    await assert.rejects(
        persist(duplicate),
        /Duplicate metadata/
    );
    pass("Duplicate episodes rejected");

    await assert.rejects(
        persistSeriesSnapshot(
            mapping.id,
            "-1",
            changed,
            { database }
        ),
        /revision conflict/
    );
    pass("Stale mapping revision rejected");

    const finalReferences =
        await repositories.artwork.listArtworkReferences(
            client, mapping.id
        );

    assert.equal(finalReferences.length, 5);
    pass("No duplicate artwork references");

    await client.query("ROLLBACK");

    assert.equal(
        await repositories.series.getSeriesMetadata(
            client, mapping.id
        ),
        null
    );
    pass("Test metadata removed by rollback");

    assert.equal(passed, 17);

    console.log(`All ${passed} checks passed`);
} finally {
    try {
        await client.query("ROLLBACK");
    } finally {
        client.release(true);
        await pool.end();
    }
}
