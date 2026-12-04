import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from '../errors.js';

import {
    notFoundHandler,
    errorHandler,
} from '../middleware/error-handler.js';

function createMockResponse() {
    return {
        headersSent: false,
        statusCode: null,
        body: null,

        headers: new Map(),

        setHeader(name, value) {
            this.headers.set(name.toLowerCase(), value);
            return this;
        },

        removeHeader(name) {
            this.headers.delete(name.toLowerCase());
        },


        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },

        json(body) {
            this.body = body;
            return this;
        },
    };
}

test('ApiError stores HTTP status, code and message', () => {
    const error = new ApiError(
        400,
        'INVALID_PARAMETERS',
        'Invalid parameter.',
    );

    assert.ok(error instanceof Error);
    assert.ok(error instanceof ApiError);

    assert.equal(error.name, 'ApiError');
    assert.equal(error.statusCode, 400);
    assert.equal(error.code, 'INVALID_PARAMETERS');
    assert.equal(error.message, 'Invalid parameter.');
});

test('notFoundHandler forwards a 404 ApiError', () => {
    let forwardedError;

    notFoundHandler({}, {}, (error) => {
        forwardedError = error;
    });

    assert.ok(forwardedError instanceof ApiError);
    assert.equal(forwardedError.statusCode, 404);
    assert.equal(forwardedError.code, 'NOT_FOUND');
    assert.equal(
        forwardedError.message,
        'Endpoint not found.',
    );
});

test('errorHandler returns a structured ApiError response', () => {
    const response = createMockResponse();

    const error = new ApiError(
        400,
        'INVALID_PARAMETERS',
        'Invalid parameter.',
    );

    errorHandler(error, {}, response, () => {
        assert.fail('next() should not be called.');
    });

    assert.equal(response.statusCode, 400);

    assert.deepEqual(response.body, {
        error: {
            code: 'INVALID_PARAMETERS',
            message: 'Invalid parameter.',
        },
    });
});

test('errorHandler returns 503 for database connection errors', (t) => {
    t.mock.method(console, 'error', () => {});

    const codes = [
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
    ];

    for (const code of codes) {
        const response = createMockResponse();

        const error = new Error('Database connection failed.');
        error.code = code;

        errorHandler(error, {}, response, () => {
            assert.fail('next() should not be called.');
        });

        assert.equal(response.statusCode, 503, code);

        assert.deepEqual(response.body, {
            error: {
                code: 'DATABASE_UNAVAILABLE',
                message: 'Database is temporarily unavailable.',
            },
        });
    }
});

test('errorHandler returns 500 for unexpected errors', (t) => {
    t.mock.method(console, 'error', () => {});

    const response = createMockResponse();

    const error = new Error(
        'Sensitive internal error details.',
    );

    errorHandler(error, {}, response, () => {
        assert.fail('next() should not be called.');
    });

    assert.equal(response.statusCode, 500);

    assert.deepEqual(response.body, {
        error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'An unexpected error occurred.',
        },
    });
});

test('errorHandler does not classify SQL errors as database outages', (t) => {
    t.mock.method(console, 'error', () => {});

    const response = createMockResponse();

    const error = new Error('Relation does not exist.');
    error.code = '42P01';

    errorHandler(error, {}, response, () => {
        assert.fail('next() should not be called.');
    });

    assert.equal(response.statusCode, 500);

    assert.equal(
        response.body.error.code,
        'INTERNAL_SERVER_ERROR',
    );
});

test('errorHandler delegates when headers have already been sent', () => {
    const response = createMockResponse();
    response.headersSent = true;

    const error = new Error('Response already started.');

    let forwardedError;

    errorHandler(error, {}, response, (receivedError) => {
        forwardedError = receivedError;
    });

    assert.equal(forwardedError, error);
    assert.equal(response.statusCode, null);
    assert.equal(response.body, null);
});

test("errorHandler disables caching for errors", () => {
    const response = createMockResponse();

    errorHandler(
        new ApiError(404, "NOT_FOUND", "Not found."),
        {},
        response,
        () => assert.fail("Unexpected next()")
    );

    assert.equal(response.statusCode, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(
        response.headers.get("content-type"),
        "application/json; charset=utf-8"
    );
});

test("errorHandler returns 400 for malformed URL encoding", () => {
    const response = createMockResponse();

    const error = new URIError("Failed to decode parameter");
    error.status = 400;

    errorHandler(error, {}, response, () => {
        assert.fail("Unexpected next()");
    });

    assert.equal(response.statusCode, 400);

    assert.deepEqual(response.body, {
        error: {
            code: "INVALID_URL",
            message: "Invalid URL encoding.",
        },
    });
});

test("errorHandler returns JSON for invalid artwork ranges", () => {
    const response = createMockResponse();

    response.setHeader("Content-Type", "image/webp");
    response.setHeader("Cache-Control", "public, immutable");
    response.setHeader("ETag", "old-image-etag");
    response.setHeader("Last-Modified", "old-image-date");
    response.setHeader("Content-Range", "bytes */31682");

    const error = new Error("Range not satisfiable");
    error.status = 416;

    errorHandler(
        error,
        { originalUrl: "/artwork/tmdb/77/example.webp" },
        response,
        () => assert.fail("Unexpected next()")
    );

    assert.equal(response.statusCode, 416);
    assert.equal(response.body.error.code, "INVALID_RANGE");
    assert.equal(response.headers.get("cache-control"), "no-store");

    assert.equal(
        response.headers.get("content-type"),
        "application/json; charset=utf-8"
    );

    assert.equal(response.headers.has("etag"), false);
    assert.equal(response.headers.has("last-modified"), false);

    assert.equal(
        response.headers.get("content-range"),
        "bytes */31682"
    );
});

test("errorHandler preserves headers when response has started", () => {
    const response = createMockResponse();

    response.headersSent = true;
    response.setHeader("Content-Type", "image/webp");

    const error = new Error("Interrupted response");

    let forwarded;

    errorHandler(error, {}, response, received => {
        forwarded = received;
    });

    assert.equal(forwarded, error);
    assert.equal(response.headers.get("content-type"), "image/webp");
    assert.equal(response.headers.has("cache-control"), false);
});
