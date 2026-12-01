import test from 'node:test';
import assert from 'node:assert/strict';

import {
    validateMinimumCounts,
    validateCountsDrop,
} from './validate.js';

const MINIMUM_COUNTS = {
    titles: 300_000,
    titleGenres: 400_000,
    ratings: 100_000,
    aliases: 1_000_000,
};

const CURRENT_COUNTS = {
    titles: 400_000,
    titleGenres: 500_000,
    ratings: 150_000,
    aliases: 1_200_000,
};

// Minimum counts

test('Minimum counts: values above minimum are accepted', () => {
    assert.doesNotThrow(() => {
        validateMinimumCounts(CURRENT_COUNTS);
    });
});

test('Minimum counts: exact minimum values are accepted', () => {
    assert.doesNotThrow(() => {
        validateMinimumCounts(MINIMUM_COUNTS);
    });
});

for (const [key, minimum] of Object.entries(MINIMUM_COUNTS)) {
    test(`Minimum counts: insufficient ${key} are rejected`, () => {
        const counts = {
            ...MINIMUM_COUNTS,
            [key]: minimum - 1,
        };

        assert.throws(
            () => validateMinimumCounts(counts),
            {
                message: `Insufficient ${key}: expected at least ${minimum}, got ${minimum - 1}`,
            }
        );
    });
}

test('Minimum counts: empty dataset is rejected', () => {
    const counts = {
        titles: 0,
        titleGenres: 0,
        ratings: 0,
        aliases: 0,
    };

    assert.throws(
        () => validateMinimumCounts(counts),
        {
            message: 'Insufficient titles: expected at least 300000, got 0',
        }
    );
});

// Counts drop

test('Counts drop: unchanged counts are accepted', () => {
    assert.doesNotThrow(() => {
        validateCountsDrop(
            CURRENT_COUNTS,
            CURRENT_COUNTS
        );
    });
});

test('Counts drop: increased counts are accepted', () => {
    const stagingCounts = {
        titles: 410_000,
        titleGenres: 510_000,
        ratings: 160_000,
        aliases: 1_210_000,
    };

    assert.doesNotThrow(() => {
        validateCountsDrop(
            CURRENT_COUNTS,
            stagingCounts
        );
    });
});

for (const [key, current] of Object.entries(CURRENT_COUNTS)) {
    const boundary = current * 95 / 100;

    test(`Counts drop: ${key} just below 5% is accepted`, () => {
        const stagingCounts = {
            ...CURRENT_COUNTS,
            [key]: boundary + 1,
        };

        assert.doesNotThrow(() => {
            validateCountsDrop(
                CURRENT_COUNTS,
                stagingCounts
            );
        });
    });

    test(`Counts drop: ${key} exactly 5% is accepted`, () => {
        const stagingCounts = {
            ...CURRENT_COUNTS,
            [key]: boundary,
        };

        assert.doesNotThrow(() => {
            validateCountsDrop(
                CURRENT_COUNTS,
                stagingCounts
            );
        });
    });

    test(`Counts drop: ${key} above 5% is rejected`, () => {
        const stagingCounts = {
            ...CURRENT_COUNTS,
            [key]: boundary - 1,
        };

        assert.throws(
            () => validateCountsDrop(
                CURRENT_COUNTS,
                stagingCounts
            ),
            {
                message: new RegExp(`^Unexpected drop in ${key}:`),
            }
        );
    });
}

test('Counts drop: complete data loss is rejected', () => {
    const stagingCounts = {
        titles: 0,
        titleGenres: 0,
        ratings: 0,
        aliases: 0,
    };

    assert.throws(
        () => validateCountsDrop(
            CURRENT_COUNTS,
            stagingCounts
        ),
        {
            message: 'Unexpected drop in titles: 100.00% (current: 400000, incoming: 0)',
        }
    );
});

test('Counts drop: initial import into empty database is accepted', () => {
    const currentCounts = {
        titles: 0,
        titleGenres: 0,
        ratings: 0,
        aliases: 0,
    };

    assert.doesNotThrow(() => {
        validateCountsDrop(
            currentCounts,
            CURRENT_COUNTS
        );
    });
});