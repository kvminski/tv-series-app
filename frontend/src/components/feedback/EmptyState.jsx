import './FeedbackState.css';

function EmptyState({
    title = 'No results',
    description = 'No TV series found in this ranking.',
    actionLabel,
    onAction,
}) {
    return (
        <section className="feedback-state">
            <div
                className="feedback-state-icon"
                aria-hidden="true"
            >
                —
            </div>

            <h2 className="feedback-state-title">
                {title}
            </h2>

            <p className="feedback-state-description">
                {description}
            </p>

            {actionLabel && onAction && (
                <button
                    type="button"
                    className="feedback-state-button"
                    onClick={onAction}
                >
                    {actionLabel}
                </button>
            )}
        </section>
    );
}

export default EmptyState;