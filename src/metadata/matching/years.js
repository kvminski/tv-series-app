
export function normalizeYear(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 9999
    ) {
        return null;
    }

    return value;
}

export function extractYear(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value.length !== 10
    ) {
        return null;
    }

    const year = normalizeYear(
        Number(value.slice(0, 4))
    );

    if (year === null) {
        return null;
    }

    const date = new Date(
        `${value}T00:00:00.000Z`
    );

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {
        return null;
    }

    return year;
}

export function compareYears(source, candidate) {
    const sourceYear = normalizeYear(
        source?.startYear
    );

    const providerYear = extractYear(
        candidate?.firstAirDate
    );

    const comparable =
        sourceYear !== null &&
        providerYear !== null;

    const difference = comparable
        ? Math.abs(sourceYear - providerYear)
        : null;

    return {
        comparable,
        matched: comparable && difference === 0,
        sourceYear,
        providerYear,
        difference
    };
}
