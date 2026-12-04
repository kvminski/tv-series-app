import { Router } from "express";
import { resolve, join } from "node:path";
import { lstat } from "node:fs/promises";

import { loadMetadataConfig } from "../../metadata/config.js";
import { ApiError } from "../errors.js";

const router = Router();

const MIME_TYPES = Object.freeze({
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
});

function artworkNotFound() {
    return new ApiError(
        404,
        "ARTWORK_NOT_FOUND",
        "Artwork not found"
    );
}

router.get("/:provider/:prefix/:filename", async (req, res, next) => {
    try {
        const { provider, prefix, filename } = req.params;
        const config = loadMetadataConfig();

        const match = /^([a-f0-9]{64})\.(jpg|png|webp)$/.exec(filename);

        if (
            provider !== "tmdb" ||
            provider !== config.displayProvider ||
            !/^[a-f0-9]{2}$/.test(prefix) ||
            !match ||
            match[1].slice(0, 2) !== prefix
        ) {
            throw artworkNotFound();
        }

        const root = resolve(config.artworkStorageDir);
        const providerDir = join(root, provider);
        const prefixDir = join(providerDir, prefix);
        const filePath = join(prefixDir, filename);

        for (const directory of [root, providerDir, prefixDir]) {
            const info = await lstat(directory);

            if (!info.isDirectory() || info.isSymbolicLink()) {
                throw artworkNotFound();
            }
        }

        const info = await lstat(filePath);

        if (
            !info.isFile() ||
            info.isSymbolicLink() ||
            info.size < 1 ||
            info.size > 5 * 1024 * 1024
        ) {
            throw artworkNotFound();
        }

        res.sendFile(filePath, {
            dotfiles: "deny",
            maxAge: "365d",
            immutable: true,
            headers: {
                "Content-Type": MIME_TYPES[match[2]],
                "X-Content-Type-Options": "nosniff",
            },
        }, error => {
            if (error) {
                next(
                    error.code === "ENOENT"
                        ? artworkNotFound()
                        : error
                );
            }
        });
    } catch (error) {
        next(
            error.code === "ENOENT" ||
            error.code === "ENOTDIR"
                ? artworkNotFound()
                : error
        );
    }
});

export default router;