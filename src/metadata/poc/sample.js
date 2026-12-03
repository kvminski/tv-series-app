import {
    CATALOGUE_LIMITS,
    POC_CONFIG
} from './config.js';

function validateRankings(rankings) {
    if (!(rankings instanceof Map)) {
        throw new TypeError(
            'Rankings must be a Map.'
        );
    }

    if (
        rankings.size !==
        Object.keys(CATALOGUE_LIMITS).length
    ) {
        throw new Error(
            'Invalid ranking count.'
        );
    }

    for (
        const [ranking, limit]
        of Object.entries(CATALOGUE_LIMITS)
    ) {
        const items = rankings.get(ranking);

        if (
            !Array.isArray(items) ||
            items.length !== limit
        ) {
            throw new Error(
                `Invalid ranking size: ${ranking}.`
            );
        }

        const uniqueIds = new Set();

        for (const [index, item] of items.entries()) {
            if (
                !item ||
                typeof item.imdb_id !== 'string' ||
                !/^tt\d{7,}$/.test(item.imdb_id) ||
                item.rank !== index + 1
            ) {
                throw new Error(
                    `Invalid ranking item: ${ranking}.`
                );
            }

            if (uniqueIds.has(item.imdb_id)) {
                throw new Error(
                    `Duplicate ranking item: ${ranking}.`
                );
            }

            uniqueIds.add(item.imdb_id);
        }
    }
}

function findClosestCandidate(
    items,
    selectedIds,
    midpoint
) {
    return items
        .filter(
            (item) => !selectedIds.has(item.imdb_id)
        )
        .sort(
            (a, b) =>
                Math.abs(a.rank - midpoint) -
                Math.abs(b.rank - midpoint) ||
                a.rank - b.rank
        )[0] ?? null;
}

export function selectSample(rankings) {
    validateRankings(rankings);

    const selectedIds = new Set();
    const sample = [];

    for (const ranking of Object.keys(CATALOGUE_LIMITS)) {
        const items = rankings.get(ranking);

        const intervalSize =
            items.length / POC_CONFIG.samplesPerRanking;

        if (!Number.isInteger(intervalSize)) {
            throw new Error(
                `Invalid interval size: ${ranking}.`
            );
        }

        const pendingIntervals = [];

        function selectItem(item, interval, fallback) {
            selectedIds.add(item.imdb_id);

            sample.push({
                ...item,
                selectionRanking: ranking,
                selectionInterval: interval,
                fallback
            });
        }

        for (
            let index = 0;
            index < POC_CONFIG.samplesPerRanking;
            index++
        ) {
            const start = index * intervalSize;
            const end = start + intervalSize;
            const midpoint = (start + 1 + end) / 2;

            const candidate = findClosestCandidate(
                items.slice(start, end),
                selectedIds,
                midpoint
            );

            if (candidate === null) {
                pendingIntervals.push({
                    interval: index + 1,
                    midpoint
                });

                continue;
            }

            selectItem(
                candidate,
                index + 1,
                false
            );
        }

        for (
            const { interval, midpoint }
            of pendingIntervals
        ) {
            const candidate = findClosestCandidate(
                items,
                selectedIds,
                midpoint
            );

            if (candidate === null) {
                throw new Error(
                    `Unable to complete sample: ${ranking}.`
                );
            }

            selectItem(
                candidate,
                interval,
                true
            );
        }
    }

    if (
        sample.length !== POC_CONFIG.sampleSize ||
        selectedIds.size !== POC_CONFIG.sampleSize
    ) {
        throw new Error(
            'Invalid final sample size.'
        );
    }

    return sample;
}
