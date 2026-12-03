
export function normalizeTitle(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const normalized = value
        .normalize('NFC')
        .trim()
        .replace(/\s+/gu, ' ')
        .toLowerCase()
        .normalize('NFC');

    return normalized.length > 0
        ? normalized
        : null;
}

export function normalizeTitles(values) {
    if (!Array.isArray(values)) {
        return [];
    }

    const normalized = values
        .map(normalizeTitle)
        .filter((title) => title !== null);

    return [...new Set(normalized)];
}

export function collectSourceTitles(source) {
    const alternativeTitles = Array.isArray(
        source?.alternativeTitles
    )
        ? source.alternativeTitles
        : [];

    return normalizeTitles([
        source?.primaryTitle,
        source?.originalTitle,
        ...alternativeTitles
    ]);
}

export function collectProviderTitles(candidate) {
    return normalizeTitles([
        candidate?.name,
        candidate?.originalName
    ]);
}

export function compareTitles(source, candidate) {
    const sourceTitles = collectSourceTitles(source);

    const providerTitles = collectProviderTitles(
        candidate
    );

    const comparable =
        sourceTitles.length > 0 &&
        providerTitles.length > 0;

    const providerTitleSet = new Set(providerTitles);

    const matchingTitles = sourceTitles.filter(
        (title) => providerTitleSet.has(title)
    );

    return {
        comparable,
        matched: matchingTitles.length > 0,
        sourceTitles,
        providerTitles,
        matchingTitles
    };
}
