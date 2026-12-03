import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import { ApiError, getJson } from './client.js';

function createJsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,

        headers: {
            'Content-Type': 'application/json',
        },
    });
}

describe('API client', () => {
    let fetchMock;

    beforeEach(() => {
        fetchMock = vi.fn();

        vi.stubGlobal('fetch', fetchMock);
    });

    it('API-01: returns parsed JSON from a successful response', async () => {
        const data = {
            status: 'ok',
            service: 'watchlist-api',
        };

        fetchMock.mockResolvedValue(
            createJsonResponse(data),
        );

        const result = await getJson('/health');

        expect(result).toEqual(data);
    });

    it('API-02: prefixes the request path with the API base URL', async () => {
        fetchMock.mockResolvedValue(
            createJsonResponse({ status: 'ok' }),
        );

        await getJson('/health');

        expect(fetchMock).toHaveBeenCalledTimes(1);

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/health',
            expect.any(Object),
        );
    });

    it('API-03: sends a GET request with the JSON Accept header', async () => {
        fetchMock.mockResolvedValue(
            createJsonResponse({}),
        );

        await getJson('/rankings');

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/rankings',
            expect.objectContaining({
                method: 'GET',

                headers: {
                    Accept: 'application/json',
                },
            }),
        );
    });

    it('API-04: forwards the AbortSignal to fetch', async () => {
        const controller = new AbortController();

        fetchMock.mockResolvedValue(
            createJsonResponse({}),
        );

        await getJson('/rankings', {
            signal: controller.signal,
        });

        expect(fetchMock).toHaveBeenCalledWith(
            '/api/rankings',
            expect.objectContaining({
                signal: controller.signal,
            }),
        );
    });

    it.each([
        {
            id: 'API-05',
            status: 400,
            code: 'INVALID_PARAMETERS',
            message: 'Invalid limit parameter.',
        },
        {
            id: 'API-06',
            status: 404,
            code: 'RANKING_NOT_FOUND',
            message: 'Unknown ranking: nonexistent',
        },
        {
            id: 'API-07',
            status: 500,
            code: 'INTERNAL_SERVER_ERROR',
            message: 'An unexpected error occurred.',
        },
        {
            id: 'API-08',
            status: 503,
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database is temporarily unavailable.',
        },
    ])(
        '$id: handles HTTP $status errors',
        async ({ status, code, message }) => {
            fetchMock.mockResolvedValue(
                createJsonResponse(
                    {
                        error: {
                            code,
                            message,
                        },
                    },
                    status,
                ),
            );

            await expect(
                getJson('/rankings/overall'),
            ).rejects.toMatchObject({
                name: 'ApiError',
                status,
                code,
                message,
            });
        },
    );

    it('API-09: uses fallback values when error details are missing', async () => {
        fetchMock.mockResolvedValue(
            createJsonResponse({}, 500),
        );

        await expect(
            getJson('/rankings'),
        ).rejects.toMatchObject({
            name: 'ApiError',
            status: 500,
            code: 'HTTP_ERROR',
            message: 'The API request failed.',
        });
    });

    it('API-10: rejects an HTML response', async () => {
        fetchMock.mockResolvedValue(
            new Response('<html>Server error</html>', {
                status: 502,

                headers: {
                    'Content-Type': 'text/html',
                },
            }),
        );

        await expect(
            getJson('/rankings'),
        ).rejects.toMatchObject({
            name: 'ApiError',
            status: 502,
            code: 'INVALID_RESPONSE',
            message: 'The server returned an unexpected response.',
        });
    });

    it('API-11: rejects a response without Content-Type', async () => {
        fetchMock.mockResolvedValue(
            new Response(null, {
                status: 200,
            }),
        );

        await expect(
            getJson('/rankings'),
        ).rejects.toMatchObject({
            name: 'ApiError',
            status: 200,
            code: 'INVALID_RESPONSE',
        });
    });

    it('API-12: rejects malformed JSON', async () => {
        fetchMock.mockResolvedValue(
            new Response('{ invalid JSON', {
                status: 200,

                headers: {
                    'Content-Type': 'application/json',
                },
            }),
        );

        await expect(
            getJson('/rankings'),
        ).rejects.toThrow(SyntaxError);
    });

    it('API-13: propagates network errors', async () => {
        const networkError = new TypeError(
            'Failed to fetch',
        );

        fetchMock.mockRejectedValue(networkError);

        await expect(
            getJson('/rankings'),
        ).rejects.toBe(networkError);
    });

    it('API-14: propagates request cancellation', async () => {
        const controller = new AbortController();

        const abortError = new DOMException(
            'The operation was aborted.',
            'AbortError',
        );

        fetchMock.mockImplementation(
            (_url, { signal }) => {
                return new Promise((resolve, reject) => {
                    if (signal.aborted) {
                        reject(abortError);

                        return;
                    }

                    signal.addEventListener(
                        'abort',
                        () => reject(abortError),
                        { once: true },
                    );
                });
            },
        );

        const request = getJson('/rankings', {
            signal: controller.signal,
        });

        const assertion = expect(request).rejects.toBe(
            abortError,
        );

        controller.abort();

        await assertion;
    });

    it('API-15: creates an ApiError with the expected properties', () => {
        const error = new ApiError(
            'Test error',
            400,
            'TEST_ERROR',
        );

        expect(error).toBeInstanceOf(Error);
        expect(error).toBeInstanceOf(ApiError);

        expect(error.name).toBe('ApiError');
        expect(error.message).toBe('Test error');
        expect(error.status).toBe(400);
        expect(error.code).toBe('TEST_ERROR');
    });
});