
import { decideMatch } from './decision.js';
import { normalizeTitle } from './titles.js';
import {
    normalizeYear,
    extractYear
} from './years.js';

function isObject(value) {
    return (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
    );
}

function validateSource(source) {
    if (!isObject(source)) {
        throw new TypeError(
            'Matching source must be an object.'
        );
    }

    if (
        typeof source.imdbId !== 'string' ||
        !/^tt\d{7,}$/.test(source.imdbId) ||
        /\s/.test(source.imdbId)
    ) {
        throw new TypeError(
            'Invalid IMDb source identifier.'
        );
    }

    if (normalizeTitle(source.primaryTitle) === null) {
        throw new TypeError(
            'Invalid source primary title.'
        );
    }

    if (
        source.originalTitle != null &&
        normalizeTitle(source.originalTitle) === null
    ) {
        throw new TypeError(
            'Invalid source original title.'
        );
    }

    if (
        source.startYear != null &&
        normalizeYear(source.startYear) === null
    ) {
        throw new TypeError(
            'Invalid source release year.'
        );
    }

    if (source.alternativeTitles !== undefined) {
        if (
            !Array.isArray(source.alternativeTitles) ||
            !Array.from(source.alternativeTitles).every(
                (title) => normalizeTitle(title) !== null
            )
        ) {
            throw new TypeError(
                'Invalid source alternative titles.'
            );
        }
    }
}

function validateProvider(provider) {
    if (
        !isObject(provider) ||
        typeof provider.name !== 'string' ||
        provider.name.trim().length === 0 ||
        provider.name !== provider.name.trim()
    ) {
        throw new TypeError(
            'Invalid metadata provider.'
        );
    }

    if (
        typeof provider.findByImdbId !== 'function'
    ) {
        throw new TypeError(
            'Provider must implement findByImdbId.'
        );
    }
}

function validateCandidates(candidates, providerName) {
    if (!Array.isArray(candidates)) {
        throw new TypeError(
            'Provider candidates must be an array.'
        );
    }

    const providerIds = new Set();

    for (const candidate of candidates) {
        if (!isObject(candidate)) {
            throw new TypeError(
                'Invalid provider candidate.'
            );
        }

        if (candidate.provider !== providerName) {
            throw new TypeError(
                'Candidate provider identity mismatch.'
            );
        }

        if (
            !Number.isSafeInteger(candidate.providerId) ||
            candidate.providerId <= 0
        ) {
            throw new TypeError(
                'Invalid candidate provider identifier.'
            );
        }

        if (providerIds.has(candidate.providerId)) {
            throw new TypeError(
                'Duplicate candidate provider identifier.'
            );
        }

        providerIds.add(candidate.providerId);

        if (
            candidate.name != null &&
            normalizeTitle(candidate.name) === null
        ) {
            throw new TypeError(
                'Invalid candidate name.'
            );
        }

        if (
            candidate.originalName != null &&
            normalizeTitle(candidate.originalName) === null
        ) {
            throw new TypeError(
                'Invalid candidate original name.'
            );
        }

        if (
            candidate.firstAirDate != null &&
            extractYear(candidate.firstAirDate) === null
        ) {
            throw new TypeError(
                'Invalid candidate first air date.'
            );
        }
    }
}

export async function matchSeries(source, provider) {
    validateSource(source);
    validateProvider(provider);

    const candidates = await provider.findByImdbId(
        source.imdbId
    );

    validateCandidates(
        candidates,
        provider.name
    );

    return decideMatch(
        source,
        candidates
    );
}
