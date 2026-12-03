export class TmdbError extends Error {
    constructor(
        message,
        {
            code = 'TMDB_ERROR',
            statusCode = null,
            retryable = false,
            retryAfter = null
        } = {}
    ) {
        super(message);

        this.name = 'TmdbError';
        this.code = code;
        this.statusCode = statusCode;
        this.retryable = retryable;
        this.retryAfter = retryAfter;
    }
}

export function createTmdbHttpError(
    statusCode,
    retryAfter = null
) {
    switch (statusCode) {
        case 401:
            return new TmdbError(
                'TMDB authentication failed.',
                {
                    code: 'AUTHENTICATION_ERROR',
                    statusCode
                }
            );

        case 403:
            return new TmdbError(
                'TMDB access is forbidden.',
                {
                    code: 'FORBIDDEN',
                    statusCode
                }
            );

        case 404:
            return new TmdbError(
                'TMDB resource was not found.',
                {
                    code: 'NOT_FOUND',
                    statusCode
                }
            );

        case 429:
            return new TmdbError(
                'TMDB rate limit exceeded.',
                {
                    code: 'RATE_LIMIT_EXCEEDED',
                    statusCode,
                    retryable: true,
                    retryAfter
                }
            );

        default:
            if (statusCode >= 500 && statusCode <= 599) {
                return new TmdbError(
                    'TMDB server error.',
                    {
                        code: 'SERVER_ERROR',
                        statusCode,
                        retryable: true,
                        retryAfter
                    }
                );
            }

            return new TmdbError(
                'TMDB HTTP request failed.',
                {
                    code: 'HTTP_ERROR',
                    statusCode
                }
            );
    }
}
