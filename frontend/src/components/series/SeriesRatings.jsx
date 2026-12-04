import { formatCount } from '../../utils/formatSeries.js';

import './SeriesFacts.css';

function ProviderRating({ name, rating, provider }) {
    const score = rating?.averageRating;
    const votes = rating?.numVotes;
    const available = Number.isFinite(score) && score >= 0 && score <= 10
        && Number.isSafeInteger(votes) && votes > 0;

    return (
        <div className="series-rating">
            <dt>{name}</dt>
            <dd>
                {available ? (
                    <>
                        <span className={`series-rating-score series-rating-score--${provider}`}>
                            {score.toFixed(1)} / 10
                        </span>
                        <span className="series-rating-votes">{formatCount(votes, 'vote')}</span>
                    </>
                ) : 'Unavailable'}
            </dd>
        </div>
    );
}

export default function SeriesRatings({ ratings }) {
    return (
        <section className="series-facts" aria-labelledby="series-ratings-heading">
            <h2 id="series-ratings-heading">Ratings</h2>
            <dl className="series-ratings">
                <ProviderRating name="IMDb" provider="imdb" rating={ratings?.imdb} />
                <ProviderRating name="TMDB" provider="tmdb" rating={ratings?.tmdb} />
            </dl>
        </section>
    );
}
