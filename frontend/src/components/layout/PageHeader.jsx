import './PageHeader.css';

function PageHeader({
    section,
    title,
    description,
    headingRef,
}) {
    return (
        <header className="page-header">
            {section && (
                <span className="page-header-section">
                    {section}
                </span>
            )}

            <h1 className="page-header-title" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
                {title}
            </h1>

            {description && (
                <p className="page-header-description">
                    {description}
                </p>
            )}
        </header>
    );
}

export default PageHeader;