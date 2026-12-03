
export const MATCH_STATUS = Object.freeze({
    MATCHED: 'matched',
    NOT_FOUND: 'not_found',
    AMBIGUOUS: 'ambiguous',
    REVIEW_REQUIRED: 'review_required'
});

export const MATCH_REASON = Object.freeze({
    TITLE_AND_YEAR_MATCH: 'title_and_year_match',
    NO_CANDIDATES: 'no_candidates',
    MULTIPLE_CANDIDATES: 'multiple_candidates',
    TITLE_MISMATCH: 'title_mismatch',
    YEAR_MISMATCH: 'year_mismatch',
    MISSING_TITLE_EVIDENCE: 'missing_title_evidence',
    MISSING_YEAR_EVIDENCE: 'missing_year_evidence'
});
