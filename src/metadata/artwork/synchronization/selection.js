
import { repositories } from "../../persistence/index.js";

import {
    prepareSyncCatalogue,
} from "../../synchronization/catalogue.js";

export async function selectArtworkTargets(client, config) {
    const provider = await repositories.providers.requireProvider(
        client,
        config.provider,
        { requireEnabled: true }
    );

    const catalogue = await prepareSyncCatalogue(
        client,
        config
    );

    const targets = [];
    const references = [];

    const typeCounts = Object.fromEntries(
        config.types.map(type => [type, 0])
    );

    let eligibleSeries = 0;
    let pendingReferences = 0;

    for (const target of catalogue.targets) {
        const { rows: [mapping] } = await client.query(`
            SELECT m.*
            FROM series_provider_mappings m
            JOIN titles t ON t.id = m.title_id
            WHERE t.imdb_id = $1
              AND m.provider_id = $2
              AND t.is_active
              AND m.match_status = 'matched'
              AND NOT m.review_required
              AND m.external_id IS NOT NULL
        `, [
            target.source.imdbId,
            provider.id,
        ]);

        if (!mapping) {
            continue;
        }

        eligibleSeries++;

        const available = await repositories.artwork
            .listArtworkReferences(client, mapping.id);

        const selected = available
            .filter(reference =>
                config.types.includes(reference.artwork_type)
            )
            .map(reference => ({
                ...reference,
                mappingId: mapping.id,
                mappingRevision: mapping.revision,
                providerId: provider.id,
                provider: provider.code,
                imdbId: target.source.imdbId,
                title: target.title.primary_title,
            }));

        if (selected.length === 0) {
            continue;
        }

        for (const reference of selected) {
            typeCounts[reference.artwork_type]++;

            if (reference.needs_download) {
                pendingReferences++;
            }
        }

        references.push(...selected);

        targets.push({
            mapping,
            imdbId: target.source.imdbId,
            title: target.title.primary_title,
            references: selected,
        });
    }

    return {
        provider,
        targets,
        references,

        statistics: {
            requestedLimit: config.limit,
            selectedSeries: catalogue.targets.length,
            eligibleSeries,
            ineligibleSeries:
                catalogue.targets.length - eligibleSeries,
            seriesWithArtwork: targets.length,
            totalReferences: references.length,
            pendingReferences,
            storedReferences:
                references.length - pendingReferences,
            typeCounts,
        },
    };
}
