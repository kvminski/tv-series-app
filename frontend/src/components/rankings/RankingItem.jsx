import './RankingItem.css';

const numberFormatter = new Intl.NumberFormat('en-US');

function formatYears(startYear, endYear) {
    if (startYear === null) {
        return 'Unknown year';
    }

    if (endYear === null) {
        return `${startYear} –`;
    }

    if (startYear === endYear) {
        return String(startYear);
    }

    return `${startYear} – ${endYear}`;
}

function formatCount(count, label) {
    const formattedCount = numberFormatter.format(count);

    return `${formattedCount} ${label}${count === 1 ? '' : 's'}`;
}

function RankingItem({ item }) {
    const isTopThree = item.rank >= 1 && item.rank <= 3;

    const positionClassName = isTopThree
        ? 'ranking-item-position ranking-item-position-top'
        : 'ranking-item-position';

    return (
        <li className="ranking-item">
            <div className={positionClassName}>
                #{item.rank}
            </div>

            <div className="ranking-item-details">
                <h3 className="ranking-item-title">
                    {item.primary_title}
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