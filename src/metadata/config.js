
export const SUPPORTED_METADATA_PROVIDERS = Object.freeze([
    "tmdb",
]);

function readBoolean(value, name, defaultValue) {
    if (value === undefined) {
        return defaultValue;
    }

    if (value === "true") {
        return true;
    }

    if (value === "false") {
        return false;
    }

    throw new Error(`${name} must be true or false`);
}

export function loadMetadataConfig(env = process.env) {
    const displayProvider =
        env.METADATA_DISPLAY_PROVIDER ?? "tmdb";

    if (
        displayProvider !== "none" &&
        !SUPPORTED_METADATA_PROVIDERS.includes(displayProvider)
    ) {
        throw new Error("Unsupported metadata display provider");
    }

    const syncEnabled = readBoolean(
        env.METADATA_SYNC_ENABLED,
        "METADATA_SYNC_ENABLED",
        false
    );

    const artworkStorageDir =
        env.ARTWORK_STORAGE_DIR ?? "data/artwork";

    if (
        typeof artworkStorageDir !== "string" ||
        artworkStorageDir.trim() === "" ||
        artworkStorageDir !== artworkStorageDir.trim() ||
        /[\x00-\x1f\x7f]/.test(artworkStorageDir)
    ) {
        throw new Error("Invalid artwork storage directory");
    }

    return Object.freeze({
        displayProvider,
        syncEnabled,
        artworkStorageDir,

        language: "en-US",
        requestDelayMs: 250,
        requestTimeoutMs: 15000,

        maxRetries: 2,
        retryBaseDelayMs: 1000,
        retryBackoffFactor: 2,
        maxRetryDelayMs: 30000,

        includeSpecialSeasons: false,
        maxConcurrentRequests: 1,
    });
}
