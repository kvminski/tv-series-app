
const PNG_SIGNATURE = Buffer.from([
    137, 80, 78, 71, 13, 10, 26, 10,
]);

const JPEG_SOF_MARKERS = new Set([
    0xc0, 0xc1, 0xc2, 0xc3,
    0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb,
    0xcd, 0xce, 0xcf,
]);

const CONTENT_TYPES = Object.freeze({
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
});

const MAX_DIMENSION = 16384;
const MAX_PIXEL_COUNT = 100_000_000;

export class ImageAnalysisError extends Error {
    constructor(message, code = "INVALID_IMAGE") {
        super(message);

        this.name = "ImageAnalysisError";
        this.code = code;
    }
}

function requireCondition(condition, message) {
    if (!condition) {
        throw new ImageAnalysisError(message);
    }
}

export function detectImageFormat(buffer) {
    if (!Buffer.isBuffer(buffer)) {
        throw new TypeError("Image data must be a Buffer.");
    }

    if (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
    ) {
        return "jpeg";
    }

    if (
        buffer.length >= PNG_SIGNATURE.length &&
        buffer.subarray(0, 8).equals(PNG_SIGNATURE)
    ) {
        return "png";
    }

    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return "webp";
    }

    throw new ImageAnalysisError(
        "Unsupported image signature.",
        "UNSUPPORTED_IMAGE_FORMAT"
    );
}

function readPngDimensions(buffer) {
    requireCondition(
        buffer.length >= 33,
        "Truncated PNG header."
    );

    requireCondition(
        buffer.readUInt32BE(8) === 13 &&
        buffer.toString("ascii", 12, 16) === "IHDR",
        "Invalid PNG IHDR chunk."
    );

    return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
    };
}

function readJpegDimensions(buffer) {
    let offset = 2;

    while (offset < buffer.length) {
        requireCondition(
            buffer[offset] === 0xff,
            "Invalid JPEG marker."
        );

        while (
            offset < buffer.length &&
            buffer[offset] === 0xff
        ) {
            offset += 1;
        }

        requireCondition(
            offset < buffer.length,
            "Truncated JPEG marker."
        );

        const marker = buffer[offset];
        offset += 1;

        if (marker === 0xd9 || marker === 0xda) {
            break;
        }

        requireCondition(
            marker !== 0x00 && marker !== 0xd8,
            "Unexpected JPEG marker."
        );

        if (
            marker === 0x01 ||
            (marker >= 0xd0 && marker <= 0xd7)
        ) {
            continue;
        }

        requireCondition(
            offset + 2 <= buffer.length,
            "Truncated JPEG segment length."
        );

        const segmentLength =
            buffer.readUInt16BE(offset);

        requireCondition(
            segmentLength >= 2 &&
            offset + segmentLength <= buffer.length,
            "Invalid JPEG segment length."
        );

        if (JPEG_SOF_MARKERS.has(marker)) {
            requireCondition(
                segmentLength >= 8,
                "Truncated JPEG frame header."
            );

            const components = buffer[offset + 7];

            requireCondition(
                components > 0 &&
                segmentLength === 8 + 3 * components,
                "Invalid JPEG frame component count."
            );

            return {
                width: buffer.readUInt16BE(offset + 5),
                height: buffer.readUInt16BE(offset + 3),
            };
        }

        offset += segmentLength;
    }

    throw new ImageAnalysisError(
        "JPEG frame dimensions not found."
    );
}

function readVp8Dimensions(buffer, offset, size) {
    requireCondition(
        size >= 10,
        "Truncated WebP VP8 header."
    );

    requireCondition(
        (buffer[offset] & 1) === 0 &&
        buffer[offset + 3] === 0x9d &&
        buffer[offset + 4] === 0x01 &&
        buffer[offset + 5] === 0x2a,
        "Invalid WebP VP8 key frame."
    );

    return {
        width:
            buffer.readUInt16LE(offset + 6) & 0x3fff,
        height:
            buffer.readUInt16LE(offset + 8) & 0x3fff,
    };
}

function readVp8lDimensions(buffer, offset, size) {
    requireCondition(
        size >= 5,
        "Truncated WebP VP8L header."
    );

    requireCondition(
        buffer[offset] === 0x2f,
        "Invalid WebP VP8L signature."
    );

    const bits = buffer.readUInt32LE(offset + 1);

    requireCondition(
        (bits >>> 29) === 0,
        "Unsupported WebP VP8L version."
    );

    return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
    };
}

function readVp8xDimensions(buffer, offset, size) {
    requireCondition(
        size === 10,
        "Invalid WebP VP8X header length."
    );

    return {
        width: buffer.readUIntLE(offset + 4, 3) + 1,
        height: buffer.readUIntLE(offset + 7, 3) + 1,
    };
}

function readWebpDimensions(buffer) {
    requireCondition(
        buffer.length >= 20,
        "Truncated WebP container."
    );

    const declaredSize =
        buffer.readUInt32LE(4) + 8;

    requireCondition(
        declaredSize === buffer.length,
        "WebP container size mismatch."
    );

    let offset = 12;

    while (offset < declaredSize) {
        requireCondition(
            offset + 8 <= declaredSize,
            "Truncated WebP chunk header."
        );

        const type = buffer.toString(
            "ascii",
            offset,
            offset + 4
        );

        const size =
            buffer.readUInt32LE(offset + 4);

        const dataOffset = offset + 8;
        const nextOffset =
            dataOffset + size + (size % 2);

        requireCondition(
            nextOffset <= declaredSize,
            "Invalid WebP chunk length."
        );

        switch (type) {
            case "VP8 ":
                return readVp8Dimensions(
                    buffer,
                    dataOffset,
                    size
                );

            case "VP8L":
                return readVp8lDimensions(
                    buffer,
                    dataOffset,
                    size
                );

            case "VP8X":
                return readVp8xDimensions(
                    buffer,
                    dataOffset,
                    size
                );
        }

        offset = nextOffset;
    }

    throw new ImageAnalysisError(
        "WebP image dimensions not found."
    );
}

function validateDimensions(width, height) {
    if (
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        width <= 0 ||
        height <= 0 ||
        width > MAX_DIMENSION ||
        height > MAX_DIMENSION ||
        width * height > MAX_PIXEL_COUNT
    ) {
        throw new ImageAnalysisError(
            "Invalid or excessive image dimensions.",
            "INVALID_IMAGE_DIMENSIONS"
        );
    }
}

export function analyzeImage(buffer, contentType) {
    if (
        typeof contentType !== "string" ||
        !Object.values(CONTENT_TYPES).includes(contentType)
    ) {
        throw new TypeError(
            "Unsupported declared image content type."
        );
    }

    const format = detectImageFormat(buffer);
    const detectedContentType = CONTENT_TYPES[format];

    if (detectedContentType !== contentType) {
        throw new ImageAnalysisError(
            "Image signature does not match content type.",
            "IMAGE_CONTENT_TYPE_MISMATCH"
        );
    }

    let dimensions;

    switch (format) {
        case "jpeg":
            dimensions = readJpegDimensions(buffer);
            break;

        case "png":
            dimensions = readPngDimensions(buffer);
            break;

        case "webp":
            dimensions = readWebpDimensions(buffer);
            break;
    }

    const { width, height } = dimensions;

    validateDimensions(width, height);

    const pixelCount = width * height;

    return {
        format,
        contentType: detectedContentType,
        width,
        height,
        sizeBytes: buffer.byteLength,
        pixelCount,
        aspectRatio: width / height,
        bytesPerPixel: buffer.byteLength / pixelCount,
    };
}
