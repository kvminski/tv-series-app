
import { performance } from "node:perf_hooks";

import {
    ARTWORK_CONFIG,
    ARTWORK_VARIANTS,
} from "./config.js";

import {
    validateArtworkPath,
} from "./plan.js";

const SUPPORTED_VARIANTS = new Set(
    Object.values(ARTWORK_VARIANTS).flat()
);

export class ArtworkError extends Error {
    constructor(
        message,
        {
            code = "ARTWORK_ERROR",
            statusCode = null,
            receivedBytes = 0,
        } = {}
    ) {
        super(message);

        this.name = "ArtworkError";
        this.code = code;
        this.statusCode = statusCode;
        this.receivedBytes = receivedBytes;
    }
}

export function validateArtworkUrl(value) {
    if (typeof value !== "string") {
        throw new TypeError("Artwork URL must be a string.");
    }

    let url;

    try {
        url = new URL(value);
    } catch {
        throw new TypeError("Invalid artwork URL.");
    }

    if (
        url.protocol !== "https:" ||
        url.hostname !== "image.tmdb.org" ||
        url.port !== "" ||
        url.username !== "" ||
        url.password !== "" ||
        url.search !== "" ||
        url.hash !== ""
    ) {
        throw new TypeError("Unsafe artwork URL.");
    }

    const parts = url.pathname.split("/");

    if (
        parts.length !== 5 ||
        parts[0] !== "" ||
        parts[1] !== "t" ||
        parts[2] !== "p" ||
        !SUPPORTED_VARIANTS.has(parts[3])
    ) {
        throw new TypeError("Invalid artwork URL structure.");
    }

    const variant = parts[3];
    const path = validateArtworkPath(`/${parts[4]}`);

    const expectedUrl =
        `${ARTWORK_CONFIG.imageBaseUrl}${variant}${path}`;

    if (value !== expectedUrl) {
        throw new TypeError("Noncanonical artwork URL.");
    }

    return value;
}

function validateOptions(
    fetchImpl,
    timeoutMs,
    maxBytes
) {
    if (typeof fetchImpl !== "function") {
        throw new TypeError("Invalid fetch implementation.");
    }

    if (
        !Number.isSafeInteger(timeoutMs) ||
        timeoutMs <= 0 ||
        timeoutMs > ARTWORK_CONFIG.timeoutMs
    ) {
        throw new RangeError("Invalid artwork timeout.");
    }

    if (
        !Number.isSafeInteger(maxBytes) ||
        maxBytes <= 0 ||
        maxBytes > ARTWORK_CONFIG.maxImageBytes
    ) {
        throw new RangeError("Invalid artwork byte limit.");
    }
}

async function cancelBody(response) {
    try {
        await response.body?.cancel();
    } catch {
        // Preserve the original validation error.
    }
}

function getContentType(response) {
    return (
        response.headers.get("content-type") ?? ""
    )
        .split(";")[0]
        .trim()
        .toLowerCase();
}

function getContentLength(response) {
    const value = response.headers.get("content-length");

    if (value === null) {
        return null;
    }

    if (!/^\d+$/.test(value)) {
        throw new ArtworkError(
            "Invalid content length.",
            { code: "INVALID_CONTENT_LENGTH" }
        );
    }

    const length = Number(value);

    if (!Number.isSafeInteger(length)) {
        throw new ArtworkError(
            "Invalid content length.",
            { code: "INVALID_CONTENT_LENGTH" }
        );
    }

    return length;
}

async function readBoundedBody(
    response,
    maxBytes,
    tracker
) {
    if (!response.body) {
        throw new ArtworkError(
            "Artwork response has no body.",
            { code: "EMPTY_BODY" }
        );
    }

    const reader = response.body.getReader();
    const chunks = [];
    let completed = false;

    try {
        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                completed = true;
                break;
            }

            if (!(value instanceof Uint8Array)) {
                throw new ArtworkError(
                    "Invalid artwork response chunk.",
                    { code: "INVALID_BODY" }
                );
            }

            tracker.receivedBytes += value.byteLength;

            if (tracker.receivedBytes > maxBytes) {
                throw new ArtworkError(
                    "Artwork exceeds byte limit.",
                    { code: "IMAGE_TOO_LARGE" }
                );
            }

            chunks.push(Buffer.from(value));
        }

        if (tracker.receivedBytes === 0) {
            throw new ArtworkError(
                "Artwork response is empty.",
                { code: "EMPTY_BODY" }
            );
        }

        return Buffer.concat(
            chunks,
            tracker.receivedBytes
        );
    } finally {
        if (!completed) {
            try {
                await reader.cancel();
            } catch {
                // Preserve the original reading error.
            }
        }

        reader.releaseLock();
    }
}

export async function downloadArtwork(
    url,
    {
        fetchImpl = globalThis.fetch,
        timeoutMs = ARTWORK_CONFIG.timeoutMs,
        maxBytes = ARTWORK_CONFIG.maxImageBytes,
    } = {}
) {
    validateArtworkUrl(url);

    validateOptions(
        fetchImpl,
        timeoutMs,
        maxBytes
    );

    const startedAt = performance.now();
    const signal = AbortSignal.timeout(timeoutMs);

    const tracker = {
        receivedBytes: 0,
    };

    let response;

    try {
        response = await fetchImpl(url, {
            method: "GET",
            headers: {
                Accept: "image/jpeg, image/png, image/webp",
                "Accept-Encoding": "identity",
            },
            redirect: "error",
            credentials: "omit",
            signal,
        });

        if (!(response instanceof Response)) {
            throw new ArtworkError(
                "Invalid HTTP response.",
                { code: "INVALID_RESPONSE" }
            );
        }

        if (
            response.redirected ||
            (response.url && response.url !== url)
        ) {
            throw new ArtworkError(
                "Unexpected artwork redirect.",
                { code: "UNSAFE_RESPONSE_URL" }
            );
        }

        if (response.status !== 200) {
            throw new ArtworkError(
                "Artwork HTTP request failed.",
                {
                    code: "HTTP_ERROR",
                    statusCode: response.status,
                }
            );
        }

        const contentType = getContentType(response);

        if (
            !ARTWORK_CONFIG.allowedContentTypes.includes(
                contentType
            )
        ) {
            throw new ArtworkError(
                "Unsupported artwork content type.",
                { code: "UNSUPPORTED_CONTENT_TYPE" }
            );
        }

        const contentEncoding = (
            response.headers.get("content-encoding") ?? "identity"
        ).trim().toLowerCase();

        if (contentEncoding !== "identity") {
            throw new ArtworkError(
                "Unsupported artwork content encoding.",
                { code: "UNSUPPORTED_CONTENT_ENCODING" }
            );
        }

        const declaredBytes = getContentLength(response);

        if (
            declaredBytes !== null &&
            declaredBytes > maxBytes
        ) {
            throw new ArtworkError(
                "Declared artwork size exceeds byte limit.",
                { code: "IMAGE_TOO_LARGE" }
            );
        }

        const buffer = await readBoundedBody(
            response,
            maxBytes,
            tracker
        );

        if (
            declaredBytes !== null &&
            declaredBytes !== buffer.byteLength
        ) {
            throw new ArtworkError(
                "Artwork content length mismatch.",
                { code: "CONTENT_LENGTH_MISMATCH" }
            );
        }

        return {
            url,
            contentType,
            declaredBytes,
            sizeBytes: buffer.byteLength,
            durationMs: performance.now() - startedAt,
            buffer,
        };
    } catch (error) {
        if (
            response instanceof Response &&
            !response.bodyUsed
        ) {
            await cancelBody(response);
        }

        if (error instanceof ArtworkError) {
            error.receivedBytes = tracker.receivedBytes;
            throw error;
        }

        if (
            signal.aborted ||
            error?.name === "TimeoutError"
        ) {
            throw new ArtworkError(
                "Artwork request timed out.",
                {
                    code: "TIMEOUT",
                    receivedBytes: tracker.receivedBytes,
                }
            );
        }

        throw new ArtworkError(
            "Artwork network or stream error.",
            {
                code: "NETWORK_ERROR",
                receivedBytes: tracker.receivedBytes,
            }
        );
    }
}
