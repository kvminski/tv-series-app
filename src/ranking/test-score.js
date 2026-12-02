import test from 'node:test';
import assert from 'node:assert/strict';

import {
    calculateBayesianRating,
    calculatePopularityBonus,
    calculateLengthBonus,
    calculateRankingScore,
} from './score.js';

const REFERENCE_RATING = 6.8580;
const EPSILON = 1e-10;

function assertAlmostEqual(actual, expected) {
    assert.ok(
        Math.abs(actual - expected) <= EPSILON,
        `Expected ${expected}, received ${actual}.`
    );
}

// Bayesian rating

test('Bayesian rating equals reference rating with zero votes', () => {
    const result = calculateBayesianRating(
        9.5,
        0,
        REFERENCE_RATING
    );

    assertAlmostEqual(result, REFERENCE_RATING);
});

test('Bayesian rating equals title rating when both ratings match', () => {
    const result = calculateBayesianRating(
        REFERENCE_RATING,
        1000,
        REFERENCE_RATING
    );

    assertAlmostEqual(result, REFERENCE_RATING);
});

test('Bayesian rating reduces the impact of a small number of votes', () => {
    const result = calculateBayesianRating(
        10,
        5,
        REFERENCE_RATING
    );

    assert.ok(result > REFERENCE_RATING);
    assert.ok(result < 7);
});

test('Bayesian rating approaches title rating with many votes', () => {
    const result = calculateBayesianRating(
        9.5,
        1_000_000,
        REFERENCE_RATING
    );

    assert.ok(result > 9.47);
    assert.ok(result < 9.5);
});

test('Bayesian rating pulls low ratings toward reference rating', () => {
    const result = calculateBayesianRating(
        2,
        100,
        REFERENCE_RATING
    );

    assert.ok(result > 2);
    assert.ok(result < REFERENCE_RATING);
});

test('Bayesian rating rejects invalid title ratings', () => {
    for (const value of [-1, 11, NaN, Infinity, '9.5', null]) {
        assert.throws(
            () => calculateBayesianRating(
                value,
                1000,
                REFERENCE_RATING
            ),
            RangeError
        );
    }
});

test('Bayesian rating rejects invalid reference ratings', () => {
    for (const value of [-1, 11, NaN, Infinity, '6.858', null]) {
        assert.throws(
            () => calculateBayesianRating(9, 1000, value),
            RangeError
        );
    }
});

test('Bayesian rating rejects invalid vote counts', () => {
    for (const value of [-1, 1.5, NaN, Infinity, '1000', null]) {
        assert.throws(
            () => calculateBayesianRating(
                9,
                value,
                REFERENCE_RATING
            ),
            RangeError
        );
    }
});

// Popularity bonus

test('Popularity bonus is zero with zero votes', () => {
    assert.equal(calculatePopularityBonus(0), 0);
});

test('Popularity bonus increases with vote count', () => {
    assert.ok(
        calculatePopularityBonus(1000)
        < calculatePopularityBonus(10_000)
    );

    assert.ok(
        calculatePopularityBonus(10_000)
        < calculatePopularityBonus(100_000)
    );
});

test('Popularity bonus uses logarithmic scaling', () => {
    assertAlmostEqual(
        calculatePopularityBonus(90_000),
        0.5
    );

    assertAlmostEqual(
        calculatePopularityBonus(990_000),
        1
    );
});

test('Popularity bonus has diminishing marginal returns', () => {
    const firstIncrease =
        calculatePopularityBonus(10_000)
        - calculatePopularityBonus(0);

    const secondIncrease =
        calculatePopularityBonus(20_000)
        - calculatePopularityBonus(10_000);

    assert.ok(firstIncrease > secondIncrease);
});

test('Popularity bonus rejects invalid vote counts', () => {
    for (const value of [-1, 1.5, NaN, Infinity, '1000', null]) {
        assert.throws(
            () => calculatePopularityBonus(value),
            RangeError
        );
    }
});

// Length bonus

test('Length bonus is zero with zero episodes', () => {
    assert.equal(calculateLengthBonus(0), 0);
});

test('Length bonus increases below the episode cap', () => {
    assert.ok(
        calculateLengthBonus(5)
        < calculateLengthBonus(10)
    );

    assert.ok(
        calculateLengthBonus(10)
        < calculateLengthBonus(50)
    );

    assert.ok(
        calculateLengthBonus(50)
        < calculateLengthBonus(100)
    );
});

test('Length bonus uses logarithmic scaling', () => {
    assertAlmostEqual(
        calculateLengthBonus(90),
        0.3
    );
});

test('Length bonus is capped at 100 episodes', () => {
    const maximumBonus = calculateLengthBonus(100);

    assertAlmostEqual(
    maximumBonus,
    0.31241780554746745
);

    for (const episodes of [101, 200, 500, 1000, 10_000]) {
        assert.equal(
            calculateLengthBonus(episodes),
            maximumBonus
        );
    }
});

test('Length bonus has diminishing marginal returns', () => {
    const firstIncrease =
        calculateLengthBonus(10)
        - calculateLengthBonus(0);

    const secondIncrease =
        calculateLengthBonus(20)
        - calculateLengthBonus(10);

    assert.ok(firstIncrease > secondIncrease);
});

test('Length bonus rejects invalid episode counts', () => {
    for (const value of [-1, 1.5, NaN, Infinity, '100', null]) {
        assert.throws(
            () => calculateLengthBonus(value),
            RangeError
        );
    }
});

// Complete ranking score

test('Ranking score equals the sum of all components', () => {
    const result = calculateRankingScore({
        averageRating: 9,
        numVotes: 100_000,
        episodeCount: 50,
        referenceRating: REFERENCE_RATING,
    });

    assertAlmostEqual(
        result.rankingScore,
        result.bayesianRating
        + result.popularityBonus
        + result.lengthBonus
    );
});

test('Ranking score matches Breaking Bad reference results', () => {
    const result = calculateRankingScore({
        averageRating: 9.5,
        numVotes: 2_710_697,
        episodeCount: 62,
        referenceRating: REFERENCE_RATING,
    });

    assertAlmostEqual(
        result.bayesianRating,
        9.490289253084779
    );

    assertAlmostEqual(
        result.popularityBonus,
        1.217340088869426
    );

    assertAlmostEqual(
        result.lengthBonus,
        0.2571997489293805
    );

    assertAlmostEqual(
        result.rankingScore,
        10.964829090883585
    );
});

test('Ranking score supports titles without episodes', () => {
    const result = calculateRankingScore({
        averageRating: 8,
        numVotes: 10_000,
        episodeCount: 0,
        referenceRating: REFERENCE_RATING,
    });

    assert.equal(result.lengthBonus, 0);
    assert.ok(Number.isFinite(result.rankingScore));
});

test('Ranking score equals reference rating with zero votes and episodes', () => {
    const result = calculateRankingScore({
        averageRating: 9.5,
        numVotes: 0,
        episodeCount: 0,
        referenceRating: REFERENCE_RATING,
    });

    assertAlmostEqual(
        result.rankingScore,
        REFERENCE_RATING
    );
});

test('Ranking score increases with rating when other inputs match', () => {
    const input = {
        numVotes: 100_000,
        episodeCount: 50,
        referenceRating: REFERENCE_RATING,
    };

    const lower = calculateRankingScore({
        ...input,
        averageRating: 8,
    });

    const higher = calculateRankingScore({
        ...input,
        averageRating: 9,
    });

    assert.ok(higher.rankingScore > lower.rankingScore);
});

test('Ranking score rejects missing input values', () => {
    const validInput = {
        averageRating: 9,
        numVotes: 1000,
        episodeCount: 50,
        referenceRating: REFERENCE_RATING,
    };

    for (const key of Object.keys(validInput)) {
        const input = { ...validInput };

        delete input[key];

        assert.throws(
            () => calculateRankingScore(input),
            RangeError
        );
    }
});