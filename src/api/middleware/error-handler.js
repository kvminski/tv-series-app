import { ApiError } from '../errors.js';

const DATABASE_UNAVAILABLE_CODES = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EHOSTUNREACH',
    'ENETUNREACH',
    '57P01',
    '57P02',
    '57P03',
    '08000',
    '08001',
    '08003',
    '08006',
]);

export function notFoundHandler(req, res, next) {
    next(
        new ApiError(
            404,
            'NOT_FOUND',
            'Endpoint not found.',
        ),
    );
}

export function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    if (error instanceof ApiError) {
        return res.status(error.statusCode).json({
            error: {
                code: error.code,
                message: error.message,
            },
        });
    }

    if (DATABASE_UNAVAILABLE_CODES.has(error.code)) {
        console.error('Database unavailable:', error);

        return res.status(503).json({
            error: {
                code: 'DATABASE_UNAVAILABLE',
                message: 'Database is temporarily unavailable.',
            },
        });
    }

    console.error('Unhandled API error:', error);

    return res.status(500).json({
        error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'An unexpected error occurred.',
        },
    });
}