
import { buildArtworkUrl } from "../plan.js";

export function buildSyncDownloadPlan(references, config) {
    if (!Array.isArray(references)) {
        throw new TypeError("Invalid artwork references");
    }

    const tasksByUrl = new Map();
    const referenceIds = new Set();

    for (const reference of references) {
        if (
            reference.provider !== config.provider ||
            !config.types.includes(reference.artwork_type)
        ) {
            throw new Error("Artwork reference configuration mismatch");
        }

        if (referenceIds.has(String(reference.id))) {
            throw new Error("Duplicate artwork reference");
        }

        referenceIds.add(String(reference.id));

        const url = buildArtworkUrl(
            reference.artwork_type,
            reference.variant,
            reference.provider_path
        );

        let task = tasksByUrl.get(url);

        if (!task) {
            task = {
                url,
                provider: reference.provider,
                path: reference.provider_path,
                variant: reference.variant,
                references: [],
            };

            tasksByUrl.set(url, task);
        }

        task.references.push(reference);
    }

    const tasks = [...tasksByUrl.values()];

    if (tasks.length > config.maxRequests) {
        throw new Error("Artwork request budget exceeded");
    }

    return {
        tasks,

        statistics: {
            totalReferences: references.length,
            plannedRequests: tasks.length,
            duplicateRequestsAvoided:
                references.length - tasks.length,

            deduplicationRate:
                references.length === 0
                    ? 0
                    : (references.length - tasks.length) /
                        references.length,
        },
    };
}
