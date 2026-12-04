
import pool from "../../../db.js";

import {
    withTransaction,
    repositories,
} from "../../persistence/index.js";

import { storeArtworkFile } from "./storage.js";

export async function persistDownloadedArtwork(
    task,
    download,
    config,
    { database = pool } = {}
) {
    if (
        config.dryRun !== false ||
        config.syncEnabled !== true ||
        config.confirmed !== true
    ) {
        throw new Error("Artwork persistence is not authorized");
    }

    if (
        !task ||
        task.provider !== config.provider ||
        !Array.isArray(task.references) ||
        task.references.length === 0 ||
        download.url !== task.url
    ) {
        throw new Error("Invalid artwork persistence task");
    }

    const providerId = task.references[0].providerId;
    const referenceIds = new Set();

    for (const reference of task.references) {
        if (
            reference.provider !== config.provider ||
            reference.providerId !== providerId ||
            reference.provider_path !== task.path ||
            reference.variant !== task.variant ||
            !config.types.includes(reference.artwork_type)
        ) {
            throw new Error("Artwork reference mismatch");
        }

        if (referenceIds.has(String(reference.id))) {
            throw new Error("Duplicate artwork reference");
        }

        referenceIds.add(String(reference.id));
    }

    const stored = await storeArtworkFile(
        download,
        config,
        { repair: true }
    );

    return withTransaction(async client => {
        const file = await repositories.artwork
            .registerArtworkFile(
                client,
                providerId,
                stored
            );

        const references = [];

        for (const reference of task.references) {
            const attached = await repositories.artwork
                .attachArtworkFile(
                    client,
                    reference.mappingId,
                    reference.mappingRevision,
                    reference.id,
                    file.id,
                    reference.provider_path,
                    reference.variant
                );

            references.push(attached);
        }

        return {
            file,
            references,
            created: stored.created,
            repaired: stored.repaired ?? false,
            attachedReferences: references.length,
        };
    }, database);
}
