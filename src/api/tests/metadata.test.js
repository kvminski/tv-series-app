import test from "node:test";
import assert from "node:assert/strict";

import {
    serializeArtwork,
    serializeRating,
    getSeriesDetails,
} from "../queries/series.js";

import {
    enrichRanking,
} from "../queries/ranking-metadata.js";

import {
    getSeriesSeasons,
    getSeasonDetails,
} from "../queries/seasons.js";

const hash = "a".repeat(64);

const artwork = {
    contentHash: hash,
    storagePath: `tmdb/aa/${hash}.webp`,
    mimeType: "image/webp",
    width: 342,
    height: 513,
};

const enabled = {
    env: { METADATA_DISPLAY_PROVIDER: "tmdb" },
};

const disabled = {
    env: { METADATA_DISPLAY_PROVIDER: "none" },
};

const ranking = {
    ranking: "overall",
    totalCount: 2,
    items: [
        { id: "9007199254740993", rank: 1 },
        { id: "2", rank: 2 },
    ],
};

test("Artwork serializer returns canonical URL", () => {
    assert.deepEqual(serializeArtwork(artwork, "tmdb"), {
        url: `/artwork/tmdb/aa/${hash}.webp`,
        width: 342,
        height: 513,
        mimeType: "image/webp",
    });
});

test("Artwork serializer handles missing data", () => {
    assert.equal(serializeArtwork(null, "tmdb"), null);
    assert.equal(serializeArtwork(artwork, null), null);
});

for (const storagePath of [
    "../../.env",
    "/etc/passwd",
    "tmdb/.tmp/image.webp",
    "https://example.com/image.webp",
    `tmdb/bb/${hash}.webp`,
    `tmdb/aa/${hash}.jpg`,
]) {
    test(`Artwork rejects invalid path: ${storagePath}`, () => {
        assert.equal(
            serializeArtwork(
                { ...artwork, storagePath },
                "tmdb"
            ),
            null
        );
    });
}

test("Artwork rejects invalid hash", () => {
    assert.equal(
        serializeArtwork(
            { ...artwork, contentHash: "invalid" },
            "tmdb"
        ),
        null
    );
});

test("Artwork rejects unsupported MIME type", () => {
    assert.equal(
        serializeArtwork(
            { ...artwork, mimeType: "image/svg+xml" },
            "tmdb"
        ),
        null
    );
});

test("Artwork rejects unsafe provider", () => {
    assert.equal(serializeArtwork(artwork, "../tmdb"), null);
});

test("Rating serializer converts numeric strings", () => {
    assert.deepEqual(serializeRating("8.097", "3585"), {
        averageRating: 8.097,
        numVotes: 3585,
    });
});

test("Rating serializer preserves zero values", () => {
    assert.deepEqual(serializeRating(0, 0), {
        averageRating: 0,
        numVotes: 0,
    });
});

test("Rating serializer handles missing values", () => {
    assert.equal(serializeRating(null, 100), null);
    assert.equal(serializeRating(8, null), null);
    assert.equal(serializeRating(undefined, 100), null);
    assert.equal(serializeRating(8, undefined), null);
});

test("Ranking enrichment uses one batch query", async () => {
    let calls = 0;

    const client = {
        async query(sql, parameters) {
            calls++;

            assert.match(sql, /ANY\(\$1::bigint\[\]\)/);

            assert.deepEqual(parameters, [
                ["9007199254740993", "2"],
                "tmdb",
            ]);

            return {
                rows: [{
                    title_id: "9007199254740993",
                    provider: "tmdb",
                    external_id: "63351",
                    original_language: "en",
                    origin_countries: ["US"],
                    production_countries: ["US"],
                    status: "Ended",
                    average_rating: "8.097",
                    num_votes: 3585,
                    poster: artwork,
                }],
            };
        },
    };

    const result = await enrichRanking(
        ranking,
        client,
        enabled
    );

    assert.equal(calls, 1);
    assert.equal(result.items.length, 2);

    assert.deepEqual(
        result.items.map(({ metadata, artwork, ...item }) => item),
        ranking.items
    );

    assert.equal(result.items[0].metadata.provider, "tmdb");
    assert.equal(result.items[0].metadata.rating.averageRating, 8.097);
    assert.ok(result.items[0].artwork.poster);

    assert.equal(result.items[1].metadata, null);
    assert.equal(result.items[1].artwork.poster, null);

    assert.equal(ranking.items[0].metadata, undefined);
});

test("Disabled ranking provider avoids database queries", async () => {
    const client = {
        async query() {
            assert.fail("Unexpected database query");
        },
    };

    const result = await enrichRanking(
        ranking,
        client,
        disabled
    );

    assert.ok(result.items.every(item => item.metadata === null));
    assert.ok(result.items.every(item => item.artwork.poster === null));
});

test("Empty ranking avoids database queries", async () => {
    const client = {
        async query() {
            assert.fail("Unexpected database query");
        },
    };

    const empty = { ...ranking, items: [] };

    assert.deepEqual(
        await enrichRanking(empty, client, enabled),
        empty
    );
});

test("Unknown series returns null", async () => {
    const client = {
        async query(sql, parameters) {
            assert.deepEqual(parameters, ["tt9999999", "tmdb"]);
            return { rows: [] };
        },
    };

    assert.equal(
        await getSeriesDetails("tt9999999", client, enabled),
        null
    );
});

test("Unknown series season list returns null", async () => {
    const client = {
        async query() {
            return { rows: [] };
        },
    };

    assert.equal(
        await getSeriesSeasons("tt9999999", client, enabled),
        null
    );
});

test("Missing metadata returns an empty season list", async () => {
    const client = {
        async query() {
            return {
                rows: [{
                    imdb_id: "tt2707408",
                    mapping_id: null,
                    provider: null,
                }],
            };
        },
    };

    assert.deepEqual(
        await getSeriesSeasons("tt2707408", client, disabled),
        {
            imdbId: "tt2707408",
            provider: null,
            seasons: [],
        }
    );
});

test("Missing season metadata returns null", async () => {
    const client = {
        async query() {
            return {
                rows: [{ mapping_id: null }],
            };
        },
    };

    assert.equal(
        await getSeasonDetails("tt2707408", 1, client, enabled),
        null
    );
});

for (const number of [0, -1, 1.5, "1", NaN, 2147483648]) {
    test(`Invalid season number rejected: ${number}`, async () => {
        const client = {
            async query() {
                assert.fail("Unexpected database query");
            },
        };

        await assert.rejects(
            getSeasonDetails("tt2707408", number, client, enabled),
            TypeError
        );
    });
}