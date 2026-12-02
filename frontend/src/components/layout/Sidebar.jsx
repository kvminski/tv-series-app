import './Sidebar.css';

function Sidebar() {
    return (
        <aside className="sidebar">
            <div className="sidebar-brand">
                <span className="sidebar-brand-icon">
                    TV
                </span>

                <span className="sidebar-brand-name">
                    TV Series
                </span>
            </div>

            <nav
                className="sidebar-navigation"
                aria-label="Main navigation"
            >
                <span className="sidebar-section-label">
                    Explore
                </span>

                <a
                    className="sidebar-link sidebar-link-active"
                    href="/"
                    aria-current="page"
                >
                    Rankings
                </a>
            </nav>

            <footer className="sidebar-footer">
                <span>TV Series App</span>

                <span>Development version</span>
            </footer>
        </aside>
    );
}

export default Sidebar;