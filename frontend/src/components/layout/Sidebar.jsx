import './Sidebar.css';

function Sidebar() {
    return (
        <aside className="sidebar">
            <div className="sidebar-brand">
                <span
                    className="sidebar-brand-icon"
                    aria-hidden="true"
                >
                    w
                </span>

                <span className="sidebar-brand-name">
                    watchlist.pl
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
                <span>watchlist.pl</span>

                <span>Development version</span>
            </footer>
        </aside>
    );
}

export default Sidebar;