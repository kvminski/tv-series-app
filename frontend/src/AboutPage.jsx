import PageHeader from './components/layout/PageHeader.jsx';

import './AboutPage.css';

export default function AboutPage() {
    return (
        <>
            <PageHeader title="About Watchlist" />

            <section className="about-credits" aria-labelledby="imdb-attribution-heading">
                <h2 id="imdb-attribution-heading">IMDb attribution</h2>

                <p>
                    Watchlist uses the{' '}
                    <a className="app-route-link" href="https://data.imdb.com/non-commercial-datasets/">
                        IMDb non-commercial datasets
                    </a>{' '}
                    for series and episode catalogue data, ratings, and vote counts.
                </p>
                <p>
                    Information courtesy of IMDb (
                    <a className="app-route-link" href="https://www.imdb.com">https://www.imdb.com</a>
                    ). Used with permission.
                </p>
            </section>

            <section className="about-credits" aria-labelledby="tmdb-attribution-heading">
                <h2 id="tmdb-attribution-heading">TMDB attribution</h2>

                <a className="about-credits-logo" href="https://www.themoviedb.org">
                    <img
                        src="/tmdb-logo.svg"
                        alt="The Movie Database (TMDB)"
                        width="112"
                        height="15"
                    />
                </a>

                <p>TMDB provides supplementary series metadata, ratings, and artwork.</p>
                <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
            </section>
        </>
    );
}
