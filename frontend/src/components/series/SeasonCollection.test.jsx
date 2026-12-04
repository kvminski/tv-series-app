import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getSeasonDetails, getSeriesSeasons } from '../../api/series.js';
import SeasonCollection from './SeasonCollection.jsx';

vi.mock('../../api/series.js', () => ({
    getSeriesSeasons: vi.fn(),
    getSeasonDetails: vi.fn(),
}));

const imdbId = 'tt0903747';
const collection = {
    imdbId,
    provider: 'tmdb',
    seasons: [
        {
            id: '1',
            seasonNumber: 1,
            name: 'Season 1',
            airDate: '2008-01-20',
            episodeCount: 7,
            overview: 'The first season.',
            artwork: { poster: { url: '/artwork/season-1.jpg', width: 200, height: 300 } },
        },
        {
            id: '2',
            seasonNumber: 2,
            name: 'Another chapter',
            airDate: null,
            episodeCount: 0,
            overview: null,
            artwork: { poster: null },
        },
        {
            id: '4',
            seasonNumber: 4,
            name: null,
            airDate: 'invalid',
            episodeCount: null,
            overview: '   ',
        },
    ],
};

describe('Season collection', () => {
    beforeEach(() => {
        getSeriesSeasons.mockReset();
    });

    it('shows loading, then renders the backend order and available season details', async () => {
        getSeriesSeasons.mockResolvedValueOnce(collection);
        render(<SeasonCollection imdbId={imdbId} />);

        expect(screen.getByRole('status')).toHaveTextContent('Loading seasons');
        const list = await screen.findByRole('list', { name: 'Season collection' });
        const cards = Array.from(list.children);
        expect(cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent))
            .toEqual(['Season 1', 'Season 2', 'Season 4']);
        expect(within(cards[0]).getAllByText('Season 1')).toHaveLength(1);
        expect(within(cards[0]).getByText('7 episodes')).toBeInTheDocument();
        expect(within(cards[0]).getByText('Jan 20, 2008')).toHaveAttribute('datetime', '2008-01-20');
        expect(within(cards[0]).getByText('The first season.')).toBeInTheDocument();
        expect(cards[0].querySelector('img')).toHaveAttribute('src', '/artwork/season-1.jpg');
        expect(cards[0].querySelector('img')).toHaveAttribute('loading', 'lazy');
        expect(within(cards[1]).getByText('Another chapter')).toBeInTheDocument();
        expect(within(cards[1]).getByText('0 episodes')).toBeInTheDocument();
        expect(cards[1].querySelector('.artwork__placeholder')).toBeInTheDocument();
        expect(within(cards[2]).queryByRole('list')).not.toBeInTheDocument();
        expect(getSeriesSeasons).toHaveBeenCalledExactlyOnceWith(imdbId, { signal: expect.any(AbortSignal) });
        expect(getSeasonDetails).not.toHaveBeenCalled();
    });

    it('shows an empty state for a successful response without season metadata', async () => {
        getSeriesSeasons.mockResolvedValueOnce({ imdbId, provider: null, seasons: [] });
        render(<SeasonCollection imdbId={imdbId} />);

        expect(await screen.findByText('No season details available.')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('retries the collection request after a failure', async () => {
        const user = userEvent.setup();
        getSeriesSeasons.mockRejectedValueOnce(new Error('Service unavailable.'));
        getSeriesSeasons.mockResolvedValueOnce(collection);
        render(<SeasonCollection imdbId={imdbId} />);

        const error = await screen.findByRole('alert');
        expect(error).toHaveTextContent('Unable to load seasons');
        expect(error).toHaveTextContent('Service unavailable.');
        await user.click(within(error).getByRole('button', { name: 'Try again' }));

        expect(await screen.findByRole('heading', { name: 'Season 1' })).toBeInTheDocument();
        expect(getSeriesSeasons).toHaveBeenCalledTimes(2);
    });

    it.each([
        null,
        { imdbId, seasons: null },
        { ...collection, imdbId: 'tt9999999' },
        { imdbId, seasons: [null] },
        { imdbId, seasons: [{ seasonNumber: 0 }] },
    ])(
        'shows an error for an unexpected collection response',
        async (response) => {
            getSeriesSeasons.mockResolvedValueOnce(response);
            render(<SeasonCollection imdbId={imdbId} />);

            expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an unexpected season collection.');
        },
    );

    it.each(['resolve', 'reject'])('aborts on unmount and tolerates a late %s', async (settlement) => {
        let finishRequest;
        getSeriesSeasons.mockImplementationOnce(() => new Promise((resolve, reject) => {
            finishRequest = settlement === 'resolve'
                ? () => resolve(collection)
                : () => reject(new Error('Late failure'));
        }));

        const { unmount } = render(<SeasonCollection imdbId={imdbId} />);
        const { signal } = getSeriesSeasons.mock.calls[0][1];
        unmount();

        expect(signal.aborted).toBe(true);
        await act(() => finishRequest());
    });
});
