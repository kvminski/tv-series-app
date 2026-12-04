
import pool from "../../db.js";

import { matchSeries } from "../matching/service.js";

import {
    repositories,
    withTransaction,
} from "../persistence/index.js";

export function isConfirmedMapping(mapping) {
    return (
        mapping?.match_status === "matched" &&
        mapping.review_required === false &&
        typeof mapping.external_id === "string" &&
        /^[1-9]\d*$/.test(mapping.external_id) &&
        Number.isSafeInteger(Number(mapping.external_id))
    );
}

export async function resolveSeriesMapping(
    source,
    provider,
    executor,
    {
        database = pool,
        force = false,
    } = {}
) {
    if (typeof force !== "boolean") {
        throw new TypeError("Invalid matching execution flag");
    }

    const mapping = await withTransaction(
        client => repositories.mappings.ensureMappingByImdbId(
            client,
            source.imdbId,
            provider.name
        ),
        database
    );

    if (!force && isConfirmedMapping(mapping)) {
        return {
            mapping,
            outcome: "unchanged",
            status: "matched",
            reused: true,
            evaluation: null,
        };
    }

    const evaluation = await matchSeries(source, {
        name: provider.name,

        findByImdbId(imdbId) {
            return executor.request(
                () => provider.findByImdbId(imdbId)
            );
        },
    });

    const saved = await withTransaction(
        client => repositories.mappings.saveMatchEvaluation(
            client,
            mapping.id,
            mapping.revision,
            evaluation
        ),
        database
    );

    const status = saved.review_required
        ? "review_required"
        : saved.match_status;

    return {
        mapping: saved,
        outcome: isConfirmedMapping(saved)
            ? "updated"
            : "skipped",
        status,
        reused: false,
        evaluation,
    };
}
