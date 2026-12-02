import {
    render,
    screen,
} from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import RankingPagination from './RankingPagination.jsx';

function renderPagination(overrides = {}) {
    const onPageChange = vi.fn();

    const props = {
        page: 1,
        pageSize: 50,
        totalCount: 123,
        onPageChange,

        ...overrides,
    };

    const result = render(
        <RankingPagination {...props} />,
    );

    return {
        ...result,
        props,
        onPageChange: props.onPageChange,
    };
}

function getPaginationButton(name) {
    return screen.getByRole('button', {
        name,
    });
}

describe('RankingPagination', () => {
    it('PAG-01: renders accessible pagination navigation', () => {
        renderPagination();

        expect(
            screen.getByRole('navigation', {
                name: 'Ranking pagination',
            }),
        ).toBeInTheDocument();
    });

    it('PAG-02: renders nothing when there are no titles', () => {
        const { container } = renderPagination({
            totalCount: 0,
        });

        expect(container).toBeEmptyDOMElement();
    });

    it('PAG-03: renders exactly four navigation buttons', () => {
        renderPagination();

        expect(
            screen.getAllByRole('button'),
        ).toHaveLength(4);

        for (const name of [
            'First',
            'Previous',
            'Next',
            'Last',
        ]) {
            expect(
                getPaginationButton(name),
            ).toBeInTheDocument();
        }
    });

    it('PAG-04: displays the correct first page range', () => {
        renderPagination();

        expect(
            screen.getByText('Showing 1–50 of 123 titles'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 1 / 3'),
        ).toBeInTheDocument();
    });

    it('PAG-05: displays the correct middle page range', () => {
        renderPagination({
            page: 2,
        });

        expect(
            screen.getByText('Showing 51–100 of 123 titles'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 2 / 3'),
        ).toBeInTheDocument();
    });

    it('PAG-06: displays the correct partial last page range', () => {
        renderPagination({
            page: 3,
        });

        expect(
            screen.getByText('Showing 101–123 of 123 titles'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 3 / 3'),
        ).toBeInTheDocument();
    });

    it('PAG-07: formats large title counts', () => {
        renderPagination({
            page: 179,
            totalCount: 8905,
        });

        expect(
            screen.getByText(
                'Showing 8,901–8,905 of 8,905 titles',
            ),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 179 / 179'),
        ).toBeInTheDocument();
    });

    it.each([
        ['PAG-08', 1, 1, 1, 1],
        ['PAG-09', 49, 1, 1, 49],
        ['PAG-10', 50, 1, 1, 50],
        ['PAG-11', 51, 2, 51, 51],
        ['PAG-12', 99, 2, 51, 99],
        ['PAG-13', 100, 2, 51, 100],
        ['PAG-14', 101, 3, 101, 101],
    ])(
        '%s: calculates pagination for %i titles',
        (_id, totalCount, totalPages, firstItem, lastItem) => {
            renderPagination({
                page: totalPages,
                totalCount,
            });

            expect(
                screen.getByText(
                    `Page ${totalPages} / ${totalPages}`,
                ),
            ).toBeInTheDocument();

            expect(
                screen.getByText(
                    `Showing ${firstItem}–${lastItem} of ${totalCount} titles`,
                ),
            ).toBeInTheDocument();
        },
    );

    it('PAG-15: supports a custom page size', () => {
        renderPagination({
            page: 3,
            pageSize: 20,
            totalCount: 45,
        });

        expect(
            screen.getByText('Showing 41–45 of 45 titles'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Page 3 / 3'),
        ).toBeInTheDocument();
    });

    it('PAG-16: disables backward navigation on the first page', () => {
        renderPagination();

        expect(
            getPaginationButton('First'),
        ).toBeDisabled();

        expect(
            getPaginationButton('Previous'),
        ).toBeDisabled();

        expect(
            getPaginationButton('Next'),
        ).toBeEnabled();

        expect(
            getPaginationButton('Last'),
        ).toBeEnabled();
    });

    it('PAG-17: enables all navigation buttons on a middle page', () => {
        renderPagination({
            page: 2,
        });

        for (const button of screen.getAllByRole('button')) {
            expect(button).toBeEnabled();
        }
    });

    it('PAG-18: disables forward navigation on the last page', () => {
        renderPagination({
            page: 3,
        });

        expect(
            getPaginationButton('First'),
        ).toBeEnabled();

        expect(
            getPaginationButton('Previous'),
        ).toBeEnabled();

        expect(
            getPaginationButton('Next'),
        ).toBeDisabled();

        expect(
            getPaginationButton('Last'),
        ).toBeDisabled();
    });

    it('PAG-19: disables all navigation buttons for a single page', () => {
        renderPagination({
            totalCount: 50,
        });

        for (const button of screen.getAllByRole('button')) {
            expect(button).toBeDisabled();
        }
    });

    it.each([
        ['PAG-20', 'First', 1],
        ['PAG-21', 'Previous', 2],
        ['PAG-22', 'Next', 4],
        ['PAG-23', 'Last', 5],
    ])(
        '%s: requests the correct page after clicking %s',
        async (_id, buttonName, expectedPage) => {
            const user = userEvent.setup();

            const { onPageChange } = renderPagination({
                page: 3,
                totalCount: 225,
            });

            await user.click(
                getPaginationButton(buttonName),
            );

            expect(onPageChange).toHaveBeenCalledTimes(1);

            expect(onPageChange).toHaveBeenCalledWith(
                expectedPage,
            );
        },
    );

    it('PAG-24: does not call the callback for disabled buttons', async () => {
        const user = userEvent.setup();

        const { onPageChange } = renderPagination({
            totalCount: 50,
        });

        for (const button of screen.getAllByRole('button')) {
            await user.click(button);
        }

        expect(onPageChange).not.toHaveBeenCalled();
    });

    it('PAG-25: updates pagination when the page prop changes', () => {
        const {
            rerender,
            props,
        } = renderPagination();

        rerender(
            <RankingPagination
                {...props}
                page={3}
            />,
        );

        expect(
            screen.getByText('Page 3 / 3'),
        ).toBeInTheDocument();

        expect(
            screen.getByText('Showing 101–123 of 123 titles'),
        ).toBeInTheDocument();

        expect(
            screen.queryByText('Page 1 / 3'),
        ).not.toBeInTheDocument();

        expect(
            getPaginationButton('Previous'),
        ).toBeEnabled();

        expect(
            getPaginationButton('Next'),
        ).toBeDisabled();
    });

    it('PAG-26: preserves the controlled page until props change', async () => {
        const user = userEvent.setup();

        const { onPageChange } = renderPagination();

        await user.click(
            getPaginationButton('Next'),
        );

        expect(onPageChange).toHaveBeenCalledWith(2);

        expect(
            screen.getByText('Page 1 / 3'),
        ).toBeInTheDocument();

        expect(
            screen.queryByText('Page 2 / 3'),
        ).not.toBeInTheDocument();
    });

    it('PAG-27: does not call the callback during rendering', () => {
        const { onPageChange } = renderPagination();

        expect(onPageChange).not.toHaveBeenCalled();
    });

    it('PAG-28: supports keyboard navigation and skips disabled buttons', async () => {
        const user = userEvent.setup();

        const { onPageChange } = renderPagination();

        await user.tab();

        expect(
            getPaginationButton('Next'),
        ).toHaveFocus();

        await user.keyboard('{Enter}');

        expect(onPageChange).toHaveBeenCalledTimes(1);
        expect(onPageChange).toHaveBeenCalledWith(2);

        await user.tab();

        expect(
            getPaginationButton('Last'),
        ).toHaveFocus();
    });
});