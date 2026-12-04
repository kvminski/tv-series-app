import './FeedbackState.css';

function EmptyState({
    title = 'No results',
    description = 'No TV series found in this ranking.',
    actionLabel,
    onAction,
    heading: Heading = 'h2',
    compact = false,
}) {
    return (
        <section className={compact ? 'feedback-state feedback-state-compact' : 'feedback-state'}>
            <div
                className="feedback-state-icon"
                aria-hidden="true"
            >
                —
            </div>

            <div className="feedback-state-message" role="status">
                <Heading className="feedback-state-title">{title}</Heading>
                {description && <p className="feedback-state-description">{description}</p>}
            </div>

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
