import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const base = "http://127.0.0.1:3000";

const catalogue = [
    ["tt2707408", "Narcos", 3, 30],
    ["tt0412142", "House", 8, 176],
    ["tt0386676", "The Office", 9, 186],
    ["tt10155688", "Mare of Easttown", 1, 7],
    ["tt2442560", "Peaky Blinders", 6, 36],
    ["tt0384766", "Rome", 2, 22],
    ["tt0106179", "The X-Files", 11, 218],
    ["tt2085059", "Black Mirror", 7, 33],
    ["tt20869502", "Extraordinary Attorney Woo", 1, 16],
    ["tt13443470", "Wednesday", 3, 16],
];

const totals = {
    series: 0,
    seasons: 0,
    episodes: 0,
    artwork: 0,
    artworkBytes: 0,
    requests: 0,
};

const verifiedArtwork = new Set();

async function request(path) {
    totals.requests++;

    const response = await fetch(base + path, {
        signal: AbortSignal.timeout(15000),
    });

    assert.equal(response.status, 200, path);

    return response;
}

async function json(path) {
    const response = await request(path);

    assert.match(
        response.headers.get("content-type"),
        /^application\/json/
    );

    return response.json();
}

async function verifyArtwork(image) {
    assert.ok(image, "Missing artwork");

    const match = /^\/artwork\/tmdb\/([a-f0-9]{2})\/([a-f0-9]{64})\.(jpg|png|webp)$/
        .exec(image.url);

    assert.ok(match, image.url);
    assert.equal(match[1], match[2].slice(0, 2));

    assert.ok(image.width > 0);
    assert.ok(image.height > 0);

    totals.artwork++;

    if (verifiedArtwork.has(image.url)) {
        return;
    }

    const response = await request(image.url);

    assert.equal(
        response.headers.get("content-type"),
        image.mimeType
    );

    assert.equal(
        response.headers.get("x-content-type-options"),
        "nosniff"
    );

    assert.match(
        response.headers.get("cache-control"),
        /immutable/
    );

    const buffer = Buffer.from(
        await response.arrayBuffer()
    );

    assert.ok(buffer.length > 0);
    assert.ok(buffer.length <= 5 * 1024 * 1024);

    const hash = createHash("sha256")
        .update(buffer)
        .digest("hex");

    assert.equal(hash, match[2], image.url);

    verifiedArtwork.add(image.url);
    totals.artworkBytes += buffer.length;
}

const started = performance.now();

for (const [
    imdbId,
    name,
    expectedSeasons,
    expectedEpisodes,
] of catalogue) {
    const path = `/api/series/${imdbId}`;

    const series = await json(path);

    assert.equal(series.imdbId, imdbId);
    assert.equal(series.metadata.provider, "tmdb");
    assert.ok(series.ratings.imdb);
    assert.ok(series.ratings.tmdb);

    await verifyArtwork(series.artwork.poster);
    await verifyArtwork(series.artwork.backdrop);

    const collection = await json(`${path}/seasons`);

    assert.equal(collection.provider, "tmdb");
    assert.equal(collection.seasons.length, expectedSeasons);

    let episodes = 0;
    let previousSeason = 0;

    for (const summary of collection.seasons) {
        assert.ok(summary.seasonNumber > previousSeason);

        previousSeason = summary.seasonNumber;

        const season = await json(
            `${path}/seasons/${summary.seasonNumber}`
        );

        assert.equal(season.id, summary.id);
        assert.equal(season.seasonNumber, summary.seasonNumber);
        assert.equal(season.provider, "tmdb");

        assert.deepEqual(
            season.artwork.poster,
            summary.artwork.poster
        );

        await verifyArtwork(season.artwork.poster);

        let previousEpisode = -1;

        for (const episode of season.episodes) {
            assert.ok(
                episode.episodeNumber > previousEpisode
            );

            previousEpisode = episode.episodeNumber;

            assert.ok(episode.name);

            await verifyArtwork(episode.artwork.still);

            episodes++;
        }

        totals.seasons++;
    }

    assert.equal(episodes, expectedEpisodes, name);

    totals.series++;
    totals.episodes += episodes;

    console.log(
        `PASS: ${name} | ${expectedSeasons} seasons | ${episodes} episodes`
    );
}

assert.equal(totals.series, 10);
assert.equal(totals.seasons, 51);
assert.equal(totals.episodes, 740);
assert.equal(totals.artwork, 811);

console.log("\nLive API verification summary:");

console.table({
    ...totals,
    uniqueArtwork: verifiedArtwork.size,
    artworkMiB: (
        totals.artworkBytes / 1024 ** 2
    ).toFixed(2),
    durationSeconds: (
        (performance.now() - started) / 1000
    ).toFixed(2),
});

console.log("All live API verification checks passed");