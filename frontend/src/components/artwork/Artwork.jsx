import { useState } from 'react';

import './Artwork.css';

function ArtworkImage({ artwork, alt, priority }) {
    const [failed, setFailed] = useState(false);

    if (!artwork?.url || failed) {
        return (
            <div
                className="artwork__placeholder"
                role={alt ? 'img' : undefined}
                aria-label={alt || undefined}
                aria-hidden={alt ? undefined : true}
            >
                <svg
                    viewBox="0 0 48 48"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                    focusable="false"
                >
                    <rect
                        x="5"
                        y="9"
                        width="38"
                        height="30"
                        rx="4"
                    />

                    <path
                        d="M20 17 L31 24 L20 31 Z"
                        strokeLinejoin="round"
                    />
                </svg>
            </div>
        );
    }

    return (
        <img
            className="artwork__image"
            src={artwork.url}
            alt={alt}
            width={artwork.width}
            height={artwork.height}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : 'auto'}
            onError={() => setFailed(true)}
        />
    );
}

export default function Artwork({
    artwork = null,
    alt = '',
    variant = 'poster',
    priority = false,
}) {
    return (
        <div className={`artwork artwork--${variant}`}>
            <ArtworkImage
                key={artwork?.url ?? 'missing'}
                artwork={artwork}
                alt={alt}
                priority={priority}
            />
        </div>
    );
}