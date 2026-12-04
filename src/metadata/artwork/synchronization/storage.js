
import {
    mkdir,
    lstat,
    open,
    link,
    unlink,
    statfs,
    rename,
} from "node:fs/promises";

import { constants } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, dirname, resolve, sep } from "node:path";

import {
    validateDownloadedArtwork,
    calculateContentHash,
} from "./validation.js";

async function ensureDirectory(path) {
    await mkdir(path, { recursive: true });

    const info = await lstat(path);

    if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new Error("Unsafe artwork directory");
    }
}

export async function checkArtworkDiskSpace(config) {
    const stats = await statfs(config.storageDir, {
        bigint: true,
    });

    const availableBytes = stats.bavail * stats.bsize;

    if (availableBytes < BigInt(config.minFreeDiskBytes)) {
        throw new Error("Insufficient artwork disk space");
    }

    return availableBytes;
}

async function verifyExistingFile(path, metadata) {
    const file = await open(
        path,
        constants.O_RDONLY |
        constants.O_NOFOLLOW |
        constants.O_NONBLOCK
    );

    try {
        const info = await file.stat();

        if (
            !info.isFile() ||
            info.size !== metadata.sizeBytes
        ) {
            throw new Error("Existing artwork size mismatch");
        }

        const buffer = Buffer.alloc(metadata.sizeBytes);
        let offset = 0;

        while (offset < buffer.length) {
            const { bytesRead } = await file.read(
                buffer,
                offset,
                buffer.length - offset,
                offset
            );

            if (bytesRead === 0) {
                throw new Error("Incomplete artwork file");
            }

            offset += bytesRead;
        }

        if (
            calculateContentHash(buffer) !==
            metadata.contentHash
        ) {
            throw new Error("Existing artwork hash mismatch");
        }
    } finally {
        await file.close();
    }
}

export async function storeArtworkFile(
    download,
    config,
    { repair = false } = {}
) {
    if (
        config.dryRun !== false ||
        config.syncEnabled !== true ||
        config.confirmed !== true
    ) {
        throw new Error("Artwork storage is not authorized");
    }

    const metadata = validateDownloadedArtwork(
        download,
        {
            ...config,
            normalizeDownloadedContentType: true,
        }
    );

    const root = resolve(config.storageDir);
    const temporaryDir = join(root, ".tmp");
    const providerDir = join(root, config.provider);

    const destination = resolve(
        root,
        metadata.storagePath
    );

    if (!destination.startsWith(root + sep)) {
        throw new Error("Unsafe artwork storage path");
    }

    await ensureDirectory(root);
    await ensureDirectory(temporaryDir);
    await ensureDirectory(providerDir);
    await ensureDirectory(dirname(destination));

    await checkArtworkDiskSpace(config);

    try {
        await verifyExistingFile(destination, metadata);

        return {
            ...metadata,
            created: false,
        };
    } catch (error) {
        if (error.code !== "ENOENT") {
            const repairable = [
                "Existing artwork size mismatch",
                "Existing artwork hash mismatch",
                "Incomplete artwork file",
            ].includes(error.message);

            if (!repair || !repairable) {
                throw error;
            }

            const info = await lstat(destination);

            if (!info.isFile() || info.isSymbolicLink()) {
                throw new Error("Unsafe artwork repair target");
            }
        }
    }

    const temporaryPath = join(
        temporaryDir,
        `${randomUUID()}.part`
    );

    const file = await open(
        temporaryPath,
        "wx",
        0o644
    );

    try {
        try {
            await file.writeFile(download.buffer);
            await file.sync();
        } finally {
            await file.close();
        }

        await verifyExistingFile(
            temporaryPath,
            metadata
        );

        let created = true;
        let repaired = false;

        try {
            await link(temporaryPath, destination);
        } catch (error) {
            if (error.code !== "EEXIST") {
                throw error;
            }

            created = false;

            if (repair) {
                try {
                    await verifyExistingFile(destination, metadata);
                } catch (verificationError) {
                    const repairable = [
                        "Existing artwork size mismatch",
                        "Existing artwork hash mismatch",
                        "Incomplete artwork file",
                    ].includes(verificationError.message);

                    if (!repairable) {
                        throw verificationError;
                    }

                    const info = await lstat(destination);

                    if (!info.isFile() || info.isSymbolicLink()) {
                        throw new Error("Unsafe artwork repair target");
                    }

                    await rename(temporaryPath, destination);
                    repaired = true;
                }
            }
        }

        await verifyExistingFile(
            destination,
            metadata
        );

        return {
            ...metadata,
            created,
            repaired,
        };
    } finally {
        try {
            await unlink(temporaryPath);
        } catch (error) {
            if (error.code !== "ENOENT") {
                throw error;
            }
        }
    }
}
