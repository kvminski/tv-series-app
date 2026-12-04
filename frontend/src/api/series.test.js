import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { getJson } from './client.js';

import {
    getSeriesDetails,
    getSeriesSeasons,
    getSeasonDetails,
} from './series.js';

vi.mock('./client.js', () => ({
    getJson: vi.fn(),
}));

const endpoints = [
    {
        name: 'series details',
        request: (options) =>
            getSeriesDetails('tt2707408', options),
        path: '/series/tt2707408',
        response: {
            imdbId: 'tt2707408',
            primaryTitle: 'Narcos',
        },
    },
    {
        name: 'series seasons',
        request: (options) =>
            getSeriesSeasons('tt2707408', options),
        path: '/series/tt2707408/seasons',
        response: {
            imdbId: 'tt2707408',
            provider: 'tmdb',
            seasons: [],
        },
    },
    {
        name: 'season details',
        request: (options) =>
            getSeasonDetails('tt2707408', 1, options),
        path: '/series/tt2707408/seasons/1',
        response: {
            imdbId: 'tt2707408',
            seasonNumber: 1,
            episodes: [],
        },
    },
];

describe('Series API', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe.each(endpoints)('$name', ({
        request,
        path,
        response,
    }) => {
        it('requests the correct endpoint', async () => {
            getJson.mockResolvedValueOnce(response);

            await request();

            expect(getJson).toHaveBeenCalledTimes(1);

            expect(getJson).toHaveBeenCalledWith(
                path,
                { signal: undefined },
            );
        });

        it('forwards the AbortSignal', async () => {
            const controller = new AbortController();

            getJson.mockResolvedValueOnce(response);

            await request({
                signal: controller.signal,
            });

            expect(getJson).toHaveBeenCalledWith(
                path,
                { signal: controller.signal },
            );
        });

        it('returns the API response unchanged', async () => {
            getJson.mockResolvedValueOnce(response);

            const result = await request();

            expect(result).toBe(response);
        });

        it('propagates API errors', async () => {
            const error = new Error('Unable to load data.');

            getJson.mockRejectedValueOnce(error);

            await expect(request()).rejects.toBe(error);
        });
    });
});