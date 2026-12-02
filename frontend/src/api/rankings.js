import { getJson } from './client.js';

export function getRankings({ signal } = {}) {
    return getJson('/rankings', {
        signal,
    });
}

export function getRanking(
    ranking = 'overall',
    {
        limit = 50,
        offset = 0,
        signal,
    } = {},
) {
    const parameters = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
    });

    const path = `/rankings/${encodeURIComponent(ranking)}`;

    return getJson(`${path}?${parameters}`, {
        signal,
    });
}