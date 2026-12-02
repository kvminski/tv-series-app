import {
    render,
    screen,
    within,
} from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import RankingTabs from './RankingTabs.jsx';

function renderRankingTabs(activeRanking = 'overall') {
    const onRankingChange = vi.fn();

    const result = render(
        <RankingTabs
            activeRanking={activeRanking}
            onRankingChange={onRankingChange}
        />,
    );

    return {
        ...result,
        onRankingChange,
    };
}

describe('RankingTabs', () => {
    it('TABS-01: renders an accessible group of ranking buttons', () => {
        renderRankingTabs();

        expect(
            screen.getByRole('group', {
                name: 'Ranking categories',
            }),
        ).toBeInTheDocument();
    });

    it('TABS-02: renders exactly five ranking buttons', () => {
        renderRankingTabs();

        const group = screen.getByRole('group', {
            name: 'Ranking categories',
        });

        expect(
            within(group).getAllByRole('button'),
        ).toHaveLength(5);
    });

    it('TABS-03: displays ranking labels in the expected order', () => {
        renderRankingTabs();

        const labels = screen
            .getAllByRole('button')
            .map((button) => button.textContent.trim());

        expect(labels).toEqual([
            'Overall',
            'TV Series',
            'Long-running',
            'Miniseries',
            'Most Popular',
        ]);
    });

    it('TABS-04: marks the active ranking as pressed', () => {
        renderRankingTabs();

        expect(
            screen.getByRole('button', {
                name: 'Overall',
            }),
        ).toHaveAttribute('aria-pressed', 'true');
    });

    it('TABS-05: marks inactive rankings as not pressed', () => {
        renderRankingTabs();

        const inactiveButtons = screen.getAllByRole(
            'button',
            {
                pressed: false,
            },
        );

        expect(inactiveButtons).toHaveLength(4);

        expect(
            screen.getAllByRole('button', {
                pressed: true,
            }),
        ).toHaveLength(1);
    });

    it('TABS-06: applies the active CSS class', () => {
        renderRankingTabs();

        expect(
            screen.getByRole('button', {
                name: 'Overall',
            }),
        ).toHaveClass('ranking-tab-active');
    });

    it('TABS-07: does not apply the active class to inactive buttons', () => {
        renderRankingTabs();

        const inactiveButtons = screen.getAllByRole(
            'button',
            {
                pressed: false,
            },
        );

        for (const button of inactiveButtons) {
            expect(button).not.toHaveClass(
                'ranking-tab-active',
            );
        }
    });

    it.each([
        ['TABS-08', 'Overall', 'overall'],
        ['TABS-09', 'TV Series', 'series'],
        ['TABS-10', 'Long-running', 'longRunning'],
        ['TABS-11', 'Miniseries', 'miniseries'],
        ['TABS-12', 'Most Popular', 'popular'],
    ])(
        '%s: reports selection of the %s ranking',
        async (_id, label, rankingId) => {
            const user = userEvent.setup();

            const { onRankingChange } = renderRankingTabs(
                rankingId === 'overall'
                    ? 'series'
                    : 'overall',
            );

            await user.click(
                screen.getByRole('button', {
                    name: label,
                }),
            );

            expect(onRankingChange).toHaveBeenCalledTimes(1);

            expect(onRankingChange).toHaveBeenCalledWith(
                rankingId,
            );
        },
    );

    it('TABS-13: updates the active ranking when props change', () => {
        const {
            rerender,
            onRankingChange,
        } = renderRankingTabs();

        rerender(
            <RankingTabs
                activeRanking="miniseries"
                onRankingChange={onRankingChange}
            />,
        );

        expect(
            screen.getByRole('button', {
                name: 'Miniseries',
            }),
        ).toHaveAttribute('aria-pressed', 'true');

        expect(
            screen.getByRole('button', {
                name: 'Overall',
            }),
        ).toHaveAttribute('aria-pressed', 'false');

        expect(
            screen.getAllByRole('button', {
                pressed: true,
            }),
        ).toHaveLength(1);
    });

    it('TABS-14: does not call the callback during rendering', () => {
        const { onRankingChange } = renderRankingTabs();

        expect(onRankingChange).not.toHaveBeenCalled();
    });

    it('TABS-15: supports keyboard navigation between ranking buttons', async () => {
        const user = userEvent.setup();

        renderRankingTabs();

        const buttons = screen.getAllByRole('button');

        for (const button of buttons) {
            await user.tab();

            expect(button).toHaveFocus();
        }
    });

    it('TABS-16: supports ranking selection with the Enter key', async () => {
        const user = userEvent.setup();

        const { onRankingChange } = renderRankingTabs();

        await user.tab();
        await user.tab();

        expect(
            screen.getByRole('button', {
                name: 'TV Series',
            }),
        ).toHaveFocus();

        await user.keyboard('{Enter}');

        expect(onRankingChange).toHaveBeenCalledTimes(1);

        expect(onRankingChange).toHaveBeenCalledWith(
            'series',
        );
    });

    it('TABS-17: supports ranking selection with the Space key', async () => {
        const user = userEvent.setup();

        const { onRankingChange } = renderRankingTabs();

        await user.tab();
        await user.tab();
        await user.tab();

        expect(
            screen.getByRole('button', {
                name: 'Long-running',
            }),
        ).toHaveFocus();

        await user.keyboard(' ');

        expect(onRankingChange).toHaveBeenCalledTimes(1);

        expect(onRankingChange).toHaveBeenCalledWith(
            'longRunning',
        );
    });

    it('TABS-18: preserves the controlled state until props change', async () => {
        const user = userEvent.setup();

        const { onRankingChange } = renderRankingTabs();

        await user.click(
            screen.getByRole('button', {
                name: 'Miniseries',
            }),
        );

        expect(onRankingChange).toHaveBeenCalledWith(
            'miniseries',
        );

        expect(
            screen.getByRole('button', {
                name: 'Overall',
            }),
        ).toHaveAttribute('aria-pressed', 'true');

        expect(
            screen.getByRole('button', {
                name: 'Miniseries',
            }),
        ).toHaveAttribute('aria-pressed', 'false');
    });
});