import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiArrowRight, FiBarChart2, FiCalendar, FiCheckCircle, FiClock, FiHeart, FiMapPin,
  FiPlus, FiShield, FiUserCheck, FiUsers, FiXCircle, FiMail,
} from 'react-icons/fi';
import { getGlobalStats, listEvents } from '../utils/api';
import { getRole, getUserName } from '../utils/auth';
import { SmsBalanceCard } from '../components/SmsBalance';
import '../styles/dashboard.css';

/* ── Formatting ──────────────────────────────────────────────────────── */

const plainNumber   = new Intl.NumberFormat('en-US');
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

// 1,284 · 12.9K — and '—' while a value is unavailable (never a made-up zero)
function fmt(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return Math.abs(n) >= 10000 ? compactNumber.format(n) : plainNumber.format(n);
}

function formatDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTime(raw) {
  if (!raw) return '';
  return new Date(raw).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Upcoming / Today / Past from the event's own date — the same rule as the events page */
function eventStatus(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 86400000);
  if (diff === 0) return { key: 'today', label: 'Today', tone: 'gold' };
  if (diff > 0)   return { key: 'upcoming', label: diff === 1 ? 'Tomorrow' : `In ${diff} days`, tone: 'lavender' };
  return { key: 'past', label: 'Past', tone: 'muted' };
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function loadFailure(err, what) {
  const status = err?.response?.status;
  if (status === 503) return `The server is busy — could not load ${what}. Try again in a moment.`;
  if (status === 504 || err?.code === 'ECONNABORTED') return `Loading ${what} took too long. Try again.`;
  if (!err?.response) return `Could not reach the server to load ${what}. Check your connection.`;
  return err.response.data?.message || `Could not load ${what}.`;
}

/* ── Building blocks ─────────────────────────────────────────────────── */

function Stat({ icon: Icon, label, value, hint, tone }) {
  return (
    <div className={`dash-stat dash-stat--${tone}`}>
      <span className="dash-stat-icon" aria-hidden="true"><Icon size={18} /></span>
      <p className="dash-stat-label">{label}</p>
      <p className="dash-stat-value">{fmt(value)}</p>
      {hint && <p className="dash-stat-hint">{hint}</p>}
    </div>
  );
}

function LoadError({ message, onRetry }) {
  return (
    <div className="ui-alert ui-alert--error dash-error" role="alert">
      <FiXCircle size={16} />
      <span>{message}</span>
      <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={onRetry}>Try again</button>
    </div>
  );
}

/* ── Page ────────────────────────────────────────────────────────────── */

export default function DashboardPage() {
  const navigate = useNavigate();
  const role       = getRole();
  const isPlatform = role === 'super_admin';          // platform owner: no event operations (route guards agree)
  const firstName  = String(getUserName() || '').trim().split(/\s+/)[0];

  const [stats,          setStats]          = useState(null);
  const [recentCheckins, setRecentCheckins] = useState([]);
  const [recentRSVP,     setRecentRSVP]     = useState([]);
  const [events,         setEvents]         = useState([]);
  const [eventTotal,     setEventTotal]     = useState(0);
  const [loading,        setLoading]        = useState(true);
  // Each source fails on its own: failed stats are never shown as zeros
  const [statsError,     setStatsError]     = useState('');
  const [eventsError,    setEventsError]    = useState('');
  const [reloadKey,      setReloadKey]      = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([getGlobalStats(), listEvents()]).then(([s, e]) => {
      if (!alive) return;
      if (s.status === 'fulfilled' && s.value.data?.stats) {
        setStatsError('');
        setStats(s.value.data.stats);
        setRecentCheckins(s.value.data.recent_checkins || []);
        setRecentRSVP(s.value.data.recent_rsvp || []);
      } else {
        setStats(null);
        setStatsError(loadFailure(s.reason, 'dashboard figures'));
      }
      if (e.status === 'fulfilled') {
        const list = e.value.data?.events || [];
        setEventsError('');
        setEventTotal(list.length);
        setEvents(list.slice(0, 6));
      } else {
        setEvents([]);
        setEventsError(loadFailure(e.reason, 'recent events'));
      }
      setLoading(false);
    });
    return () => { alive = false; };
  }, [reloadKey]);

  const retry = () => { setLoading(true); setReloadKey((k) => k + 1); };

  const attendanceRate = stats?.attendance_rate;
  const actions = isPlatform
    ? [
        { to: '/users',   icon: FiUserCheck, label: 'Users & Roles', sub: 'Accounts and permissions' },
        { to: '/admin',   icon: FiShield,    label: 'Admin Panel',   sub: 'Platform overview' },
        { to: '/history', icon: FiBarChart2, label: 'View Reports',  sub: 'Check-in activity' },
      ]
    : [
        { to: '/events?new=1', icon: FiPlus,      label: 'Create Event',   sub: 'Start a new celebration', primary: true },
        { to: '/events',       icon: FiCalendar,  label: 'Manage Events',  sub: 'Guests, cards and sharing' },
        { to: '/contacts',     icon: FiUsers,     label: 'Guest Contacts', sub: 'Everyone you have invited' },
        { to: '/history',      icon: FiBarChart2, label: 'View Reports',   sub: 'Check-in activity' },
      ];

  return (
    <div className="ui-page dash-page page-enter">

      {/* ── A. Welcome ── */}
      <header className="dash-welcome">
        <div className="dash-welcome-text">
          <span className="ui-eyebrow">{greeting()}</span>
          <h1>{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</h1>
          <p>{isPlatform
            ? 'A view of activity across the whole platform.'
            : 'Manage your invitations and events from one place.'}</p>
        </div>
        {!isPlatform && (
          <button type="button" className="ui-btn ui-btn--primary dash-welcome-cta" onClick={() => navigate('/events?new=1')}>
            <FiPlus size={18} /> Create Event
          </button>
        )}
      </header>

      {/* Live Beem SMS credits — shown only to users with that permission; never blocks the page */}
      <SmsBalanceCard />

      {loading ? (
        <div className="ui-loading"><span className="ui-spinner" aria-hidden="true" /> Loading your dashboard…</div>
      ) : (
        <>
          {statsError && <LoadError message={statsError} onRetry={retry} />}

          {/* ── B. Key statistics ── */}
          {stats && (
            <section className="dash-stats" aria-label="Key figures">
              <Stat icon={FiCalendar}    tone="gold"     label="Events"              value={stats.total_events} />
              <Stat icon={FiMail}        tone="lavender" label="Invitations"         value={stats.total_invitations} />
              <Stat icon={FiHeart}       tone="blush"    label="Confirmed attendance" value={stats.rsvp_attending}
                hint={stats.rsvp_declined !== undefined ? `${fmt(stats.rsvp_declined)} declined` : null} />
              <Stat icon={FiCheckCircle} tone="green"    label="Checked in"          value={stats.checked_in}
                hint={attendanceRate !== undefined && attendanceRate !== null ? `${attendanceRate}% of invitations` : null} />
              {isPlatform && stats.total_users !== undefined && (
                <Stat icon={FiUserCheck} tone="lavender" label="Users" value={stats.total_users} />
              )}
            </section>
          )}

          {/* ── C. Quick actions ── */}
          <nav className="dash-actions" aria-label="Quick actions">
            {actions.map((a) => (
              <Link key={a.to} to={a.to} className={`dash-action${a.primary ? ' dash-action--primary' : ''}`}>
                <span className="dash-action-icon" aria-hidden="true"><a.icon size={18} /></span>
                <span className="dash-action-text">
                  <strong>{a.label}</strong>
                  <small>{a.sub}</small>
                </span>
                <FiArrowRight size={16} className="dash-action-arrow" aria-hidden="true" />
              </Link>
            ))}
          </nav>

          {/* ── D. Recent events ── */}
          <section className="dash-section" aria-labelledby="dash-events-title">
            <div className="ui-card-head">
              <h2 id="dash-events-title" className="dash-section-title">
                {isPlatform ? 'Latest events on the platform' : 'Your recent events'}
              </h2>
              {!isPlatform && eventTotal > events.length && (
                <Link to="/events" className="ui-link">All {eventTotal} events <FiArrowRight size={14} /></Link>
              )}
            </div>

            {eventsError ? (
              <LoadError message={eventsError} onRetry={retry} />
            ) : events.length === 0 ? (
              /* ── E. Empty state ── */
              <div className="ui-card ui-empty dash-empty">
                <div className="ui-empty-icon"><FiCalendar size={26} /></div>
                <h3>Your next celebration starts here.</h3>
                <p>{isPlatform
                  ? 'No events have been created on the platform yet.'
                  : 'Create your first event and start managing invitations.'}</p>
                {!isPlatform && (
                  <button type="button" className="ui-btn ui-btn--primary" onClick={() => navigate('/events?new=1')}>
                    <FiPlus size={16} /> Create Event
                  </button>
                )}
              </div>
            ) : (
              <ul className="dash-events">
                {events.map((ev) => {
                  const status   = eventStatus(ev.event_date);
                  const invited  = Number(ev.total_invitations ?? 0);
                  const campaign = ev.event_mode === 'contribution';
                  return (
                    <li key={ev.id} className="ui-card dash-event">
                      <div className="dash-event-top">
                        <span className="dash-event-type">{campaign ? 'Contribution campaign' : (ev.event_type || 'Event')}</span>
                        {status && <span className={`ui-badge ui-badge--${status.tone}`}>{status.label}</span>}
                      </div>
                      <h3 className="dash-event-name">{ev.event_name}</h3>
                      <ul className="dash-event-meta">
                        {ev.event_date && <li><FiCalendar size={13} aria-hidden="true" /> {formatDate(ev.event_date)}</li>}
                        {ev.venue && <li><FiMapPin size={13} aria-hidden="true" /> {ev.venue}</li>}
                        <li><FiUsers size={13} aria-hidden="true" /> {fmt(invited)} {invited === 1 ? 'guest' : 'guests'}
                          {!campaign && Number(ev.rsvp_attending) > 0 && <> · {fmt(ev.rsvp_attending)} confirmed</>}
                        </li>
                      </ul>
                      {!isPlatform && (
                        <Link to={`/events/${ev.id}`} className="ui-btn ui-btn--secondary dash-event-cta">
                          Manage Event <FiArrowRight size={15} />
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* ── Latest activity (real check-ins and RSVPs only) ── */}
          {stats && (recentRSVP.length > 0 || recentCheckins.length > 0) && (
            <section className="dash-activity" aria-label="Latest activity">
              <div className="ui-card dash-activity-card">
                <div className="ui-card-head">
                  <h2 className="ui-card-title">Latest RSVPs</h2>
                </div>
                {recentRSVP.length === 0 ? (
                  <p className="dash-empty-line">No RSVP responses yet</p>
                ) : (
                  <ul className="dash-activity-list">
                    {recentRSVP.slice(0, 5).map((r, i) => {
                      const yes = r.response === 'attending';
                      return (
                        <li key={i}>
                          <span className="dash-activity-main">
                            <strong>{r.guest_name}</strong>
                            {r.event_name && <small>{r.event_name}</small>}
                          </span>
                          <span className="dash-activity-side">
                            <span className={`ui-badge ui-badge--${yes ? 'green' : 'red'}`}>
                              {yes ? <FiCheckCircle size={11} aria-hidden="true" /> : <FiXCircle size={11} aria-hidden="true" />}
                              {yes ? 'Attending' : 'Declined'}
                            </span>
                            <small>{formatTime(r.created_at)}</small>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="ui-card dash-activity-card">
                <div className="ui-card-head">
                  <h2 className="ui-card-title">Latest check-ins</h2>
                  <Link to="/history" className="ui-link"><FiClock size={13} /> History</Link>
                </div>
                {recentCheckins.length === 0 ? (
                  <p className="dash-empty-line">No check-ins yet</p>
                ) : (
                  <ul className="dash-activity-list">
                    {recentCheckins.slice(0, 5).map((c, i) => (
                      <li key={i}>
                        <span className="dash-activity-main">
                          <strong>{c.guest_name}</strong>
                          {c.event_name && <small>{c.event_name}</small>}
                        </span>
                        <span className="dash-activity-side">
                          <span className="dash-code">{c.code}</span>
                          <small>{formatTime(c.used_at)}</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
