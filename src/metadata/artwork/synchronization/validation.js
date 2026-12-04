
import { createHash } from "node:crypto";

import { analyzeImage, detectImageFormat } from "../image.js";

import {
    buildArtworkStoragePath,
} from "../../repositories/artwork.js";

export function calculateContentHash(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new TypeError("Invalid artwork buffer");
    }

    return createHash("sha256")
        .update(buffer)
        .digest("hex");
}

export function validateDownloadedArtwork(download, config) {
    if (
        !download ||
        !Buffer.isBuffer(download.buffer)
    ) {
        throw new TypeError("Invalid artwork download");
    }

    const { buffer, contentType, sizeBytes } = download;

    if (
        buffer.length === 0 ||
        buffer.length > config.maxImageBytes ||
        sizeBytes !== buffer.length
    ) {
        throw new Error("Invalid artwork size");
    }

    const effectiveContentType =
        config.normalizeDownloadedContentType === true &&
        ["image/jpeg", "image/png", "image/webp"].includes(contentType)
            ? `image/${detectImageFormat(buffer)}`
            : contentType;

    const image = analyzeImage(buffer, effectiveContentType);

    if (image.width > 10000 || image.height > 10000) {
        throw new Error("Artwork dimensions exceed storage limits");
    }

    const contentHash = calculateContentHash(buffer);

    const storagePath = buildArtworkStoragePath(
        config.provider,
        contentHash,
        image.contentType
    );

    return Object.freeze({
        contentHash,
        storagePath,
        mimeType: image.contentType,
        sizeBytes: image.sizeBytes,
        width: image.width,
        height: image.height,
    });
}
