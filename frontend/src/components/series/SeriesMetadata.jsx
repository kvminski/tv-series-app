import { formatCount, formatYears } from '../../utils/formatSeries.js';

import './SeriesFacts.css';

const titleTypes = new Map([
    ['tvSeries', 'TV series'],
    ['tvMiniSeries', 'Miniseries'],
]);

function formatList(values) {
    return Array.isArray(values) ? values.join(', ') : null;
}

function formatCatalogueCount(value, unit) {
    return Number.isSafeInteger(value) && value >= 0 ? formatCount(value, unit) : null;
}

export default function SeriesMetadata({ series }) {
    const { metadata } = series;
    const facts = [
        ['Type', titleTypes.get(series.titleType)],
        ['Years', formatYears(series.startYear ?? null, series.endYear ?? null)],
        ['Original title', series.originalTitle !== series.primaryTitle ? series.originalTitle : null],
        ['Runtime', series.runtimeMinutes > 0 ? formatCatalogueCount(series.runtimeMinutes, 'minute') : null],
        ['Seasons and episodes', [
            formatCatalogueCount(series.seasonCount, 'season'),
            formatCatalogueCount(series.episodeCount, 'episode'),
        ].filter(Boolean).join(' · ')],
        ['Genres', formatList(metadata?.genres)],
        ['Status', metadata?.status],
        ['Networks', formatList(metadata?.networks)],
        ['Creators', formatList(metadata?.creators)],
    ];

    return (
        <section className="series-facts" aria-labelledby="series-metadata-heading">
            <h2 id="series-metadata-heading">Metadata</h2>
            <dl className="series-metadata">
                {facts.filter(([, value]) => value).map(([label, value]) => (
                    <div className="series-metadata-row" key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
