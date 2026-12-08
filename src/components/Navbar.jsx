import { useState, useEffect } from 'react';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  FiBriefcase, FiCalendar, FiCamera, FiClock, FiHome, FiImage, FiLogOut,
  FiMail, FiMenu, FiShield, FiUpload, FiUserCheck, FiUsers, FiX,
} from 'react-icons/fi';
import { isAdmin, isSuperAdmin, isEventManager, canManage, getRole, getUserName } from '../utils/auth';
import '../styles/components.css';
import '../styles/sidebar.css';

/*
 * App navigation — a sidebar on desktop, a slide-in drawer on smaller screens.
 * The destinations and who sees them are exactly the previous top-bar lists,
 * only grouped under headings. Route protection itself lives in App.jsx.
 */

const L = {
  dashboard: { to: '/dashboard', end: true,  Icon: FiHome,      label: 'Dashboard' },
  events:    { to: '/events',    end: false, Icon: FiCalendar,  label: 'Events' },
  create:    { to: '/create',    end: false, Icon: FiImage,     label: 'Create Cards' },
  import:    { to: '/import',    end: false, Icon: FiUpload,    label: 'Import' },
  verify:    { to: '/verify',    end: false, Icon: FiCamera,    label: 'Verify' },
  history:   { to: '/history',   end: false, Icon: FiClock,     label: 'History' },
  users:     { to: '/users',     end: false, Icon: FiUsers,     label: 'Users' },
  admin:     { to: '/admin',     end: false, Icon: FiShield,    label: 'Admin' },
};

// Super admin: platform owner — no operational access
const SUPER_ADMIN_NAV = [
  { title: 'Overview',       items: [L.dashboard] },
  { title: 'Activity',       items: [L.history] },
  { title: 'Administration', items: [L.users, L.admin] },
];

const ADMIN_NAV = [
  { title: 'Overview',       items: [L.dashboard] },
  { title: 'Events',         items: [L.events, L.create, L.import] },
  { title: 'Check-in',       items: [L.verify, L.history] },
  { title: 'Administration', items: [L.users, L.admin] },
];

const MANAGER_NAV = [
  { title: 'Events',   items: [L.events, L.create, L.import] },
  { title: 'Check-in', items: [L.verify, L.history] },
];

const VERIFIER_NAV = [
  { title: 'Check-in', items: [
    { ...L.verify,  label: 'Scan & Verify' },
    { ...L.history, label: 'My Scan History' },
  ] },
];

const DESKTOP_MIN = 1024;   // matches the sidebar breakpoint in sidebar.css

function getRoleLabel(role) {
  if (role === 'super_admin')   return 'Super Admin';
  if (role === 'admin')         return 'Admin';
  if (role === 'event_manager') return 'Manager';
  return 'Verifier';
}

function RoleIcon({ role }) {
  if (role === 'admin' || role === 'super_admin') return <FiShield aria-hidden="true" />;
  if (role === 'event_manager') return <FiBriefcase aria-hidden="true" />;
  return <FiUserCheck aria-hidden="true" />;
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  // The drawer is open only for the page it was opened on, so any navigation
  // closes it without an extra effect.
  const [openPath, setOpenPath] = useState(null);
  const open  = openPath === location.pathname;
  const close = () => setOpenPath(null);

  // Escape closes it; lock page scroll while it covers the screen
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpenPath(null); };
    // Past the breakpoint the sidebar is always shown, so drop the drawer state.
    const onResize = () => { if (window.innerWidth >= DESKTOP_MIN) setOpenPath(null); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.body.style.overflow = prev || '';
    };
  }, [open]);

  const role   = getRole();
  const name   = getUserName();
  const groups = isSuperAdmin() ? SUPER_ADMIN_NAV : isAdmin() ? ADMIN_NAV : isEventManager() ? MANAGER_NAV : VERIFIER_NAV;
  const logoTo = isSuperAdmin() || isAdmin() ? '/dashboard' : canManage() ? '/events' : '/verify';

  const handleLogout = () => {
    close();
    localStorage.removeItem('wqr_token');
    navigate('/login', { replace: true });
  };

  const brand = (
    <Link to={logoTo} className="sb-brand" onClick={close}>
      <span className="sb-brand-mark" aria-hidden="true"><FiMail /></span>
      <span className="sb-brand-text">Hi! Cardhub <em>Invitation</em></span>
    </Link>
  );

  return (
    <div className="sb-root">
      {/* Mobile / tablet bar — hidden on desktop, where the sidebar is always visible */}
      <header className="sb-topbar">
        <button
          type="button"
          className="sb-toggle"
          onClick={() => (open ? close() : setOpenPath(location.pathname))}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="app-sidebar"
        >
          {open ? <FiX /> : <FiMenu />}
        </button>
        {brand}
      </header>

      <div className={`sb-overlay${open ? ' is-open' : ''}`} onClick={close} aria-hidden="true" />

      <aside id="app-sidebar" className={`sb${open ? ' is-open' : ''}`} aria-label="Main navigation">
        <div className="sb-head">
          {brand}
          <button type="button" className="sb-close" onClick={close} aria-label="Close menu">
            <FiX />
          </button>
        </div>

        <nav className="sb-nav">
          {groups.map((g) => (
            <div className="sb-group" key={g.title}>
              <p className="sb-group-title">{g.title}</p>
              <ul>
                {g.items.map(({ to, end, Icon, label }) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      end={end}
                      onClick={close}
                      className={({ isActive }) => `sb-link${isActive ? ' active' : ''}`}
                    >
                      <Icon className="sb-link-icon" aria-hidden="true" />
                      <span>{label}</span>
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="sb-foot">
          {role && (
            <div className="sb-user">
              <span className="sb-avatar" aria-hidden="true">{initials(name || getRoleLabel(role))}</span>
              <span className="sb-user-text">
                <strong>{name || getRoleLabel(role)}</strong>
                <span className={`sb-role sb-role--${role}`}><RoleIcon role={role} /> {getRoleLabel(role)}</span>
              </span>
            </div>
          )}
          <button type="button" className="sb-logout" onClick={handleLogout} aria-label="Sign out">
            <FiLogOut aria-hidden="true" /> <span>Logout</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
