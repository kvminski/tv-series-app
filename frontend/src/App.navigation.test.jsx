import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App.jsx';
import { getRanking } from './api/rankings.js';
import { ApiError } from './api/client.js';
import { getSeasonDetails, getSeriesDetails, getSeriesSeasons } from './api/series.js';
import { createRankingResponse } from './test/fixtures/rankings.js';

vi.mock('./api/rankings.js', () => ({ getRanking: vi.fn() }));
vi.mock('./api/series.js', () => ({
    getSeriesDetails: vi.fn(),
    getSeriesSeasons: vi.fn(),
    getSeasonDetails: vi.fn(),
}));

const seriesDetails = {
    imdbId: 'tt0903747',
    primaryTitle: 'Breaking Bad',
    titleType: 'tvSeries',
    startYear: 2008,
    endYear: 2013,
    ratings: { imdb: { averageRating: 9.5, numVotes: 2500000 }, tmdb: null },
    metadata: { overview: 'A chemistry teacher enters the drug trade.' },
    artwork: {
        poster: { url: '/artwork/poster.jpg', width: 200, height: 300 },
    },
};

function renderAt(url) {
    const router = createMemoryRouter([{ path: '*', element: <App /> }], {
        initialEntries: [url],
    });

    render(<RouterProvider router={router} />);
    return router;
}

describe('Series details navigation', () => {
    beforeEach(() => {
        getRanking.mockReset();
        getRanking.mockImplementation(async (ranking, { offset }) =>
            createRankingResponse({ ranking, offset, totalCount: 123 }),
        );
        getSeriesDetails.mockReset();
        getSeriesDetails.mockImplementation(async (imdbId) => ({ ...seriesDetails, imdbId }));
        getSeasonDetails.mockReset();
        getSeriesSeasons.mockReset();
        getSeriesSeasons.mockImplementation(async (imdbId) => ({ imdbId, provider: null, seasons: [] }));
        vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    });

    it('lets keyboard users skip the sidebar and enter the rankings controls', async () => {
        const user = userEvent.setup();
        const router = renderAt('/');
        await screen.findByRole('link', { name: 'Breaking Bad' });

        const skip = screen.getByRole('link', { name: 'Skip to main content' });
        const main = screen.getByRole('main');
        expect(skip).toHaveAttribute('href', `#${main.id}`);

        await user.tab();
        expect(skip).toHaveFocus();
        await user.keyboard('{Enter}');
        expect(main).toHaveFocus();
        expect(router.state.location.hash).toBe('');

        await user.tab();
        expect(screen.getByRole('button', { name: 'Overall' })).toHaveFocus();
    });

    it('opens About from rankings and preserves navigation history', async () => {
        const user = userEvent.setup();
        const router = renderAt('/?ranking=longRunning&page=3');
        await screen.findByText('Page 3 / 3');

        await user.click(screen.getByRole('link', { name: 'About' }));

        expect(router.state.location.pathname).toBe('/about');
        expect(screen.getByRole('main')).toHaveFocus();
        expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
        expect(screen.getByRole('link', { name: 'Rankings' })).not.toHaveAttribute('aria-current');
        expect(getRanking).toHaveBeenCalledTimes(1);

        await act(() => router.navigate(-1));
        expect(await screen.findByText('Page 3 / 3')).toBeInTheDocument();
    });

    it('shows the TMDB logo and required notice on direct About navigation', () => {
        renderAt('/about');

        expect(screen.getByRole('heading', { name: 'About Watchlist', level: 1 })).toBeVisible();
        expect(screen.getByRole('region', { name: 'TMDB attribution' })).toBeVisible();
        expect(screen.getByRole('img', { name: 'The Movie Database (TMDB)' }))
            .toHaveAttribute('src', '/tmdb-logo.svg');
        expect(screen.getByRole('link', { name: 'The Movie Database (TMDB)' }))
            .toHaveAttribute('href', 'https://www.themoviedb.org');
        expect(screen.getByText('This product uses the TMDB API but is not endorsed or certified by TMDB.'))
            .toBeVisible();
        expect(getRanking).not.toHaveBeenCalled();
        expect(getSeriesDetails).not.toHaveBeenCalled();
    });

    it('credits IMDb data and links to the non-commercial datasets', () => {
        renderAt('/about');

        const attribution = screen.getByRole('region', { name: 'IMDb attribution' });
        expect(attribution).toHaveTextContent(
            'Information courtesy of IMDb (https://www.imdb.com). Used with permission.',
        );
        expect(within(attribution).getByRole('link', { name: 'https://www.imdb.com' }))
            .toHaveAttribute('href', 'https://www.imdb.com');
        expect(within(attribution).getByRole('link', { name: 'IMDb non-commercial datasets' }))
            .toHaveAttribute('href', 'https://data.imdb.com/non-commercial-datasets/');
    });

    it('opens a canonical series URL by keyboard and restores the ranking through browser history', async () => {
        const user = userEvent.setup();
        const router = renderAt('/?ranking=longRunning&page=3');
        const seriesLink = await screen.findByRole('link', { name: 'Breaking Bad' });

        expect(seriesLink).toHaveAttribute('href', '/series/tt0903747');
        expect(screen.getByText('Page 3 / 3')).toBeInTheDocument();
        expect(getRanking).toHaveBeenLastCalledWith('longRunning', {
            limit: 50, offset: 100, signal: expect.any(AbortSignal),
        });

        seriesLink.focus();
        await user.keyboard('{Enter}');

        expect(router.state.location.pathname).toBe('/series/tt0903747');
        expect(screen.getByRole('main')).toHaveFocus();
        expect(await screen.findByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Back to rankings' }))
            .toHaveAttribute('href', '/?ranking=longRunning&page=3');
        expect(screen.getByRole('link', { name: 'Rankings' })).not.toHaveAttribute('aria-current');
        expect(getRanking).toHaveBeenCalledTimes(1);

        await act(() => router.navigate(-1));
        expect(await screen.findByText('Page 3 / 3')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Long-running' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('link', { name: 'Rankings' })).toHaveAttribute('aria-current', 'page');

        await act(() => router.navigate(1));
        expect(await screen.findByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeInTheDocument();
    });

    it('opens a direct series URL and links back to rankings', async () => {
        const user = userEvent.setup();
        renderAt('/series/tt12345678901234567890');

        expect(await screen.findByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeInTheDocument();
        expect(getSeriesDetails).toHaveBeenCalledExactlyOnceWith(
            'tt12345678901234567890',
            { signal: expect.any(AbortSignal) },
        );
        expect(getRanking).not.toHaveBeenCalled();

        await user.click(screen.getByRole('link', { name: 'Back to rankings' }));
        expect(await screen.findByRole('link', { name: 'Breaking Bad' })).toBeInTheDocument();
    });

    it.each([
        '/unknown',
        '/series/',
        '/series/not-an-imdb-id',
        '/series/tt123456',
        '/series/tt123456789012345678901',
        '/series/tt0903747/extra',
    ])('shows Page Not Found for %s', (url) => {
        renderAt(url);

        expect(screen.getByRole('heading', { name: 'Page Not Found' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Back to rankings' })).toHaveAttribute('href', '/');
        expect(getRanking).not.toHaveBeenCalled();
        expect(getSeriesDetails).not.toHaveBeenCalled();
    });

    it.each([
        '?ranking=unknown&page=0',
        '?ranking=series&ranking=popular&page=2&page=3',
        '?page=1.5',
        '?page=2e3',
        '?page=9007199254740991',
    ])('defaults invalid ranking parameters in %s', async (search) => {
        renderAt('/' + search);
        await screen.findByRole('link', { name: 'Breaking Bad' });

        expect(getRanking).toHaveBeenCalledExactlyOnceWith('overall', {
            limit: 50, offset: 0, signal: expect.any(AbortSignal),
        });
    });

    it('writes ranking and page changes into browser history', async () => {
        const user = userEvent.setup();
        const router = renderAt('/?ranking=series&page=2');

        await screen.findByText('Page 2 / 3');
        await user.click(screen.getByRole('button', { name: 'Most Popular' }));
        expect(router.state.location.search).toBe('?ranking=popular');
        await screen.findByText('Page 1 / 3');

        const next = screen.getByRole('button', { name: 'Next' });
        next.focus();
        await user.keyboard('{Enter}');
        expect(screen.getByRole('heading', { name: 'TV Series Rankings', level: 1 })).toHaveFocus();
        expect(router.state.location.search).toBe('?ranking=popular&page=2');

        await act(() => router.navigate(-1));
        expect(await screen.findByText('Page 1 / 3')).toBeInTheDocument();
    });

    it('aborts an in-flight ranking request when leaving the rankings route', async () => {
        getRanking.mockImplementation(() => new Promise(() => {}));
        const router = renderAt('/');

        await waitFor(() => expect(getRanking).toHaveBeenCalledTimes(1));
        const { signal } = getRanking.mock.calls[0][1];

        await act(() => router.navigate('/series/tt0903747'));

        expect(signal.aborted).toBe(true);
    });

    it('loads the synopsis, local poster and season collection without requesting episodes', async () => {
        renderAt('/series/tt0903747');

        expect(screen.getByRole('status')).toHaveTextContent('Loading series details');
        expect(getSeriesSeasons).not.toHaveBeenCalled();
        expect(await screen.findByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeInTheDocument();
        expect(screen.getByText(seriesDetails.metadata.overview)).toBeInTheDocument();
        expect(document.querySelector('main img')).toHaveAttribute('src', '/artwork/poster.jpg');
        expect(document.querySelector('main img')).toHaveAttribute('alt', '');
        expect(screen.getByRole('region', { name: 'Ratings' })).toHaveTextContent('9.5 / 10');
        expect(screen.getByRole('region', { name: 'Metadata' })).toHaveTextContent('2008 – 2013');
        expect(getSeriesDetails).toHaveBeenCalledExactlyOnceWith(
            'tt0903747',
            { signal: expect.any(AbortSignal) },
        );
        expect(getSeriesSeasons).toHaveBeenCalledExactlyOnceWith(
            'tt0903747',
            { signal: expect.any(AbortSignal) },
        );
        expect(getSeasonDetails).not.toHaveBeenCalled();
    });

    it.each([null, { overview: '   ' }])('handles missing synopsis and poster with metadata %j', async (metadata) => {
        getSeriesDetails.mockResolvedValueOnce({ ...seriesDetails, metadata, artwork: null });
        renderAt('/series/tt0903747');

        expect(await screen.findByText('No synopsis available.')).toBeInTheDocument();
        expect(document.querySelector('main .artwork__placeholder')).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows a catalogue-specific not-found result for an unknown valid IMDb ID', async () => {
        getSeriesDetails.mockRejectedValueOnce(new ApiError('Series not found.', 404, 'SERIES_NOT_FOUND'));
        renderAt('/series/tt9999999');

        expect(await screen.findByRole('heading', { name: 'Series Not Found' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Back to rankings' })).toHaveAttribute('href', '/');
        expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
        expect(getSeriesSeasons).not.toHaveBeenCalled();
    });

    it('offers retry for a request failure and recovers on success', async () => {
        const user = userEvent.setup();
        getSeriesDetails.mockRejectedValueOnce(new ApiError('Service unavailable.', 503, 'DATABASE_UNAVAILABLE'));
        renderAt('/series/tt0903747');

        expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load series details');
        expect(screen.getByRole('alert')).toHaveTextContent('Service unavailable.');
        await user.click(screen.getByRole('button', { name: 'Try again' }));

        expect(await screen.findByRole('heading', { name: 'Breaking Bad', level: 1 })).toBeInTheDocument();
        expect(getSeriesDetails).toHaveBeenCalledTimes(2);
    });

    it.each([
        null,
        { ...seriesDetails, imdbId: 'tt9999999' },
        { ...seriesDetails, primaryTitle: null },
        { ...seriesDetails, primaryTitle: ' ' },
    ])('shows a recoverable error for an invalid details response', async (details) => {
        getSeriesDetails.mockResolvedValueOnce(details);
        renderAt('/series/tt0903747');

        expect(await screen.findByRole('alert')).toHaveTextContent('The server returned unexpected series details.');
    });

    it.each(['resolve', 'reject'])('cancels the old request and ignores its late %s after changing IDs', async (settlement) => {
        let finishPrevious;
        getSeriesDetails.mockImplementationOnce(() => new Promise((resolve, reject) => {
            finishPrevious = settlement === 'resolve'
                ? () => resolve(seriesDetails)
                : () => reject(new Error('Late failure'));
        }));
        getSeriesDetails.mockResolvedValueOnce({
            ...seriesDetails,
            imdbId: 'tt0944947',
            primaryTitle: 'Game of Thrones',
        });

        const router = renderAt('/series/tt0903747');
        const { signal } = getSeriesDetails.mock.calls[0][1];

        await act(() => router.navigate('/series/tt0944947'));
        expect(signal.aborted).toBe(true);
        await act(() => finishPrevious());

        expect(screen.getByRole('heading', { name: 'Game of Thrones', level: 1 })).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Breaking Bad' })).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('replaces the season collection and aborts its old request when the series changes', async () => {
        getSeriesSeasons.mockImplementationOnce(() => new Promise(() => {}));
        getSeriesSeasons.mockResolvedValueOnce({
            imdbId: 'tt0944947',
            seasons: [{ seasonNumber: 1, name: 'The new collection' }],
        });
        const router = renderAt('/series/tt0903747');

        expect(await screen.findByText('Loading seasons…')).toBeInTheDocument();
        const { signal } = getSeriesSeasons.mock.calls[0][1];

        await act(() => router.navigate('/series/tt0944947'));

        expect(signal.aborted).toBe(true);
        expect(await screen.findByText('The new collection')).toBeInTheDocument();
        expect(getSeasonDetails).not.toHaveBeenCalled();
    });

    it('opens episodes for the selected season and cancels the request when leaving the series', async () => {
        const user = userEvent.setup();
        getSeriesSeasons.mockResolvedValueOnce({
            imdbId: 'tt0903747',
            seasons: [{ seasonNumber: 1 }, { seasonNumber: 2 }],
        });
        getSeasonDetails.mockImplementationOnce(() => new Promise(() => {}));
        const router = renderAt('/series/tt0903747');

        const toggle = await screen.findByRole('button', { name: 'Show episodes for season 2' });
        expect(getSeasonDetails).not.toHaveBeenCalled();
        await user.click(toggle);
        expect(getSeasonDetails).toHaveBeenCalledExactlyOnceWith(
            'tt0903747', 2, { signal: expect.any(AbortSignal) },
        );
        const { signal } = getSeasonDetails.mock.calls[0][2];

        await act(() => router.navigate('/'));

        expect(signal.aborted).toBe(true);
        expect(await screen.findByRole('link', { name: 'Breaking Bad' })).toBeVisible();
    });
});
