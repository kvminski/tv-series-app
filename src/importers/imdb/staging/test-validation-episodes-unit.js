
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    validateEpisodeMinimumCounts,
    validateEpisodeCountsDrop,
    validateEpisodeBasicsCoverage,
} from './validate-episodes.js';

const VALID_COUNTS = {
    episodeLinks: 10_085_364,
    episodeBasics: 10_085_371,
    ratingCandidates: 1_738_319,
    ratedEpisodes: 900_341,
    titlesWithEpisodes: 245_284,
    matchedBasics: 10_085_364,
};

const MINIMUM_COUNTS = {
    episodeLinks: 9_000_000,
    episodeBasics: 9_000_000,
    ratingCandidates: 1_500_000,
    ratedEpisodes: 800_000,
    titlesWithEpisodes: 220_000,
};

const CURRENT_COUNTS = {
    episodeLinks: 10_000_000,
    ratedEpisodes: 900_000,
    titlesWithEpisodes: 240_000,
};

const INVALID_VALUES = [
    undefined,
    null,
    NaN,
    Infinity,
    -Infinity,
    -1,
    1.5,
    '10000000',
    Number.MAX_SAFE_INTEGER + 1,
];

// Minimum counts

test('Episode minimum counts: valid counts are accepted', () => {
    assert.doesNotThrow(() => {
        validateEpisodeMinimumCounts(VALID_COUNTS);
    });
});

test('Episode minimum counts: exact minimums are accepted', () => {
    assert.doesNotThrow(() => {
        validateEpisodeMinimumCounts(MINIMUM_COUNTS);
    });
});

for (const [key, minimum] of Object.entries(MINIMUM_COUNTS)) {
    test(`Episode minimum counts: insufficient ${key} is rejected`, () => {
        const counts = {
            ...VALID_COUNTS,
            [key]: minimum - 1,
        };

        assert.throws(
            () => validateEpisodeMinimumCounts(counts),
            new RegExp(`Insufficient ${key}`)
        );
    });
}

test('Episode minimum counts: empty dataset is rejected', () => {
    const counts = Object.fromEntries(
        Object.keys(MINIMUM_COUNTS).map(key => [key, 0])
    );

    assert.throws(
        () => validateEpisodeMinimumCounts(counts),
        /Insufficient episodeLinks/
    );
});

for (const value of INVALID_VALUES) {
    test(`Episode minimum counts: invalid value ${String(value)} is rejected`, () => {
        const counts = {
            ...VALID_COUNTS,
            episodeLinks: value,
        };

        assert.throws(
            () => validateEpisodeMinimumCounts(counts),
            /Invalid count for episodeLinks/
        );
    });
}

// Counts drop

test('Episode counts drop: unchanged counts are accepted', () => {
    assert.doesNotThrow(() => {
        validateEpisodeCountsDrop(
            CURRENT_COUNTS,
            CURRENT_COUNTS
        );
    });
});

test('Episode counts drop: increased counts are accepted', () => {
    const incoming = {
        episodeLinks: 11_000_000,
        ratedEpisodes: 950_000,
        titlesWithEpisodes: 250_000,
    };

    assert.doesNotThrow(() => {
        validateEpisodeCountsDrop(
            CURRENT_COUNTS,
            incoming
        );
    });
});

for (const key of Object.keys(CURRENT_COUNTS)) {
    const threshold = CURRENT_COUNTS[key] * 0.95;

    test(`Episode counts drop: ${key} just below 5% is accepted`, () => {
        const incoming = {
            ...CURRENT_COUNTS,
            [key]: threshold + 1,
        };

        assert.doesNotThrow(() => {
            validateEpisodeCountsDrop(
                CURRENT_COUNTS,
                incoming
            );
        });
    });

    test(`Episode counts drop: ${key} exactly 5% is accepted`, () => {
        const incoming = {
            ...CURRENT_COUNTS,
            [key]: threshold,
        };

        assert.doesNotThrow(() => {
            validateEpisodeCountsDrop(
                CURRENT_COUNTS,
                incoming
            );
        });
    });

    test(`Episode counts drop: ${key} above 5% is rejected`, () => {
        const incoming = {
            ...CURRENT_COUNTS,
            [key]: threshold - 1,
        };

        assert.throws(
            () => validateEpisodeCountsDrop(
                CURRENT_COUNTS,
                incoming
            ),
            new RegExp(`Unexpected drop in ${key}`)
        );
    });
}

test('Episode counts drop: initial import is accepted', () => {
    const current = {
        episodeLinks: 0,
        ratedEpisodes: 0,
        titlesWithEpisodes: 0,
    };

    assert.doesNotThrow(() => {
        validateEpisodeCountsDrop(
            current,
            VALID_COUNTS
        );
    });
});

test('Episode counts drop: complete data loss is rejected', () => {
    const incoming = {
        episodeLinks: 0,
        ratedEpisodes: 0,
        titlesWithEpisodes: 0,
    };

    assert.throws(
        () => validateEpisodeCountsDrop(
            CURRENT_COUNTS,
            incoming
        ),
        /Unexpected drop in episodeLinks/
    );
});

for (const value of INVALID_VALUES) {
    test(`Episode counts drop: invalid current value ${String(value)} is rejected`, () => {
        const current = {
            ...CURRENT_COUNTS,
            episodeLinks: value,
        };

        assert.throws(
            () => validateEpisodeCountsDrop(
                current,
                VALID_COUNTS
            ),
            /Invalid count for episodeLinks/
        );
    });

    test(`Episode counts drop: invalid incoming value ${String(value)} is rejected`, () => {
        const incoming = {
            ...VALID_COUNTS,
            episodeLinks: value,
        };

        assert.throws(
            () => validateEpisodeCountsDrop(
                CURRENT_COUNTS,
                incoming
            ),
            /Invalid count for episodeLinks/
        );
    });
}

// Basics coverage

test('Episode basics coverage: 100% is accepted', () => {
    assert.doesNotThrow(() => {
        validateEpisodeBasicsCoverage({
            episodeLinks: 10_000_000,
            matchedBasics: 10_000_000,
        });
    });
});

test('Episode basics coverage: just above 99% is accepted', () => {
    assert.doesNotThrow(() => {
        validateEpisodeBasicsCoverage({
            episodeLinks: 10_000_000,
            matchedBasics: 9_900_001,
        });
    });
});

test('Episode basics coverage: exactly 99% is accepted', () => {
    assert.doesNotThrow(() => {
        validateEpisodeBasicsCoverage({
            episodeLinks: 10_000_000,
            matchedBasics: 9_900_000,
        });
    });
});

test('Episode basics coverage: just below 99% is rejected', () => {
    assert.throws(
        () => validateEpisodeBasicsCoverage({
            episodeLinks: 10_000_000,
            matchedBasics: 9_899_999,
        }),
        /Insufficient episode basics coverage/
    );
});

test('Episode basics coverage: 0% is rejected', () => {
    assert.throws(
        () => validateEpisodeBasicsCoverage({
            episodeLinks: 10_000_000,
            matchedBasics: 0,
        }),
        /Insufficient episode basics coverage/
    );
});

test('Episode basics coverage: empty dataset is rejected', () => {
    assert.throws(
        () => validateEpisodeBasicsCoverage({
            episodeLinks: 0,
            matchedBasics: 0,
        }),
        /Invalid episode basics coverage counts/
    );
});

test('Episode basics coverage: more matches than episodes is rejected', () => {
    assert.throws(
        () => validateEpisodeBasicsCoverage({
            episodeLinks: 10_000_000,
            matchedBasics: 10_000_001,
        }),
        /Invalid episode basics coverage counts/
    );
});

for (const value of INVALID_VALUES) {
    test(`Episode basics coverage: invalid total ${String(value)} is rejected`, () => {
        assert.throws(
            () => validateEpisodeBasicsCoverage({
                episodeLinks: value,
                matchedBasics: 9_900_000,
            }),
            /Invalid count for episodeLinks/
        );
    });

    test(`Episode basics coverage: invalid matches ${String(value)} is rejected`, () => {
        assert.throws(
            () => validateEpisodeBasicsCoverage({
                episodeLinks: 10_000_000,
                matchedBasics: value,
            }),
            /Invalid count for matchedBasics/
        );
    });
}
