
import { isConfirmedMapping } from "./matching.js";

export async function collectSeriesDetails(
    mapping,
    provider,
    executor
) {
    if (!isConfirmedMapping(mapping)) {
        throw new Error("Confirmed series mapping required");
    }

    const providerId = Number(mapping.external_id);

    const result = await executor.request(
        () => provider.getSeriesDetails(providerId)
    );

    if (
        !result?.series ||
        result.series.provider !== provider.name ||
        result.series.providerId !== providerId ||
        !Array.isArray(result.seasons)
    ) {
        throw new Error("Invalid series metadata response");
    }

    const seasonIds = new Set();
    const seasonNumbers = new Set();

    for (const season of result.seasons) {
        if (
            season.provider !== provider.name ||
            season.seriesProviderId !== providerId ||
            !Number.isSafeInteger(season.providerId) ||
            season.providerId <= 0 ||
            !Number.isSafeInteger(season.seasonNumber) ||
            season.seasonNumber < 0 ||
            seasonIds.has(season.providerId) ||
            seasonNumbers.has(season.seasonNumber)
        ) {
            throw new Error("Invalid season summary");
        }

        seasonIds.add(season.providerId);
        seasonNumbers.add(season.seasonNumber);
    }

    return {
        series: result.series,
        seasonSummaries: result.seasons,
        fetchedAt: new Date(),
    };
}

export async function collectSeasonDetails(
    mapping,
    seasonSummaries,
    provider,
    executor,
    { includeSpecialSeasons = false } = {}
) {
    if (!isConfirmedMapping(mapping)) {
        throw new Error("Confirmed series mapping required");
    }

    if (!Array.isArray(seasonSummaries)) {
        throw new TypeError("Invalid season summaries");
    }

    const providerId = Number(mapping.external_id);

    const selected = seasonSummaries
        .filter(season =>
            includeSpecialSeasons || season.seasonNumber !== 0
        )
        .sort((a, b) => a.seasonNumber - b.seasonNumber);

    const records = [];

    for (const summary of selected) {
        const result = await executor.request(
            () => provider.getSeasonDetails(
                providerId,
                summary.seasonNumber
            )
        );

        const season = result?.season;

        if (
            !season ||
            season.provider !== provider.name ||
            season.seriesProviderId !== providerId ||
            season.providerId !== summary.providerId ||
            season.seasonNumber !== summary.seasonNumber ||
            !Array.isArray(result.episodes)
        ) {
            throw new Error("Invalid season metadata response");
        }

        const episodeIds = new Set();
        const episodeNumbers = new Set();

        for (const episode of result.episodes) {
            if (
                episode.provider !== provider.name ||
                episode.seriesProviderId !== providerId ||
                episode.seasonProviderId !== season.providerId ||
                episode.seasonNumber !== season.seasonNumber ||
                !Number.isSafeInteger(episode.providerId) ||
                episode.providerId <= 0 ||
                !Number.isSafeInteger(episode.episodeNumber) ||
                episode.episodeNumber < 0 ||
                episodeIds.has(episode.providerId) ||
                episodeNumbers.has(episode.episodeNumber)
            ) {
                throw new Error("Invalid episode metadata response");
            }

            episodeIds.add(episode.providerId);
            episodeNumbers.add(episode.episodeNumber);
        }

        records.push({
            season,
            episodes: [...result.episodes].sort(
                (a, b) => a.episodeNumber - b.episodeNumber
            ),
            fetchedAt: new Date(),
        });
    }

    return {
        records,

        statistics: {
            seasons: records.length,

            episodes: records.reduce(
                (sum, record) => sum + record.episodes.length,
                0
            ),

            skippedSeasons:
                seasonSummaries.length - selected.length,
        },
    };
}
