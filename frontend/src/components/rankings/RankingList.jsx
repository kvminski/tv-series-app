import RankingItem from './RankingItem.jsx';

import './RankingList.css';

function RankingList({ items }) {
    return (
        <ol
            className="ranking-list"
            role="list"
            aria-label="TV series ranking"
        >
            {items.map((item) => (
                <RankingItem
                    key={item.id}
                    item={item}
                />
            ))}
        </ol>
    );
}

export default RankingList;