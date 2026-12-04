import { useEffect, useId, useState } from 'react';

import { getSeasonDetails } from '../../api/series.js';
import { formatAirDate, formatCount } from '../../utils/formatSeries.js';
import Artwork from '../artwork/Artwork.jsx';
import EmptyState from '../feedback/EmptyState.jsx';
import ErrorState from '../feedback/ErrorState.jsx';
import LoadingState from '../feedback/LoadingState.jsx';

import './SeasonEpisodes.css';

function EpisodeRow({ episode }) {
    const name = typeof episode.name === 'string' ? episode.name.trim() : '';
    const overview = typeof episode.overview === 'string' ? episode.overview.trim() : '';
    const airDate = formatAirDate(episode.airDate);
    const runtime = Number.isSafeInteger(episode.runtimeMinutes) && episode.runtimeMinutes > 0
        ? formatCount(episode.runtimeMinutes, 'minute')
        : null;

    return (
        <li className="episode-row">
            <Artwork artwork={episode.artwork?.still} variant="still" />
            <div className="episode-content">
                <h4>Episode {episode.episodeNumber}{name && ` · ${name}`}</h4>
                {(runtime || airDate) && (
                    <ul className="season-card-facts" role="list">
                        {runtime && <li>{runtime}</li>}
                        {airDate && <li>Aired <time dateTime={episode.airDate}>{airDate}</time></li>}
                    </ul>
                )}
                {overview && <p className="episode-overview">{overview}</p>}
            </div>
        </li>
    );
}

export default function SeasonEpisodes({ imdbId, seasonNumber }) {
    const panelId = useId();
    const [expanded, setExpanded] = useState(false);
    const [episodes, setEpisodes] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!expanded || episodes !== null || error) {
            return;
        }

        const controller = new AbortController();

        async function loadEpisodes() {
            try {
                const result = await getSeasonDetails(imdbId, seasonNumber, { signal: controller.signal });

                if (controller.signal.aborted) {
                    return;
                }

                if (
                    result?.imdbId !== imdbId
                    || result.seasonNumber !== seasonNumber
                    || !Array.isArray(result.episodes)
                    || result.episodes.some((episode) =>
                        !Number.isSafeInteger(episode?.episodeNumber) || episode.episodeNumber < 0,
                    )
                ) {
                    throw new Error('The server returned an unexpected episode list.');
                }

                setEpisodes(result.episodes);
            } catch (requestError) {
                if (!controller.signal.aborted) {
                    setError(requestError);
                }
            }
        }

        loadEpisodes();
        return () => controller.abort();
    }, [expanded, episodes, error, imdbId, seasonNumber]);

    const action = expanded ? 'Hide episodes' : 'Show episodes';

    return (
        <div className="season-episodes">
            <button
                type="button"
                className="season-episodes-toggle"
                aria-expanded={expanded}
                aria-controls={panelId}
                aria-label={`${action} for season ${seasonNumber}`}
                onClick={() => setExpanded((open) => !open)}
            >
                {action}
            </button>
            <div id={panelId} hidden={!expanded}>
                {expanded && (
                    error ? (
                        <ErrorState compact heading="h4" title="Unable to load episodes" error={error} onRetry={() => setError(null)} />
                    ) : episodes === null ? (
                        <LoadingState count={0} label="Loading episodes" message="Loading episodes…" />
                    ) : episodes.length === 0 ? (
                        <EmptyState compact heading="h4" title="No episode details available." description={null} />
                    ) : (
                        <ol className="episode-list" role="list" aria-label={`Episodes for season ${seasonNumber}`}>
                            {episodes.map((episode) => <EpisodeRow key={episode.episodeNumber} episode={episode} />)}
                        </ol>
                    )
                )}
            </div>
        </div>
    );
}
