import './LoadingState.css';

function LoadingState({ count = 5 }) {
    return (
        <section
            className="loading-state"
            role="status"
            aria-label="Loading rankings"
        >
            <p className="loading-state-message">
                Loading rankings...
            </p>

            <div
                className="loading-state-list"
                aria-hidden="true"
            >
                {Array.from({ length: count }, (_, index) => (
                    <div
                        className="loading-state-item"
                        key={index}
                    >
                        <div className="skeleton skeleton-position" />

                        <div className="skeleton-details">
                            <div className="skeleton skeleton-title" />
                            <div className="skeleton skeleton-years" />
                            <div className="skeleton skeleton-metadata" />
                        </div>

                        <div className="skeleton skeleton-metric" />
                        <div className="skeleton skeleton-metric" />
                    </div>
                ))}
            </div>
        </section>
    );
}

export default LoadingState;