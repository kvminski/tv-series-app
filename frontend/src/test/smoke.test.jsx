import { useState } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

function TestCounter() {
    const [count, setCount] = useState(0);

    return (
        <div>
            <h1>Test Counter</h1>

            <p>Count: {count}</p>

            <button
                type="button"
                onClick={() => setCount((previous) => previous + 1)}
            >
                Increment
            </button>
        </div>
    );
}

describe('Frontend test environment', () => {
    it('renders a React component', () => {
        render(<TestCounter />);

        expect(
            screen.getByRole('heading', {
                name: 'Test Counter',
            }),
        ).toBeInTheDocument();
    });

    it('displays the initial counter value', () => {
        render(<TestCounter />);

        expect(
            screen.getByText('Count: 0'),
        ).toBeInTheDocument();
    });

    it('updates the counter after a user interaction', async () => {
        const user = userEvent.setup();

        render(<TestCounter />);

        await user.click(
            screen.getByRole('button', {
                name: 'Increment',
            }),
        );

        expect(
            screen.getByText('Count: 1'),
        ).toBeInTheDocument();
    });
});