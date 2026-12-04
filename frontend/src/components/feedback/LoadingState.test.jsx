import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import LoadingState from './LoadingState.jsx';

describe('LoadingState', () => {
    it('LOAD-01: renders an accessible loading status', () => {
        render(<LoadingState />);

        expect(
            screen.getByRole('status', {
                name: 'Loading rankings',
            }),
        ).toBeInTheDocument();
    });

    it('LOAD-02: displays the loading message', () => {
        render(<LoadingState />);

        expect(
            screen.getByText('Loading rankings...'),
        ).toBeInTheDocument();
    });

    it('LOAD-03: renders five skeleton items by default', () => {
        const { container } = render(
            <LoadingState />,
        );

        expect(
            container.querySelectorAll('.loading-state-item'),
        ).toHaveLength(5);
    });

    it.each([
        ['LOAD-04', 1],
        ['LOAD-05', 10],
        ['LOAD-06', 0],
    ])(
        '%s: renders %i skeleton items',
        (_id, count) => {
            const { container } = render(
                <LoadingState count={count} />,
            );

            expect(
                container.querySelectorAll('.loading-state-item'),
            ).toHaveLength(count);

            expect(
                screen.getByRole('status', {
                    name: 'Loading rankings',
                }),
            ).toBeInTheDocument();
        },
    );

    it('LOAD-07: hides decorative skeletons from assistive technologies', () => {
        const { container } = render(
            <LoadingState />,
        );

        const skeletonList = container.querySelector(
            '.loading-state-list',
        );

        expect(skeletonList).toHaveAttribute(
            'aria-hidden',
            'true',
        );
    });

    it('LOAD-08: updates the number of skeletons when props change', () => {
        const {
            container,
            rerender,
        } = render(
            <LoadingState count={3} />,
        );

        expect(
            container.querySelectorAll('.loading-state-item'),
        ).toHaveLength(3);

        rerender(
            <LoadingState count={7} />,
        );

        expect(
            container.querySelectorAll('.loading-state-item'),
        ).toHaveLength(7);
    });

    it('announces a compact loading message without rendering ranking skeletons', () => {
        const { container } = render(
            <LoadingState count={0} label="Loading episodes" message="Loading episodes…" />,
        );

        expect(screen.getByRole('status', { name: 'Loading episodes' })).toHaveTextContent('Loading episodes…');
        expect(container.querySelector('.loading-state-list')).not.toBeInTheDocument();
    });
});
