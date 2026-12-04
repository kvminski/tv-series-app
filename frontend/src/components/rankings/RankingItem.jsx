import { Link, useLocation } from 'react-router-dom';

import Artwork from "../artwork/Artwork.jsx";
import { formatCount, formatYears } from "../../utils/formatSeries.js";

import './RankingItem.css';

function RankingItem({ item }) {
    const { search } = useLocation();
    const tmdbRating = item.metadata?.provider === "tmdb"
        ? item.metadata.rating?.averageRating
        : null;

    const hasTmdbRating = Number.isFinite(tmdbRating);

    const isTopThree = item.rank >= 1 && item.rank <= 3;

    const positionClassName = isTopThree
        ? 'ranking-item-position ranking-item-position-top'
        : 'ranking-item-position';

    return (
        <li className="ranking-item">
            <div className={positionClassName}>
                #{item.rank}
            </div>

            <div className="ranking-item-artwork">
                <Artwork
                    artwork={item.artwork?.poster}
                    variant="poster"
                />
            </div>

            <div className="ranking-item-details">
                <h3 className="ranking-item-title">
                    <Link
                        className="app-route-link"
                        to={`/series/${encodeURIComponent(item.imdb_id)}`}
                        state={{ rankingSearch: search }}
                    >
                        {item.primary_title}
                    </Link>
                </h3>

                <div className="ranking-item-years">
                    {formatYears(item.start_year, item.end_year)}
                </div>

                <div className="ranking-item-metadata">
                    <span>
                        {formatCount(item.season_count, 'season')}
                    </span>

                    <span aria-hidden="true">·</span>

                    <span>
                        {formatCount(item.episode_count, 'episode')}
                    </span>

                    <span aria-hidden="true">·</span>

                    <span>
                        {formatCount(item.num_votes, 'vote')}
                    </span>
                </div>
            </div>

            <div className="ranking-item-metric">
                <span className="ranking-item-imdb">
                    {item.average_rating.toFixed(1)}
                </span>

                <span className="ranking-item-metric-label">
                    IMDb
                </span>
            </div>

            <div className="ranking-item-metric ranking-item-metric-tmdb">
                <span className="ranking-item-tmdb">
                    {hasTmdbRating ? tmdbRating.toFixed(1) : "—"}
                </span>

                <span className="ranking-item-metric-label">
                    TMDB
                </span>
            </div>

            <div className="ranking-item-metric ranking-item-metric-score">
                <span className="ranking-item-score">
                    {item.ranking_score.toFixed(2)}
                </span>

                <span className="ranking-item-metric-label">
                    Score
                </span>
            </div>
        </li>
    );
}

export default RankingItem;