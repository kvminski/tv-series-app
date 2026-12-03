import {
    TMDB_CONFIG,
    getTmdbAccessToken
} from './config.js';

import {
    TmdbError,
    createTmdbHttpError
} from './errors.js';

export async function tmdbGet(
    endpoint,
    params = {}
) {
    if (
        typeof endpoint !== 'string' ||
        !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(endpoint)
    ) {
        throw new TmdbError(
            'Invalid TMDB endpoint.',
            {
                code: 'INVALID_ENDPOINT'
            }
        );
    }

    const token = getTmdbAccessToken();

    const url = new URL(
        endpoint,
        TMDB_CONFIG.baseUrl
    );

    url.searchParams.set(
        'language',
        TMDB_CONFIG.language
    );

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
            url.searchParams.set(key, String(value));
        }
    }

    const signal = AbortSignal.timeout(
        TMDB_CONFIG.timeoutMs
    );

    try {
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${token}`
            },
            signal,
            redirect: 'error'
        });

        if (!response.ok) {
            const error = createTmdbHttpError(
                response.status,
                response.headers.get('retry-after')
            );

            await response.body?.cancel().catch(() => {});

            throw error;
        }

        const contentType =
            response.headers.get('content-type') ?? '';

        if (
            !contentType.toLowerCase().includes('application/json')
        ) {
            await response.body?.cancel().catch(() => {});

            throw new TmdbError(
                'TMDB returned an unexpected content type.',
                {
                    code: 'INVALID_RESPONSE',
                    statusCode: response.status
                }
            );
        }

        let data;

        try {
            data = await response.json();
        } catch (error) {
            if (!(error instanceof SyntaxError)) {
                throw error;
            }

            throw new TmdbError(
                'TMDB returned invalid JSON.',
                {
                    code: 'INVALID_RESPONSE',
                    statusCode: response.status
                }
            );
        }

        if (
            data === null ||
            typeof data !== 'object' ||
            Array.isArray(data)
        ) {
            throw new TmdbError(
                'TMDB returned an unexpected response structure.',
                {
                    code: 'INVALID_RESPONSE',
                    statusCode: response.status
                }
            );
        }

        return data;
    } catch (error) {
        if (error instanceof TmdbError) {
            throw error;
        }

        if (
            signal.aborted ||
            error.name === 'TimeoutError'
        ) {
            throw new TmdbError(
                'TMDB request timed out.',
                {
                    code: 'TIMEOUT',
                    retryable: true
                }
            );
        }

        throw new TmdbError(
            'TMDB network request failed.',
            {
                code: 'NETWORK_ERROR',
                retryable: true
            }
        );
    }
}
