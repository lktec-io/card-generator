import {
  FiGrid, FiCalendar, FiUsers, FiBarChart2, FiSettings, FiUserCheck, FiShield, FiCamera, FiClock,
} from 'react-icons/fi';
import { getRole } from '../../utils/auth';

/**
 * The sidebar's navigation model, per role. It only decides what is LINKED:
 * access is still enforced by the route guards in App.jsx and by the API.
 *
 * Routes that left the sidebar are all still registered and reachable:
 *   /create  → Event → Card Generator tab (and the dashboard)
 *   /import  → Event → Guests → Import Guests, and Event → Card Generator
 *   /verify  → the "Scan & Verify" action below, and Event → Check-in
 */
export function getNavModel() {
  const role         = getRole();
  const isSuper      = role === 'super_admin';
  const isAdminRole  = role === 'admin';
  const isManager    = role === 'event_manager';
  const operational  = isAdminRole || isManager;

  const main = [];
  if (isSuper || isAdminRole) main.push({ to: '/dashboard', icon: FiGrid, label: 'Dashboard', end: true });
  if (operational) {
    main.push({
      to: '/events', icon: FiCalendar, label: 'My Events',
      // the card generator and import screens are part of an event's workflow now
      match: (p) => p.startsWith('/events') || p.startsWith('/create') || p.startsWith('/import'),
    });
    main.push({ to: '/contacts', icon: FiUsers, label: 'Guest Contacts' });
  }
  if (operational || isSuper) main.push({ to: '/history', icon: FiBarChart2, label: 'Reports' });
  if (!operational && !isSuper) {
    // verifiers / gate staff: their whole job is on two screens
    main.push({ to: '/verify',  icon: FiCamera, label: 'Scan & Verify' });
    main.push({ to: '/history', icon: FiClock,  label: 'My Scan History' });
  }

  const settings = (isSuper || isAdminRole)
    ? [
        { to: '/users', icon: FiUserCheck, label: 'Users & Roles' },
        { to: '/admin', icon: FiShield,    label: 'Admin Panel' },
      ]
    : [];

  return {
    role,
    main,
    settings,
    settingsIcon: FiSettings,
    // event-day shortcut for people who also check guests in
    scanAction: operational ? { to: '/verify', icon: FiCamera, label: 'Scan & Verify' } : null,
    home: (isSuper || isAdminRole) ? '/dashboard' : operational ? '/events' : '/verify',
    canSearch: operational,
  };
}

export function roleLabel(role) {
  if (role === 'super_admin')   return 'Super Admin';
  if (role === 'admin')         return 'Admin';
  if (role === 'event_manager') return 'Event Manager';
  if (role === 'gate_staff')    return 'Gate Staff';
  return 'Verifier';
}

const TITLES = [
  [/^\/dashboard/, 'Dashboard'],
  [/^\/events\/\d+/, 'Event'],
  [/^\/events/, 'My Events'],
  [/^\/contacts/, 'Guest Contacts'],
  [/^\/create/, 'Card Generator'],
  [/^\/import/, 'Import Guests'],
  [/^\/history/, 'Reports'],
  [/^\/verify/, 'Scan & Verify'],
  [/^\/users/, 'Users & Roles'],
  [/^\/admin/, 'Admin Panel'],
];

export function pageTitle(pathname) {
  const hit = TITLES.find(([re]) => re.test(pathname));
  return hit ? hit[1] : '';
}
