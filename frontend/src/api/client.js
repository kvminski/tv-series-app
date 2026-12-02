const API_BASE_URL = '/api';

export class ApiError extends Error {
    constructor(message, status, code) {
        super(message);

        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}

export async function getJson(path, { signal } = {}) {
    const response = await fetch(`${API_BASE_URL}${path}`, {
        method: 'GET',

        headers: {
            Accept: 'application/json',
        },

        signal,
    });

    const contentType = response.headers.get('content-type') ?? '';

    if (!contentType.includes('application/json')) {
        throw new ApiError(
            'The server returned an unexpected response.',
            response.status,
            'INVALID_RESPONSE',
        );
    }

    const data = await response.json();

    if (!response.ok) {
        throw new ApiError(
            data?.error?.message ?? 'The API request failed.',
            response.status,
            data?.error?.code ?? 'HTTP_ERROR',
        );
    }

    return data;
}