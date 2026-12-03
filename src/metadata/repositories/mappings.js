
import { requireProvider } from "./providers.js";

function normalizeExternalId(value) {
    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new TypeError("Invalid external identifier");
    }

    return String(value);
}

function serializeEvidence(evidence) {
    if (
        !evidence ||
        typeof evidence !== "object" ||
        Array.isArray(evidence) ||
        Object.keys(evidence).length === 0
    ) {
        throw new TypeError("Invalid matching evidence");
    }

    const json = JSON.stringify(evidence);

    if (Buffer.byteLength(json, "utf8") > 32768) {
        throw new Error("Matching evidence exceeds size limit");
    }

    return json;
}

export async function getSeriesMapping(
    client,
    titleId,
    providerId,
    { lock = false } = {}
) {
    const { rows } = await client.query(`
        SELECT *
        FROM series_provider_mappings
        WHERE title_id = $1
          AND provider_id = $2
        ${lock ? "FOR UPDATE" : ""}
    `, [titleId, providerId]);

    return rows[0] ?? null;
}

export async function ensureSeriesMapping(
    client,
    titleId,
    providerId
) {
    await client.query(`
        INSERT INTO series_provider_mappings (
            title_id,
            provider_id
        )
        VALUES ($1, $2)
        ON CONFLICT (title_id, provider_id)
        DO NOTHING
    `, [titleId, providerId]);

    return getSeriesMapping(client, titleId, providerId);
}

export async function listMappingsRequiringReview(
    client,
    providerId
) {
    const { rows } = await client.query(`
        SELECT
            m.*,
            t.imdb_id,
            t.primary_title
        FROM series_provider_mappings m
        JOIN titles t ON t.id = m.title_id
        WHERE m.provider_id = $1
          AND (
              m.review_required
              OR m.match_status IN (
                  'ambiguous',
                  'review_required'
              )
          )
        ORDER BY m.id
    `, [providerId]);

    return rows;
}

async function lockMapping(client, mappingId, expectedRevision) {
    const { rows } = await client.query(`
        SELECT
            m.*,
            t.imdb_id,
            p.code AS provider_code,
            p.is_enabled
        FROM series_provider_mappings m
        JOIN titles t ON t.id = m.title_id
        JOIN metadata_providers p ON p.id = m.provider_id
        WHERE m.id = $1
        FOR UPDATE OF m
    `, [mappingId]);

    const mapping = rows[0];

    if (!mapping) {
        throw new Error("Series mapping not found");
    }

    if (String(mapping.revision) !== String(expectedRevision)) {
        throw new Error("Series mapping revision conflict");
    }

    if (!mapping.is_enabled) {
        throw new Error("Metadata provider is disabled");
    }

    return mapping;
}

function prepareEvaluation(mapping, result) {
    if (!result || result.imdbId !== mapping.imdb_id) {
        throw new Error("Matching IMDb identity mismatch");
    }

    const { status, candidateCount, candidates, reasons } = result;

    if (
        !Array.isArray(candidates) ||
        !Array.isArray(reasons) ||
        !reasons.every(reason => typeof reason === "string") ||
        !Number.isSafeInteger(candidateCount) ||
        candidateCount !== candidates.length
    ) {
        throw new TypeError("Invalid matching result");
    }

    const validStatus =
        (status === "matched" && candidateCount === 1) ||
        (status === "not_found" && candidateCount === 0) ||
        (status === "ambiguous" && candidateCount >= 2) ||
        (status === "review_required" && candidateCount >= 1);

    if (!validStatus) {
        throw new Error("Invalid matching status or candidate count");
    }

    const seen = new Set();

    const normalizedCandidates = candidates.map(candidate => {
        if (candidate.provider !== mapping.provider_code) {
            throw new Error("Candidate provider identity mismatch");
        }

        const externalId = normalizeExternalId(candidate.providerId);

        if (seen.has(externalId)) {
            throw new Error("Duplicate matching candidate");
        }

        seen.add(externalId);

        return {
            externalId,
            name: candidate.name ?? null,
            originalName: candidate.originalName ?? null,
            firstAirDate: candidate.firstAirDate ?? null,
        };
    });

    let externalId = null;

    if (status === "matched") {
        const candidate = result.matchedCandidate;

        if (
            !candidate ||
            candidate.provider !== mapping.provider_code ||
            normalizeExternalId(candidate.providerId) !==
                normalizedCandidates[0].externalId ||
            result.evidence?.title?.matched !== true ||
            result.evidence?.year?.matched !== true
        ) {
            throw new Error("Invalid confirmed matching result");
        }

        externalId = normalizedCandidates[0].externalId;
    }

    const conflict =
        mapping.match_status === "matched" &&
        status === "matched" &&
        mapping.external_id !== externalId;

    const evaluationStatus = conflict
        ? "review_required"
        : status;

    const evidence = {
        schemaVersion: 1,
        engineVersion: "1.0.0",
        imdbId: result.imdbId,
        provider: mapping.provider_code,
        reasons: conflict
            ? [...reasons, "confirmed_identity_conflict"]
            : reasons,
        candidateCount,
        candidates: normalizedCandidates.slice(0, 20),
        candidatesTruncated: candidateCount > 20,
        comparison: result.evidence ?? null,
        confirmedExternalId: mapping.external_id,
        proposedExternalId: externalId,
    };

    return {
        status: evaluationStatus,
        externalId,
        candidateCount,
        evidence: serializeEvidence(evidence),
    };
}

// Must be called inside a transaction.
export async function saveMatchEvaluation(
    client,
    mappingId,
    expectedRevision,
    result
) {
    const mapping = await lockMapping(
        client,
        mappingId,
        expectedRevision
    );

    const evaluation = prepareEvaluation(mapping, result);

    const previouslyMatched = mapping.match_status === "matched";

    const newlyMatched =
        !previouslyMatched &&
        evaluation.status === "matched";

    const confirmed = previouslyMatched || newlyMatched;

    const reviewRequired =
        previouslyMatched &&
        evaluation.status !== "matched";

    const { rows } = await client.query(`
        UPDATE series_provider_mappings
        SET
            external_id = CASE
                WHEN $2 THEN $3
                ELSE external_id
            END,

            match_status = $4,

            match_method = CASE
                WHEN $2 THEN 'automatic'
                ELSE match_method
            END,

            match_evidence = CASE
                WHEN $2 THEN $5::jsonb
                ELSE match_evidence
            END,

            matched_at = CASE
                WHEN $2 THEN GREATEST(clock_timestamp(), updated_at)
                ELSE matched_at
            END,

            last_match_status = $6,
            last_match_evidence = $5::jsonb,
            candidate_count = $7,

            last_match_attempt_at =
                GREATEST(clock_timestamp(), updated_at),

            review_required = $8,
            revision = revision + 1,
            updated_at = GREATEST(clock_timestamp(), updated_at)

        WHERE id = $1
        RETURNING *
    `, [
        mappingId,
        newlyMatched,
        evaluation.externalId,
        confirmed ? "matched" : evaluation.status,
        evaluation.evidence,
        evaluation.status,
        evaluation.candidateCount,
        reviewRequired,
    ]);

    return rows[0];
}

// Must be called inside a transaction.
// Replacing an existing external identity is not supported.
export async function confirmSeriesMapping(
    client,
    mappingId,
    expectedRevision,
    providerExternalId,
    evidence
) {
    const externalId = normalizeExternalId(providerExternalId);
    const mapping = await lockMapping(
        client,
        mappingId,
        expectedRevision
    );

    if (
        mapping.match_status === "matched" &&
        mapping.external_id !== externalId
    ) {
        throw new Error("Explicit remapping is required");
    }

    const serialized = serializeEvidence(evidence);

    const { rows } = await client.query(`
        UPDATE series_provider_mappings
        SET
            external_id = $2,
            match_status = 'matched',
            match_method = 'manual',
            match_evidence = $3::jsonb,
            review_required = false,
            matched_at = GREATEST(clock_timestamp(), updated_at),
            updated_at = GREATEST(clock_timestamp(), updated_at),
            revision = revision + 1
        WHERE id = $1
        RETURNING *
    `, [mappingId, externalId, serialized]);

    return rows[0];
}

export async function ensureMappingByImdbId(
    client,
    imdbId,
    providerCode
) {
    if (
        typeof imdbId !== "string" ||
        !/^tt\d{7,}$/.test(imdbId) ||
        /\s/.test(imdbId)
    ) {
        throw new TypeError("Invalid IMDb identifier");
    }

    const provider = await requireProvider(
        client,
        providerCode,
        { requireEnabled: true }
    );

    const { rows } = await client.query(`
        SELECT id
        FROM titles
        WHERE imdb_id = $1
          AND is_active = true
    `, [imdbId]);

    if (!rows[0]) {
        throw new Error("Active IMDb title not found");
    }

    return ensureSeriesMapping(
        client,
        rows[0].id,
        provider.id
    );
}
