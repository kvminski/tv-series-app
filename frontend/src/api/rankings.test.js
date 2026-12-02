import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { getJson } from './client.js';
import { getRankings, getRanking } from './rankings.js';

vi.mock('./client.js', () => ({
    getJson: vi.fn(),
}));

describe('Rankings API', () => {
    it('RNK-01: requests the list of available rankings', async () => {
        const response = {
            algorithmVersion: '0.1.0',
            rankings: [
                { id: 'overall' },
                { id: 'series' },
            ],
        };

        getJson.mockResolvedValueOnce(response);

        const result = await getRankings();

        expect(getJson).toHaveBeenCalledTimes(1);

        expect(getJson).toHaveBeenCalledWith(
            '/rankings',
            {
                signal: undefined,
            },
        );

        expect(result).toEqual(response);
    });

    it('RNK-02: forwards the AbortSignal when requesting rankings', async () => {
        const controller = new AbortController();

        getJson.mockResolvedValueOnce({});

        await getRankings({
            signal: controller.signal,
        });

        expect(getJson).toHaveBeenCalledWith(
            '/rankings',
            {
                signal: controller.signal,
            },
        );
    });

    it('RNK-03: uses the overall ranking by default', async () => {
        getJson.mockResolvedValueOnce({});

        await getRanking();

        const [path] = getJson.mock.calls[0];

        expect(path.split('?')[0]).toBe(
            '/rankings/overall',
        );
    });

    it('RNK-04: uses the default pagination parameters', async () => {
        getJson.mockResolvedValueOnce({});

        await getRanking();

        expect(getJson).toHaveBeenCalledWith(
            '/rankings/overall?limit=50&offset=0',
            {
                signal: undefined,
            },
        );
    });

    it.each([
        ['RNK-05', 'overall'],
        ['RNK-06', 'series'],
        ['RNK-07', 'longRunning'],
        ['RNK-08', 'miniseries'],
        ['RNK-09', 'popular'],
    ])(
        '%s: requests the %s ranking',
        async (_id, ranking) => {
            getJson.mockResolvedValueOnce({});

            await getRanking(ranking);

            expect(getJson).toHaveBeenCalledWith(
                `/rankings/${ranking}?limit=50&offset=0`,
                {
                    signal: undefined,
                },
            );
        },
    );

    it('RNK-10: accepts a custom limit', async () => {
        getJson.mockResolvedValueOnce({});

        await getRanking('overall', {
            limit: 25,
        });

        expect(getJson).toHaveBeenCalledWith(
            '/rankings/overall?limit=25&offset=0',
            {
                signal: undefined,
            },
        );
    });

    it('RNK-11: accepts a custom offset', async () => {
        getJson.mockResolvedValueOnce({});

        await getRanking('overall', {
            offset: 100,
        });

        expect(getJson).toHaveBeenCalledWith(
            '/rankings/overall?limit=50&offset=100',
            {
                signal: undefined,
            },
        );
    });

    it('RNK-12: accepts custom limit and offset parameters', async () => {
        getJson.mockResolvedValueOnce({});

        await getRanking('miniseries', {
            limit: 20,
            offset: 40,
        });

        expect(getJson).toHaveBeenCalledWith(
            '/rankings/miniseries?limit=20&offset=40',
            {
                signal: undefined,
            },
        );
    });

    it('RNK-13: encodes special characters in ranking identifiers', async () => {
        getJson.mockResolvedValueOnce({});

        await getRanking('test ranking/with?symbols');

        expect(getJson).toHaveBeenCalledWith(
            '/rankings/test%20ranking%2Fwith%3Fsymbols?limit=50&offset=0',
            {
                signal: undefined,
            },
        );
    });

    it('RNK-14: forwards the AbortSignal when requesting a ranking', async () => {
        const controller = new AbortController();

        getJson.mockResolvedValueOnce({});

        await getRanking('popular', {
            limit: 10,
            offset: 20,
            signal: controller.signal,
        });

        expect(getJson).toHaveBeenCalledWith(
            '/rankings/popular?limit=10&offset=20',
            {
                signal: controller.signal,
            },
        );
    });

    it('RNK-15: returns the response from the API client unchanged', async () => {
        const response = {
            ranking: 'overall',
            algorithmVersion: '0.1.0',
            referenceRating: 6.85,
            populationCount: 100,
            totalCount: 0,
            limit: 50,
            offset: 0,
            items: [],
        };

        getJson.mockResolvedValueOnce(response);

        const result = await getRanking();

        expect(result).toBe(response);
    });

    it('RNK-16: propagates errors when requesting available rankings', async () => {
        const error = new Error(
            'Unable to load available rankings.',
        );

        getJson.mockRejectedValueOnce(error);

        await expect(
            getRankings(),
        ).rejects.toBe(error);
    });

    it('RNK-17: propagates errors when requesting a ranking', async () => {
        const error = new Error(
            'Unable to load ranking.',
        );

        getJson.mockRejectedValueOnce(error);

        await expect(
            getRanking('overall'),
        ).rejects.toBe(error);
    });
});