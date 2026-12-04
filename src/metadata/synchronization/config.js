
import {
    loadMetadataConfig,
    SUPPORTED_METADATA_PROVIDERS,
} from "../config.js";

export const SYNC_OPERATIONS = Object.freeze([
    "matching",
    "metadata",
    "full",
]);

export const SYNC_LIMITS = Object.freeze({
    pilotSize: 10,
    maxSeries: 1000,
});

export function createSyncConfig(
    {
        provider = "tmdb",
        operation = "full",
        limit = SYNC_LIMITS.pilotSize,
        dryRun = true,
        confirmed = false,
    } = {},
    env = process.env
) {
    const metadata = loadMetadataConfig(env);

    if (!SUPPORTED_METADATA_PROVIDERS.includes(provider)) {
        throw new Error("Unsupported synchronization provider");
    }

    if (!SYNC_OPERATIONS.includes(operation)) {
        throw new Error("Unsupported synchronization operation");
    }

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > SYNC_LIMITS.maxSeries
    ) {
        throw new Error("Invalid synchronization limit");
    }

    if (
        typeof dryRun !== "boolean" ||
        typeof confirmed !== "boolean"
    ) {
        throw new TypeError("Invalid synchronization execution flags");
    }

    if (!dryRun) {
        if (!metadata.syncEnabled) {
            throw new Error("Metadata synchronization is disabled");
        }

        if (!confirmed) {
            throw new Error("Explicit synchronization confirmation required");
        }
    }

    return Object.freeze({
        ...metadata,
        provider,
        operation,
        limit,
        dryRun,
        confirmed,
    });
}
