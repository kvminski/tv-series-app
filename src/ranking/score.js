import { RANKING_CONFIG } from './config.js';

function validateNumber(name, value, min, max = Infinity) {
    if (
        !Number.isFinite(value)
        || value < min
        || value > max
    ) {
        throw new RangeError(
            `${name} must be a finite number between ${min} and ${max}.`
        );
    }
}

function validateCount(name, value) {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new RangeError(
            `${name} must be a non-negative safe integer.`
        );
    }
}

export function calculateBayesianRating(
    averageRating,
    numVotes,
    referenceRating
) {
    validateNumber('averageRating', averageRating, 0, 10);
    validateCount('numVotes', numVotes);
    validateNumber('referenceRating', referenceRating, 0, 10);

    const { bayesianWeight } = RANKING_CONFIG;

    return (
        averageRating * numVotes
        + referenceRating * bayesianWeight
    ) / (
        numVotes + bayesianWeight
    );
}

export function calculatePopularityBonus(numVotes) {
    validateCount('numVotes', numVotes);

    const {
        popularityWeight,
        popularityScale,
    } = RANKING_CONFIG;

    return popularityWeight * Math.log10(
        1 + numVotes / popularityScale
    );
}

export function calculateLengthBonus(episodeCount) {
    validateCount('episodeCount', episodeCount);

    const {
        lengthWeight,
        lengthScale,
        episodeCap,
    } = RANKING_CONFIG;

    const cappedEpisodeCount = Math.min(
        episodeCount,
        episodeCap
    );

    return lengthWeight * Math.log10(
        1 + cappedEpisodeCount / lengthScale
    );
}

export function calculateRankingScore({
    averageRating,
    numVotes,
    episodeCount,
    referenceRating,
}) {
    const bayesianRating = calculateBayesianRating(
        averageRating,
        numVotes,
        referenceRating
    );

    const popularityBonus = calculatePopularityBonus(
        numVotes
    );

    const lengthBonus = calculateLengthBonus(
        episodeCount
    );

    const rankingScore =
        bayesianRating
        + popularityBonus
        + lengthBonus;

    return {
        bayesianRating,
        popularityBonus,
        lengthBonus,
        rankingScore,
    };
}