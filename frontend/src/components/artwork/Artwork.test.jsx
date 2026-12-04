import {
    describe,
    expect,
    it,
} from 'vitest';

import {
    fireEvent,
    render,
    screen,
} from '@testing-library/react';

import Artwork from './Artwork.jsx';

const artwork = {
    url: '/artwork/tmdb/aa/test.webp',
    width: 342,
    height: 513,
    mimeType: 'image/webp',
};

describe('Artwork', () => {
    it('renders the provided image', () => {
        render(
            <Artwork
                artwork={artwork}
                alt="Narcos poster"
            />,
        );

        expect(
            screen.getByRole('img', {
                name: 'Narcos poster',
            }),
        ).toHaveAttribute('src', artwork.url);
    });

    it('preserves image dimensions', () => {
        render(<Artwork artwork={artwork} />);

        const image = document.querySelector('img');

        expect(image).toHaveAttribute('width', '342');
        expect(image).toHaveAttribute('height', '513');
    });

    it('uses lazy loading by default', () => {
        render(<Artwork artwork={artwork} />);

        expect(
            document.querySelector('img'),
        ).toHaveAttribute('loading', 'lazy');
    });

    it('supports priority loading', () => {
        render(
            <Artwork artwork={artwork} priority />,
        );

        const image = document.querySelector('img');

        expect(image).toHaveAttribute('loading', 'eager');

        expect(image).toHaveAttribute(
            'fetchpriority',
            'high',
        );
    });

    it('uses asynchronous decoding', () => {
        render(<Artwork artwork={artwork} />);

        expect(
            document.querySelector('img'),
        ).toHaveAttribute('decoding', 'async');
    });

    it('renders a placeholder for missing artwork', () => {
        render(<Artwork alt="Narcos poster" />);

        expect(
            screen.getByRole('img', {
                name: 'Narcos poster',
            }),
        ).toHaveClass('artwork__placeholder');

        expect(
            document.querySelector('img'),
        ).not.toBeInTheDocument();
    });

    it('renders a placeholder after an image error', () => {
        render(
            <Artwork
                artwork={artwork}
                alt="Narcos poster"
            />,
        );

        fireEvent.error(screen.getByRole('img'));

        expect(
            screen.getByRole('img'),
        ).toHaveClass('artwork__placeholder');
    });

    it('recovers when the artwork URL changes', () => {
        const { rerender } = render(
            <Artwork artwork={artwork} />,
        );

        fireEvent.error(document.querySelector('img'));

        const replacement = {
            ...artwork,
            url: '/artwork/tmdb/bb/replacement.webp',
        };

        rerender(
            <Artwork artwork={replacement} />,
        );

        expect(
            document.querySelector('img'),
        ).toHaveAttribute('src', replacement.url);
    });

    it.each([
        'poster',
        'backdrop',
        'still',
    ])('supports the %s variant', (variant) => {
        const { container } = render(
            <Artwork variant={variant} />,
        );

        expect(
            container.firstElementChild,
        ).toHaveClass(`artwork--${variant}`);
    });

    it('hides decorative placeholders from assistive technology', () => {
        render(<Artwork />);

        expect(
            screen.queryByRole('img'),
        ).not.toBeInTheDocument();

        expect(
            document.querySelector('.artwork__placeholder'),
        ).toHaveAttribute('aria-hidden', 'true');
    });

    it('supports decorative images', () => {
        render(<Artwork artwork={artwork} />);

        expect(
            document.querySelector('img'),
        ).toHaveAttribute('alt', '');
    });
});