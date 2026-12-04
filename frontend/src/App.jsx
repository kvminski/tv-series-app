import { useEffect, useRef } from 'react';
import { Link, Route, Routes, useLocation, useParams } from 'react-router-dom';

import AboutPage from './AboutPage.jsx';
import Sidebar from './components/layout/Sidebar.jsx';
import PageHeader from './components/layout/PageHeader.jsx';
import SeriesDetailsPage from './SeriesDetailsPage.jsx';
import RankingsPage from './RankingsPage.jsx';

import './App.css';

function NotFoundPage() {
    return (
        <>
            <PageHeader title="Page Not Found" />
            <Link className="app-route-link" to="/">Back to rankings</Link>
        </>
    );
}

function SeriesDestination() {
    const { imdbId } = useParams();
    const { state } = useLocation();

    if (!/^tt[0-9]{7,20}$/.test(imdbId)) {
        return <NotFoundPage />;
    }

    return (
        <SeriesDetailsPage
            key={imdbId}
            imdbId={imdbId}
            rankingSearch={state?.rankingSearch}
        />
    );
}

function App() {
    const { pathname } = useLocation();
    const previousPathname = useRef(pathname);
    const main = useRef(null);

    useEffect(() => {
        if (previousPathname.current !== pathname) {
            previousPathname.current = pathname;
            main.current.focus();
        }
    }, [pathname]);

    return (
        <div className="app">
            <a
                className="skip-link"
                href="#main-content"
                onClick={(event) => {
                    event.preventDefault();
                    main.current.focus();
                }}
            >
                Skip to main content
            </a>
            <Sidebar />

            <main className="app-main" id="main-content" ref={main} tabIndex={-1}>
                <div className="app-content">
                    <Routes>
                        <Route path="/" element={<RankingsPage />} />
                        <Route path="/about" element={<AboutPage />} />
                        <Route path="/series/:imdbId" element={<SeriesDestination />} />
                        <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                </div>
            </main>
        </div>
    );
}

export default App;
