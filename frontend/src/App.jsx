import { useEffect, useState } from 'react';

import Sidebar from './components/layout/Sidebar.jsx';
import PageHeader from './components/layout/PageHeader.jsx';
import RankingList from './components/rankings/RankingList.jsx';
import RankingTabs from './components/rankings/RankingTabs.jsx';
import RankingPagination from './components/rankings/RankingPagination.jsx';

import LoadingState from './components/feedback/LoadingState.jsx';
import ErrorState from './components/feedback/ErrorState.jsx';
import EmptyState from './components/feedback/EmptyState.jsx';

import { getRanking } from './api/rankings.js';

import {
    DEFAULT_RANKING,
    RANKING_CATEGORIES,
    RANKING_PAGE_SIZE,
} from './config/rankings.js';

import './App.css';

function App() {
    const [activeRanking, setActiveRanking] = useState(DEFAULT_RANKING);
    const [page, setPage] = useState(1);
    const [ranking, setRanking] = useState(null);
    const [error, setError] = useState(null);
    const [retryCount, setRetryCount] = useState(0);

    const activeCategory = RANKING_CATEGORIES.find(
        (category) => category.id === activeRanking,
    );

    function handleRankingChange(rankingId) {
        if (rankingId === activeRanking) {
            return;
        }

        setRanking(null);
        setError(null);
        setPage(1);
        setActiveRanking(rankingId);
    }

    function handlePageChange(nextPage) {
        if (ranking === null) {
            return;
        }

        const totalPages = Math.ceil(
            ranking.totalCount / RANKING_PAGE_SIZE,
        );

        if (
            !Number.isSafeInteger(nextPage)
            || nextPage < 1
            || nextPage > totalPages
            || nextPage === page
        ) {
            return;
        }

        setRanking(null);
        setError(null);
        setPage(nextPage);

        window.scrollTo({
            top: 0,
            behavior: 'instant',
        });
    }

    function handleRetry() {
        setRanking(null);
        setError(null);
        setRetryCount((previousCount) => previousCount + 1);
    }

    useEffect(() => {
        const controller = new AbortController();

        async function loadRanking() {
            try {
                const data = await getRanking(activeRanking, {
                    limit: RANKING_PAGE_SIZE,
                    offset: (page - 1) * RANKING_PAGE_SIZE,
                    signal: controller.signal,
                });

                if (!controller.signal.aborted) {
                    setRanking(data);
                }

            } catch (error) {
                if (!controller.signal.aborted) {
                    setError(error);
                }
            }
        }

        loadRanking();

        return () => {
            controller.abort();
        };
    }, [activeRanking, page, retryCount]);

    return (
        <div className="app">
            <Sidebar />

            <main className="app-main">
                <div className="app-content">
                    <PageHeader
                        section="Explore"
                        title="TV Series Rankings"
                        description="Discover the highest-ranked television series."
                    />

                    <RankingTabs
                        activeRanking={activeRanking}
                        onRankingChange={handleRankingChange}
                    />

                    {error ? (
                        <ErrorState
                            error={error}
                            onRetry={handleRetry}
                        />
                    ) : ranking === null ? (
                        <LoadingState />
                    ) : ranking.totalCount === 0 ? (
                        <EmptyState />
                    ) : ranking.items.length === 0 ? (
                        <EmptyState
                            title="Page unavailable"
                            description="This ranking page is no longer available."
                            actionLabel="Back to first page"
                            onAction={() => handlePageChange(1)}
                        />
                    ) : (
                        <section aria-labelledby="ranking-heading">
                            <div className="ranking-heading">
                                <h2 id="ranking-heading">
                                    {activeCategory.title}
                                </h2>

                                <span className="ranking-count">
                                    {ranking.totalCount.toLocaleString('en-US')}
                                    {' '}titles
                                </span>
                            </div>

                            <RankingList items={ranking.items} />

                            <RankingPagination
                                page={page}
                                pageSize={RANKING_PAGE_SIZE}
                                totalCount={ranking.totalCount}
                                onPageChange={handlePageChange}
                            />
                        </section>
                    )}
                </div>
            </main>
        </div>
    );
}

export default App;