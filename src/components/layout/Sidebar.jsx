import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { FiChevronDown, FiChevronsLeft, FiLogOut, FiX } from 'react-icons/fi';
import { getUserName } from '../../utils/auth';
import { getNavModel, roleLabel } from './navConfig';

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '·';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * Desktop: fixed, collapsible rail. Mobile/tablet (< 1024px): slide-out drawer
 * with a backdrop, closed by route change, Escape, the backdrop or the X.
 */
export default function Sidebar({ open, onClose, collapsed, onToggleCollapse }) {
  const { pathname } = useLocation();
  const navigate     = useNavigate();
  const nav          = getNavModel();
  const name         = getUserName();
  const panelRef     = useRef(null);

  const settingsActive = nav.settings.some((s) => pathname.startsWith(s.to));
  // null = automatic (open while on a settings page); a click records the user's choice
  const [settingsPref, setSettingsPref] = useState(null);
  const settingsOpen = settingsPref ?? settingsActive;

  // Drawer: Escape closes it, page scroll is locked while it covers the screen,
  // and focus moves into it so keyboard users land on the menu.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    const onResize = () => { if (window.innerWidth >= 1024) onClose(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector('a, button')?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.body.style.overflow = prev || '';
    };
  }, [open, onClose]);

  const handleLogout = () => {
    onClose();
    localStorage.removeItem('wqr_token');
    navigate('/login', { replace: true });
  };

  const linkClass = (item) => ({ isActive }) => {
    const active = item.match ? item.match(pathname) : isActive;
    return `sb-link${active ? ' active' : ''}`;
  };

  const SettingsIcon = nav.settingsIcon;

  return (
    <>
      {open && <div className="sb-overlay" onClick={onClose} aria-hidden="true" />}

      <aside
        ref={panelRef}
        className={`sb${open ? ' is-open' : ''}`}
        aria-label="Main navigation"
      >
        <div className="sb-brand">
          <Link to={nav.home} className="sb-brand-link" title="Cardhub Invitations">
            <span className="sb-mark" aria-hidden="true">C</span>
            <span className="sb-brand-text">
              <strong>Cardhub</strong>
              <span>Invitations</span>
            </span>
          </Link>
          <button type="button" className="sb-close" onClick={onClose} aria-label="Close menu">
            <FiX size={20} />
          </button>
        </div>

        <div className="sb-scroll">
          <p className="sb-section-label">Menu</p>
          <ul className="sb-nav">
            {nav.main.map((item) => (
              <li key={`${item.to}-${item.label}`}>
                <NavLink to={item.to} end={item.end} className={linkClass(item)} title={collapsed ? item.label : undefined}>
                  <item.icon aria-hidden="true" />
                  <span className="sb-link-label">{item.label}</span>
                </NavLink>
              </li>
            ))}

            {nav.settings.length > 0 && (
              <li>
                <button
                  type="button"
                  className={`sb-link${settingsActive && (collapsed || !settingsOpen) ? ' active' : ''}`}
                  aria-expanded={settingsOpen}
                  aria-controls="sb-settings"
                  onClick={() => (collapsed ? onToggleCollapse() : setSettingsPref(!settingsOpen))}
                  title={collapsed ? 'Settings' : undefined}
                >
                  <SettingsIcon aria-hidden="true" />
                  <span className="sb-link-label">Settings</span>
                  <FiChevronDown size={16} className={`sb-caret${settingsOpen ? ' is-open' : ''}`} aria-hidden="true" />
                </button>
                {settingsOpen && !collapsed && (
                  <ul className="sb-sub" id="sb-settings">
                    {nav.settings.map((item) => (
                      <li key={item.to}>
                        <NavLink to={item.to} className={linkClass(item)}>
                          <item.icon aria-hidden="true" />
                          <span className="sb-link-label">{item.label}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )}
          </ul>
        </div>

        {nav.scanAction && (
          <NavLink
            to={nav.scanAction.to}
            className={({ isActive }) => `sb-action${isActive ? ' active' : ''}`}
            title={collapsed ? nav.scanAction.label : undefined}
          >
            <nav.scanAction.icon aria-hidden="true" />
            <span className="sb-link-label">{nav.scanAction.label}</span>
          </NavLink>
        )}

        <div className="sb-footer">
          <div className="sb-user">
            <span className="sb-avatar" aria-hidden="true">{initials(name)}</span>
            <span className="sb-user-text">
              <span className="sb-user-name">{name || 'Signed in'}</span>
              <span className="sb-user-role">{roleLabel(nav.role)}</span>
            </span>
            <button type="button" className="sb-logout" onClick={handleLogout} aria-label="Sign out" title="Sign out">
              <FiLogOut size={17} />
            </button>
          </div>
          <button
            type="button"
            className="sb-collapse"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-pressed={collapsed}
          >
            <FiChevronsLeft size={17} aria-hidden="true" />
            <span>Collapse</span>
          </button>
        </div>
      </aside>
    </>
  );
}
