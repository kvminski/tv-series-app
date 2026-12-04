const numberFormatter = new Intl.NumberFormat('en-US');

export function formatYears(startYear, endYear) {
    if (startYear === null) {
        return 'Unknown year';
    }

    if (endYear === null) {
        return `${startYear} –`;
    }

    if (startYear === endYear) {
        return String(startYear);
    }

    return `${startYear} – ${endYear}`;
}

export function formatCount(count, label) {
    const formattedCount = numberFormatter.format(count);

    return `${formattedCount} ${label}${count === 1 ? '' : 's'}`;
}

const airDateFormatter = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
});

export function formatAirDate(value) {
    const date = typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(date) ? airDateFormatter.format(date) : null;
}
