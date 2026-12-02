import { RANKING_CATEGORIES } from '../../config/rankings.js';

import './RankingTabs.css';

function RankingTabs({
    activeRanking,
    onRankingChange,
}) {
    return (
        <div
            className="ranking-tabs"
            role="group"
            aria-label="Ranking categories"
        >
            {RANKING_CATEGORIES.map((category) => (
                <button
                    key={category.id}
                    type="button"
                    className={
                        activeRanking === category.id
                            ? 'ranking-tab ranking-tab-active'
                            : 'ranking-tab'
                    }
                    aria-pressed={activeRanking === category.id}
                    onClick={() => onRankingChange(category.id)}
                >
                    {category.label}
                </button>
            ))}
        </div>
    );
}

export default RankingTabs;