import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { getSeriesDetails } from './api/series.js';
import Artwork from './components/artwork/Artwork.jsx';
import ErrorState from './components/feedback/ErrorState.jsx';
import LoadingState from './components/feedback/LoadingState.jsx';
import PageHeader from './components/layout/PageHeader.jsx';
import SeasonCollection from './components/series/SeasonCollection.jsx';
import SeriesMetadata from './components/series/SeriesMetadata.jsx';
import SeriesRatings from './components/series/SeriesRatings.jsx';

import './SeriesDetailsPage.css';

function SeriesDetailsPage({ imdbId, rankingSearch }) {
    const [series, setSeries] = useState(null);
    const [error, setError] = useState(null);
    const [retryCount, setRetryCount] = useState(0);
    const notFound = error?.status === 404 && error.code === 'SERIES_NOT_FOUND';

    function retry() {
        setError(null);
        setRetryCount((count) => count + 1);
    }

    useEffect(() => {
        const controller = new AbortController();

        async function loadSeries() {
            try {
                const details = await getSeriesDetails(imdbId, {
                    signal: controller.signal,
                });

                if (controller.signal.aborted) {
                    return;
                }

                if (
                    details?.imdbId !== imdbId
                    || typeof details.primaryTitle !== 'string'
                    || !details.primaryTitle.trim()
                ) {
                    throw new Error('The server returned unexpected series details.');
                }

                setSeries(details);
            } catch (requestError) {
                if (!controller.signal.aborted) {
                    setError(requestError);
                }
            }
        }

        loadSeries();
        return () => controller.abort();
    }, [imdbId, retryCount]);

    const overview = series?.metadata?.overview;
    const synopsis = typeof overview === 'string' ? overview.trim() : '';

    return (
        <>
            <Link
                className="app-route-link series-details-return"
                to={{ pathname: '/', search: rankingSearch }}
            >
                Back to rankings
            </Link>

            {notFound ? (
                <PageHeader title="Series Not Found" description="This series is unavailable in the catalogue." />
            ) : series ? (
                <>
                    <div className="series-details">
                        <Artwork artwork={series.artwork?.poster} priority />
                        <div className="series-details-content">
                            <PageHeader section="Series Details" title={series.primaryTitle} />
                            <p className="series-details-overview">
                                {synopsis || 'No synopsis available.'}
                            </p>
                        </div>
                    </div>
                    <SeriesRatings ratings={series.ratings} />
                    <SeriesMetadata series={series} />
                    <SeasonCollection imdbId={imdbId} />
                </>
            ) : (
                <>
                    <PageHeader title="Series Details" />
                    {error ? (
                        <ErrorState title="Unable to load series details" error={error} onRetry={retry} />
                    ) : (
                        <LoadingState count={0} label="Loading series details" message="Loading series details…" />
                    )}
                </>
            )}
        </>
    );
}

export default SeriesDetailsPage;
