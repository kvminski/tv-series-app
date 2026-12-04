import { NavLink } from 'react-router-dom';

import Brand from "../brand/Brand.jsx";
import './Sidebar.css';

function Sidebar() {
    return (
        <aside className="sidebar">
            <div className="sidebar-brand">
                <Brand />
            </div>

            <nav
                className="sidebar-navigation"
                aria-label="Main navigation"
            >
                <span className="sidebar-section-label">
                    Explore
                </span>

                <NavLink className="sidebar-link" to="/" end>
                    Rankings
                </NavLink>

                <NavLink className="sidebar-link" to="/about" end>
                    About
                </NavLink>
            </nav>

            <footer className="sidebar-footer">
                <span>watchlist.pl</span>

                <span>Development version</span>
            </footer>
        </aside>
    );
}

export default Sidebar;
