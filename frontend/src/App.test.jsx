import { MemoryRouter } from 'react-router-dom';

import {
    act,
    render,
    screen,
    waitFor,
} from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import App from './App.jsx';

import { getRanking } from './api/rankings.js';

import {
    createRankingItem,
    createRankingResponse,
} from './test/fixtures/rankings.js';

vi.mock('./api/rankings.js', () => ({
    getRanking: vi.fn(),
}));

function createDeferredPromise() {
    let resolve;
    let reject;

    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });

    return {
        promise,
        resolve,
        reject,
    };
}

function mockRankingResponse(
    ranking = 'overall',
    offset = 0,
    totalCount = 123,
) {
    return createRankingResponse({
        ranking,
        totalCount,
        offset,

        items: [
            createRankingItem({
                id: String(offset + 1),
                rank: offset + 1,
            }),
        ],
    });
}

async function renderLoadedApp() {
    getRanking.mockResolvedValueOnce(
        mockRankingResponse(),
    );

    const result = render(<App />, { wrapper: MemoryRouter });

    await screen.findByRole('list', {
        name: 'TV series ranking',
    });

    return result;
}

function getButton(name) {
    return screen.getByRole('button', {
        name,
    });
}

function expectRankingRequest(
    ranking,
    offset = 0,
) {
    expect(getRanking).toHaveBeenLastCalledWith(
        ranking,
        {
            limit: 50,
            offset,
            signal: expect.any(AbortSignal),
        },
    );
}

describe('App integration', () => {
    beforeEach(() => {
        getRanking.mockReset();

        vi.spyOn(window, 'scrollTo')
            .mockImplementation(() => {});
    });

    it('APP-01: renders the main application layout', async () => {
        await renderLoadedApp();

        expect(
            screen.getByRole('main'),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('navigation', {
                name: 'Main navigation',
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('heading', {
                name: 'TV Series Rankings',
                level: 1,
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('group', {
                name: 'Ranking categories',
            }),
        ).toBeInTheDocument();
    });

    it('APP-02: requests the default ranking on startup', async () => {
        await renderLoadedApp();

        expect(getRanking).toHaveBeenCalledTimes(1);

        expectRankingRequest('overall');
    });

    it('APP-03: displays a loading state while the request is pending', () => {
        const deferred = createDeferredPromise();

        getRanking.mockReturnValueOnce(
            deferred.promise,
        );

        render(<App />, { wrapper: MemoryRouter });

        expect(
            screen.getByRole('status', {
                name: 'Loading rankings',
            }),
        ).toBeInTheDocument();

        expect(
            screen.queryByRole('list', {
                name: 'TV series ranking',
            }),
        ).not.toBeInTheDocument();

        expect(
            screen.queryByRole('alert'),
        ).not.toBeInTheDocument();
    });

    it('APP-04: replaces the loading state with the ranking after success', async () => {
        const deferred = createDeferredPromise();

        getRanking.mockReturnValueOnce(
            deferred.promise,
        );

        render(<App />, { wrapper: MemoryRouter });

        expect(
            screen.getByRole('status', {
                name: 'Loading rankings',
            }),
        ).toBeInTheDocument();

        await act(async () => {
            deferred.resolve(
                mockRankingResponse(),
            );
        });

        expect(
            screen.getByRole('list', {
                name: 'TV series ranking',
            }),
        ).toBeInTheDocument();

        expect(
            screen.queryByRole('status', {
                name: 'Loading rankings',
            }),
        ).not.toBeInTheDocument();
    });

    it('APP-05: displays the active ranking heading', async () => {
        await renderLoadedApp();

        expect(
            screen.getByRole('heading', {
                name: 'Overall Ranking',
                level: 2,
            }),
        ).toBeInTheDocument();
    });

    it('APP-06: displays the formatted total title count', async () => {
        getRanking.mockResolvedValueOnce(
            mockRankingResponse(
                'overall',
                0,
                8905,
            ),
        );

        render(<App />, { wrapper: MemoryRouter });

        expect(
            await screen.findByText('8,905 titles'),
        ).toBeInTheDocument();
    });

    it('APP-07: displays the series returned by the API', async () => {
        getRanking.mockResolvedValueOnce(
            createRankingResponse(),
        );

        render(<App />, { wrapper: MemoryRouter });

        expect(
            await screen.findByRole('heading', {
                name: 'Breaking Bad',
                level: 3,
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('heading', {
                name: 'Game of Thrones',
                level: 3,
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('heading', {
                name: 'Chernobyl',
                level: 3,
            }),
        ).toBeInTheDocument();

        expect(
            screen.getAllByRole('listitem'),
        ).toHaveLength(3);
    });

    it('APP-08: displays pagination for the loaded ranking', async () => {
        await renderLoadedApp();

        expect(
            screen.getByRole('navigation', {
                name: 'Ranking pagination',
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 1 / 3'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Showing 1–50 of 123 titles'),
        ).toBeInTheDocument();
    });

    it.each([
        [
            'APP-09',
            'TV Series',
            'series',
            'TV Series Ranking',
        ],
        [
            'APP-10',
            'Long-running',
            'longRunning',
            'Long-running Series',
        ],
        [
            'APP-11',
            'Miniseries',
            'miniseries',
            'Miniseries Ranking',
        ],
        [
            'APP-12',
            'Most Popular',
            'popular',
            'Most Popular Series',
        ],
    ])(
        '%s: switches to the %s ranking',
        async (_id, label, rankingId, heading) => {
            const user = userEvent.setup();

            await renderLoadedApp();

            getRanking.mockResolvedValueOnce(
                mockRankingResponse(rankingId),
            );

            await user.click(
                getButton(label),
            );

            expect(
                await screen.findByRole('heading', {
                    name: heading,
                    level: 2,
                }),
            ).toBeInTheDocument();

            expectRankingRequest(rankingId);

            expect(getRanking).toHaveBeenCalledTimes(2);

            expect(
                getButton(label),
            ).toHaveAttribute('aria-pressed', 'true');

            expect(
                getButton('Overall'),
            ).toHaveAttribute('aria-pressed', 'false');
        },
    );

    it('APP-13: does not reload the currently active ranking', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        await user.click(
            getButton('Overall'),
        );

        expect(getRanking).toHaveBeenCalledTimes(1);

        expect(
            screen.getByRole('heading', {
                name: 'Overall Ranking',
            }),
        ).toBeInTheDocument();
    });

    it('APP-14: loads the next ranking page', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('overall', 50),
        );

        await user.click(
            getButton('Next'),
        );

        expect(
            await screen.findByText('Page 2 / 3'),
        ).toBeInTheDocument();

        expectRankingRequest('overall', 50);

        expect(
            screen.getByText('#51'),
        ).toBeInTheDocument();

        expect(
            screen.queryByText('#1'),
        ).not.toBeInTheDocument();
    });

    it('APP-15: loads the previous ranking page', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('overall', 50),
        );

        await user.click(
            getButton('Next'),
        );

        await screen.findByText('Page 2 / 3');

        getRanking.mockResolvedValueOnce(
            mockRankingResponse(),
        );

        await user.click(
            getButton('Previous'),
        );

        expect(
            await screen.findByText('Page 1 / 3'),
        ).toBeInTheDocument();

        expectRankingRequest('overall', 0);

        expect(
            screen.getByText('#1'),
        ).toBeInTheDocument();
    });

    it('APP-16: loads the last ranking page', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('overall', 100),
        );

        await user.click(
            getButton('Last'),
        );

        expect(
            await screen.findByText('Page 3 / 3'),
        ).toBeInTheDocument();

        expectRankingRequest('overall', 100);

        expect(
            getButton('Next'),
        ).toBeDisabled();

        expect(
            getButton('Last'),
        ).toBeDisabled();
    });

    it('APP-17: returns to the first ranking page', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('overall', 100),
        );

        await user.click(
            getButton('Last'),
        );

        await screen.findByText('Page 3 / 3');

        getRanking.mockResolvedValueOnce(
            mockRankingResponse(),
        );

        await user.click(
            getButton('First'),
        );

        expect(
            await screen.findByText('Page 1 / 3'),
        ).toBeInTheDocument();

        expectRankingRequest('overall', 0);

        expect(
            getButton('First'),
        ).toBeDisabled();

        expect(
            getButton('Previous'),
        ).toBeDisabled();
    });

    it('APP-18: resets pagination when the ranking category changes', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('overall', 100),
        );

        await user.click(
            getButton('Last'),
        );

        await screen.findByText('Page 3 / 3');

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('miniseries'),
        );

        await user.click(
            getButton('Miniseries'),
        );

        expect(
            await screen.findByRole('heading', {
                name: 'Miniseries Ranking',
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 1 / 3'),
        ).toBeInTheDocument();

        expectRankingRequest('miniseries', 0);

        expect(getRanking).toHaveBeenCalledTimes(3);
    });

    it('APP-19: scrolls to the top when changing the page', async () => {
        const user = userEvent.setup();

        await renderLoadedApp();

        getRanking.mockResolvedValueOnce(
            mockRankingResponse('overall', 50),
        );

        await user.click(
            getButton('Next'),
        );

        await waitFor(() => {
            expect(window.scrollTo).toHaveBeenCalledWith({
                top: 0,
                behavior: 'instant',
            });
        });

        await screen.findByText('Page 2 / 3');

        expect(window.scrollTo).toHaveBeenCalledTimes(1);
    });
});