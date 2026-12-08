import { useCallback, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FiMenu } from 'react-icons/fi';
import Sidebar from './Sidebar';
import GlobalSearch from './GlobalSearch';
import { getNavModel, pageTitle, roleLabel } from './navConfig';
import '../../styles/layout.css';

const COLLAPSE_KEY = 'cardhub.sidebarCollapsed';   // a display preference only — no data

export default function AppLayout({ children }) {
  const { pathname } = useLocation();
  const nav = getNavModel();

  // The drawer remembers the page it was opened on, so it is closed on any other
  // page: a navigation never leaves the menu covering the new screen.
  const [drawerPath, setDrawerPath] = useState(null);
  const drawerOpen = drawerPath === pathname;
  const [collapsed, setCollapsed]   = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');

  const closeDrawer = useCallback(() => setDrawerPath(null), []);
  const toggleCollapse = useCallback(() => {
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });
  }, []);

  return (
    <div className="app-shell" data-sidebar={collapsed ? 'collapsed' : 'expanded'}>
      <div className="shell-bg" aria-hidden="true" />

      <Sidebar
        open={drawerOpen}
        onClose={closeDrawer}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapse}
      />

      <div className="shell-main">
        <header className="tb">
          <button
            type="button"
            className="tb-menu"
            onClick={() => setDrawerPath(pathname)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
          >
            <FiMenu size={22} />
          </button>
          <span className="tb-title">{pageTitle(pathname)}</span>
          <span className="tb-spacer" />
          {nav.canSearch && <GlobalSearch />}
          {nav.role && <span className="tb-role">{roleLabel(nav.role)}</span>}
        </header>

        <main id="main-content">{children}</main>
      </div>
    </div>
  );
}
