import "./Brand.css";

export default function Brand() {
    return (
        <span className="brand">
            <svg
                className="brand__icon"
                viewBox="0 0 48 48"
                fill="currentColor"
                aria-hidden="true"
                focusable="false"
            >
                <rect x="3" y="6" width="40" height="8" rx="4" />
                <rect x="3" y="20" width="26" height="8" rx="4" />
                <rect x="3" y="34" width="26" height="8" rx="4" />
                <path d="M33 17 L46 24 L33 31 Z" />
            </svg>

            <span className="brand__name">
                watchlist<span className="brand__domain">.pl</span>
            </span>
        </span>
    );
}