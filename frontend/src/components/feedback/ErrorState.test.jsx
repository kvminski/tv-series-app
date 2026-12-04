import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import ErrorState from './ErrorState.jsx';

function renderErrorState(overrides = {}) {
    const props = {
        error: new Error(
            'Database is temporarily unavailable.',
        ),

        onRetry: vi.fn(),

        ...overrides,
    };

    return {
        ...render(<ErrorState {...props} />),
        props,
        onRetry: props.onRetry,
    };
}

describe('ErrorState', () => {
    it('ERR-01: renders an accessible error alert', () => {
        renderErrorState();

        expect(
            screen.getByRole('alert'),
        ).toBeInTheDocument();
    });

    it('ERR-02: displays the error heading', () => {
        renderErrorState();

        expect(
            screen.getByRole('heading', {
                name: 'Unable to load rankings',
                level: 2,
            }),
        ).toBeInTheDocument();
    });

    it('ERR-03: displays the supplied error message', () => {
        renderErrorState();

        expect(
            screen.getByText(
                'Database is temporarily unavailable.',
            ),
        ).toBeInTheDocument();
    });

    it.each([
        ['ERR-04', 'undefined', undefined],
        ['ERR-05', 'null', null],
        ['ERR-06', 'empty message', new Error('')],
        ['ERR-07', 'missing message', {}],
    ])(
        '%s: displays a fallback for %s',
        (_id, _description, error) => {
            renderErrorState({ error });

            expect(
                screen.getByText(
                    'An unexpected error occurred.',
                ),
            ).toBeInTheDocument();
        },
    );

    it('ERR-08: renders an enabled retry button', () => {
        renderErrorState();

        expect(
            screen.getByRole('button', {
                name: 'Try again',
            }),
        ).toBeEnabled();
    });

    it('ERR-09: calls the retry callback after clicking the button', async () => {
        const user = userEvent.setup();

        const { onRetry } = renderErrorState();

        await user.click(
            screen.getByRole('button', {
                name: 'Try again',
            }),
        );

        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('ERR-10: does not call the retry callback during rendering', () => {
        const { onRetry } = renderErrorState();

        expect(onRetry).not.toHaveBeenCalled();
    });

    it('ERR-11: supports retrying with the keyboard', async () => {
        const user = userEvent.setup();

        const { onRetry } = renderErrorState();

        await user.tab();

        expect(
            screen.getByRole('button', {
                name: 'Try again',
            }),
        ).toHaveFocus();

        await user.keyboard('{Enter}');

        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('ERR-12: updates the error message when props change', () => {
        const {
            rerender,
            props,
        } = renderErrorState();

        rerender(
            <ErrorState
                {...props}
                error={new Error('Failed to fetch')}
            />,
        );

        expect(
            screen.getByText('Failed to fetch'),
        ).toBeInTheDocument();

        expect(
            screen.queryByText(
                'Database is temporarily unavailable.',
            ),
        ).not.toBeInTheDocument();
    });

    it('announces a compact error with a contextual heading', () => {
        render(<ErrorState compact heading="h3" title="Unable to load seasons" onRetry={vi.fn()} />);

        const alert = screen.getByRole('alert');
        expect(alert).toHaveClass('feedback-state-compact');
        expect(screen.getByRole('heading', { name: 'Unable to load seasons', level: 3 })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    });
});
