import { getJson } from './client.js';

export function getSeriesDetails(imdbId, { signal } = {}) {
    return getJson(
        `/series/${encodeURIComponent(imdbId)}`,
        { signal },
    );
}

export function getSeriesSeasons(imdbId, { signal } = {}) {
    return getJson(
        `/series/${encodeURIComponent(imdbId)}/seasons`,
        { signal },
    );
}

export function getSeasonDetails(
    imdbId,
    seasonNumber,
    { signal } = {},
) {
    return getJson(
        `/series/${encodeURIComponent(imdbId)}/seasons/${encodeURIComponent(seasonNumber)}`,
        { signal },
    );
}