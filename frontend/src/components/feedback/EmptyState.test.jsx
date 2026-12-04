import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import EmptyState from './EmptyState.jsx';

describe('EmptyState', () => {
    it('EMPTY-01: displays the default heading', () => {
        render(<EmptyState />);

        expect(
            screen.getByRole('heading', {
                name: 'No results',
                level: 2,
            }),
        ).toBeInTheDocument();
    });

    it('EMPTY-02: displays the default description', () => {
        render(<EmptyState />);

        expect(
            screen.getByText(
                'No TV series found in this ranking.',
            ),
        ).toBeInTheDocument();
    });

    it('EMPTY-03: displays a custom heading', () => {
        render(
            <EmptyState title="Page unavailable" />,
        );

        expect(
            screen.getByRole('heading', {
                name: 'Page unavailable',
            }),
        ).toBeInTheDocument();
    });

    it('EMPTY-04: displays a custom description', () => {
        render(
            <EmptyState
                description="This ranking page is no longer available."
            />,
        );

        expect(
            screen.getByText(
                'This ranking page is no longer available.',
            ),
        ).toBeInTheDocument();
    });

    it('EMPTY-05: does not render an action button by default', () => {
        render(<EmptyState />);

        expect(
            screen.queryByRole('button'),
        ).not.toBeInTheDocument();
    });

    it('EMPTY-06: renders an action button when both action props are supplied', () => {
        render(
            <EmptyState
                actionLabel="Back to first page"
                onAction={vi.fn()}
            />,
        );

        expect(
            screen.getByRole('button', {
                name: 'Back to first page',
            }),
        ).toBeEnabled();
    });

    it('EMPTY-07: does not render a button when only the label is supplied', () => {
        render(
            <EmptyState
                actionLabel="Back to first page"
            />,
        );

        expect(
            screen.queryByRole('button'),
        ).not.toBeInTheDocument();
    });

    it('EMPTY-08: does not render a button when only the callback is supplied', () => {
        render(
            <EmptyState onAction={vi.fn()} />,
        );

        expect(
            screen.queryByRole('button'),
        ).not.toBeInTheDocument();
    });

    it('EMPTY-09: does not render a button with an empty label', () => {
        render(
            <EmptyState
                actionLabel=""
                onAction={vi.fn()}
            />,
        );

        expect(
            screen.queryByRole('button'),
        ).not.toBeInTheDocument();
    });

    it('EMPTY-10: calls the action callback after clicking the button', async () => {
        const user = userEvent.setup();
        const onAction = vi.fn();

        render(
            <EmptyState
                actionLabel="Back to first page"
                onAction={onAction}
            />,
        );

        await user.click(
            screen.getByRole('button', {
                name: 'Back to first page',
            }),
        );

        expect(onAction).toHaveBeenCalledTimes(1);
    });

    it('EMPTY-11: does not call the action callback during rendering', () => {
        const onAction = vi.fn();

        render(
            <EmptyState
                actionLabel="Back to first page"
                onAction={onAction}
            />,
        );

        expect(onAction).not.toHaveBeenCalled();
    });

    it('EMPTY-12: supports activating the action with the keyboard', async () => {
        const user = userEvent.setup();
        const onAction = vi.fn();

        render(
            <EmptyState
                actionLabel="Back to first page"
                onAction={onAction}
            />,
        );

        await user.tab();

        expect(
            screen.getByRole('button', {
                name: 'Back to first page',
            }),
        ).toHaveFocus();

        await user.keyboard('{Enter}');

        expect(onAction).toHaveBeenCalledTimes(1);
    });

    it('EMPTY-13: updates the content and action when props change', () => {
        const onAction = vi.fn();

        const { rerender } = render(
            <EmptyState />,
        );

        rerender(
            <EmptyState
                title="Page unavailable"
                description="This ranking page is no longer available."
                actionLabel="Back to first page"
                onAction={onAction}
            />,
        );

        expect(
            screen.getByRole('heading', {
                name: 'Page unavailable',
            }),
        ).toBeInTheDocument();

        expect(
            screen.getByText(
                'This ranking page is no longer available.',
            ),
        ).toBeInTheDocument();

        expect(
            screen.getByRole('button', {
                name: 'Back to first page',
            }),
        ).toBeInTheDocument();

        expect(
            screen.queryByRole('heading', {
                name: 'No results',
            }),
        ).not.toBeInTheDocument();

        expect(onAction).not.toHaveBeenCalled();
    });

    it('announces a compact empty state with a contextual heading and no description', () => {
        render(<EmptyState compact heading="h4" title="No episode details available." description={null} />);

        const status = screen.getByRole('status');
        expect(status).toHaveTextContent('No episode details available.');
        expect(screen.getByRole('heading', { name: 'No episode details available.', level: 4 })).toBeVisible();
        expect(screen.queryByText('No TV series found in this ranking.')).not.toBeInTheDocument();
    });
});
