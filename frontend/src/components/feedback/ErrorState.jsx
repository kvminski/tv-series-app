import './FeedbackState.css';

function ErrorState({
    error,
    onRetry,
    title = 'Unable to load rankings',
    heading: Heading = 'h2',
    compact = false,
}) {
    return (
        <section
            className={compact
                ? 'feedback-state feedback-state-error feedback-state-compact'
                : 'feedback-state feedback-state-error'}
            role="alert"
        >
            <div
                className="feedback-state-icon"
                aria-hidden="true"
            >
                !
            </div>

            <Heading className="feedback-state-title">
                {title}
            </Heading>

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
