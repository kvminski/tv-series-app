
import { buildCatalogue } from "../poc/catalogue.js";
import { selectSample } from "../poc/sample.js";
import { prepareSources } from "../poc/sources.js";

import { SYNC_LIMITS } from "./config.js";

export function selectCatalogueTitles(catalogue, limit) {
    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > SYNC_LIMITS.maxSeries
    ) {
        throw new TypeError("Invalid catalogue selection limit");
    }

    if (
        !catalogue ||
        !Array.isArray(catalogue.titles) ||
        !(catalogue.rankings instanceof Map)
    ) {
        throw new TypeError("Invalid metadata catalogue");
    }

    if (limit >= catalogue.titles.length) {
        return [...catalogue.titles];
    }

    const sample = selectSample(catalogue.rankings);
    const groups = new Map();

    for (const item of sample) {
        const ranking = item.selectionRanking;

        if (!groups.has(ranking)) {
            groups.set(ranking, []);
        }

        groups.get(ranking).push(item);
    }

    const orderedSample = [];

    for (let index = 0; index < sample.length; index++) {
        for (const items of groups.values()) {
            if (items[index]) {
                orderedSample.push(items[index]);
            }
        }
    }

    const titlesById = new Map(
        catalogue.titles.map(title => [
            title.imdb_id,
            title,
        ])
    );

    const selected = new Map();

    for (const item of orderedSample) {
        const title = titlesById.get(item.imdb_id);

        if (!title) {
            throw new Error("Sample title missing from catalogue");
        }

        selected.set(title.imdb_id, title);

        if (selected.size === limit) {
            return [...selected.values()];
        }
    }

    for (const title of catalogue.titles) {
        selected.set(title.imdb_id, title);

        if (selected.size === limit) {
            break;
        }
    }

    return [...selected.values()];
}

export async function prepareSyncCatalogue(client, config) {
    const catalogue = await buildCatalogue(client);

    const selected = selectCatalogueTitles(
        catalogue,
        config.limit
    );

    const sources = await prepareSources(
        client,
        selected.map(title => title.imdb_id)
    );

    const targets = selected.map((title, index) => ({
        title,
        source: sources[index],
    }));

    return {
        targets,

        statistics: {
            ...catalogue.statistics,

            requestedLimit: config.limit,
            selectedTitles: targets.length,

            selectedSeasons: selected.reduce(
                (sum, title) => sum + title.season_count,
                0
            ),

            selectedEpisodes: selected.reduce(
                (sum, title) => sum + title.episode_count,
                0
            ),
        },
    };
}
