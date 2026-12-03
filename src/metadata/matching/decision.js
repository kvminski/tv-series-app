
import {
    MATCH_STATUS,
    MATCH_REASON
} from './constants.js';

import { compareTitles } from './titles.js';
import { compareYears } from './years.js';

export function decideMatch(source, candidates) {
    if (!Array.isArray(candidates)) {
        throw new TypeError(
            'Matching candidates must be an array.'
        );
    }

    const result = {
        imdbId: source?.imdbId ?? null,
        status: null,
        reasons: [],
        candidateCount: candidates.length,
        candidates: [...candidates],
        matchedCandidate: null,
        evidence: null
    };

    if (candidates.length === 0) {
        return {
            ...result,
            status: MATCH_STATUS.NOT_FOUND,
            reasons: [
                MATCH_REASON.NO_CANDIDATES
            ]
        };
    }

    if (candidates.length > 1) {
        return {
            ...result,
            status: MATCH_STATUS.AMBIGUOUS,
            reasons: [
                MATCH_REASON.MULTIPLE_CANDIDATES
            ]
        };
    }

    const candidate = candidates[0];

    const titleEvidence = compareTitles(
        source,
        candidate
    );

    const yearEvidence = compareYears(
        source,
        candidate
    );

    const evidence = {
        title: titleEvidence,
        year: yearEvidence
    };

    const reasons = [];

    if (!titleEvidence.comparable) {
        reasons.push(
            MATCH_REASON.MISSING_TITLE_EVIDENCE
        );
    } else if (!titleEvidence.matched) {
        reasons.push(
            MATCH_REASON.TITLE_MISMATCH
        );
    }

    if (!yearEvidence.comparable) {
        reasons.push(
            MATCH_REASON.MISSING_YEAR_EVIDENCE
        );
    } else if (!yearEvidence.matched) {
        reasons.push(
            MATCH_REASON.YEAR_MISMATCH
        );
    }

    if (reasons.length === 0) {
        return {
            ...result,
            status: MATCH_STATUS.MATCHED,
            reasons: [
                MATCH_REASON.TITLE_AND_YEAR_MATCH
            ],
            matchedCandidate: candidate,
            evidence
        };
    }

    return {
        ...result,
        status: MATCH_STATUS.REVIEW_REQUIRED,
        reasons,
        evidence
    };
}
