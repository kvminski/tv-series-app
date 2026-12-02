import './FeedbackState.css';

function ErrorState({ error, onRetry }) {
    return (
        <section
            className="feedback-state feedback-state-error"
            role="alert"
        >
            <div
                className="feedback-state-icon"
                aria-hidden="true"
            >
                !
            </div>

            <h2 className="feedback-state-title">
                Unable to load rankings
            </h2>

            <p className="feedback-state-description">
                {error?.message || 'An unexpected error occurred.'}
            </p>

            <button
                type="button"
                className="feedback-state-button"
                onClick={onRetry}
            >
                Try again
            </button>
        </section>
    );
}

export default ErrorState;