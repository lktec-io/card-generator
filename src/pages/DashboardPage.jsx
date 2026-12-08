import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  FiArrowRight, FiCalendar, FiCheckCircle, FiChevronRight, FiClock, FiImage,
  FiMail, FiMapPin, FiPlus, FiRefreshCw, FiUserCheck, FiXCircle,
} from 'react-icons/fi';
import { getGlobalStats, listEvents } from '../utils/api';
import { isAdmin, getUserName } from '../utils/auth';
import { SmsBalanceCard } from '../components/SmsBalance';
import '../styles/ui-green.css';
import '../styles/dashboard.css';

/* ── Formatting ──────────────────────────────────────────────────────── */

const plainNumber   = new Intl.NumberFormat('en-US');
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

// 1,284 · 12.9K — and '—' while a value is unavailable
function fmt(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return Math.abs(n) >= 10000 ? compactNumber.format(n) : plainNumber.format(n);
}

function percentOf(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function formatDate(raw) {
  if (!raw) return '—';
  return new Date(raw).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTime(raw) {
  if (!raw) return '—';
  return new Date(raw).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

/** Upcoming / Today / Past, from the event's own date. No date → no status. */
function eventStatus(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = day(d) - day(new Date());
  if (diff === 0) return { key: 'today', label: 'Today' };
  return diff > 0 ? { key: 'upcoming', label: 'Upcoming' } : { key: 'past', label: 'Past' };
}

/* ── Building blocks ─────────────────────────────────────────────────── */

function StatCard({ icon, label, value, hint }) {
  return (
    <div className="dg-stat">
      <span className="dg-stat-icon" aria-hidden="true">{icon}</span>
      <div className="dg-stat-body">
        <p className="dg-stat-label">{label}</p>
        <p className="dg-stat-value">{fmt(value)}</p>
        {hint && <p className="dg-stat-hint">{hint}</p>}
      </div>
    </div>
  );
}

function Meter({ value, label }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="dg-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <div className="dg-meter-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

// Each status pairs a colour with an icon and a text label, never colour alone.
const RSVP_STATUSES = [
  { key: 'attending', label: 'Attending',      tone: 'ok',      Icon: FiCheckCircle },
  { key: 'awaiting',  label: 'Awaiting reply', tone: 'neutral', Icon: FiClock },
  { key: 'declined',  label: 'Declined',       tone: 'bad',     Icon: FiXCircle },
];

function RsvpBreakdown({ attending, declined, awaiting }) {
  const counts = { attending, declined, awaiting };
  const total  = attending + declined + awaiting;
  return (
    <>
      <div className="dg-rsvp-bar" role="img"
        aria-label={RSVP_STATUSES.map((s) => `${s.label}: ${plainNumber.format(counts[s.key])}`).join(', ')}>
        {total === 0
          ? <span className="dg-rsvp-track" />
          : RSVP_STATUSES.filter((s) => counts[s.key] > 0).map((s) => (
            <span key={s.key} className={`dg-rsvp-seg dg-tone--${s.tone}`} style={{ flexGrow: counts[s.key] }} />
          ))}
      </div>
      <ul className="dg-rsvp-legend">
        {RSVP_STATUSES.map((s) => (
          <li key={s.key}>
            <s.Icon className={`dg-tone-text--${s.tone}`} aria-hidden="true" />
            <span className="dg-rsvp-label">{s.label}</span>
            <strong>{fmt(counts[s.key])}</strong>
            <span className="dg-rsvp-share">{total > 0 ? `${Math.round((counts[s.key] / total) * 100)}%` : '—'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ── Load errors ─────────────────────────────────────────────────────── */

function loadFailure(err, what) {
  const status = err?.response?.status;
  if (status === 503) return `The server is busy — could not load ${what}. Try again in a moment.`;
  if (status === 504 || err?.code === 'ECONNABORTED') return `Loading ${what} took too long. Try again.`;
  if (!err?.response) return `Could not reach the server to load ${what}. Check your connection.`;
  return err.response.data?.message || `Could not load ${what}.`;
}

function LoadError({ message, onRetry }) {
  return (
    <div className="dg-error" role="alert">
      <span>{message}</span>
      <button type="button" className="dg-retry" onClick={onRetry}><FiRefreshCw aria-hidden="true" /> Try again</button>
    </div>
  );
}

/* ── Page component ──────────────────────────────────────────────────── */

export default function DashboardPage() {
  const [stats,          setStats]          = useState(null);
  const [recentCheckins, setRecentCheckins] = useState([]);
  const [recentRSVP,     setRecentRSVP]     = useState([]);
  const [events,         setEvents]         = useState([]);
  const [loading,        setLoading]        = useState(true);
  // Each source fails on its own: a slow or failed events list must not hide
  // the stats, and failed stats must never be shown as zeros.
  const [statsError,     setStatsError]     = useState('');
  const [eventsError,    setEventsError]    = useState('');
  const [reloadKey,      setReloadKey]      = useState(0);
  const navigate = useNavigate();
  const name = getUserName();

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
        setEventsError('');
        setEvents(e.value.data?.events?.slice(0, 5) || []);
      } else {
        setEvents([]);
        setEventsError(loadFailure(e.reason, 'recent events'));
      }
      setLoading(false);
    });
    return () => { alive = false; };
  }, [reloadKey]);

  const retry = () => { setLoading(true); setReloadKey((k) => k + 1); };

  const totalInv    = stats?.total_invitations ?? 0;
  const rsvpTotal   = (stats?.rsvp_attending ?? 0) + (stats?.rsvp_declined ?? 0);
  const rsvpPending = Math.max(0, totalInv - rsvpTotal);
  const platformBits = isAdmin() && stats ? [
    stats.total_users !== undefined && `${fmt(stats.total_users)} users`,
    stats.total_campaigns !== undefined && `${fmt(stats.total_campaigns)} campaigns`,
  ].filter(Boolean) : [];

  return (
    <div className="dashboard-page ui-green page-enter">

      {/* ── Heading + welcome ── */}
      <header className="g-page-head">
        <div>
          <p className="g-eyebrow">Overview</p>
          <h1 className="g-title">Dashboard</h1>
          <p className="g-subtitle">
            {name ? <>Welcome back, <strong>{name}</strong>. </> : 'Welcome back. '}
            Here is how your events are doing today.
            {platformBits.length > 0 && <span className="dg-platform"> · {platformBits.join(' · ')}</span>}
          </p>
        </div>
        <div className="g-head-actions">
          <button className="g-btn g-btn--ghost" onClick={() => navigate('/create')}>
            <FiImage aria-hidden="true" /> Create Cards
          </button>
          <button className="g-btn g-btn--primary" onClick={() => navigate('/events?new=1')}>
            <FiPlus aria-hidden="true" /> New Event
          </button>
        </div>
      </header>

      {/* Live Beem SMS credits — hidden for users without the permission; never blocks the dashboard */}
      <div className="dg-sms"><SmsBalanceCard /></div>

      {loading ? (
        <div className="g-loading"><span className="g-spinner" aria-hidden="true" /> Loading dashboard…</div>
      ) : (
        <>
          {statsError && <LoadError message={statsError} onRetry={retry} />}

          {/* ── Four headline figures, all from /stats/global ── */}
          {stats && (
            <section className="dg-stats" aria-label="Key figures">
              <StatCard icon={<FiCalendar />}  label="Total Events"      value={stats.total_events} />
              <StatCard icon={<FiMail />}      label="Total Invitations" value={stats.total_invitations} />
              <StatCard icon={<FiUserCheck />} label="Confirmed (RSVP)"  value={stats.rsvp_attending}
                hint={`${fmt(rsvpTotal)} of ${fmt(totalInv)} replied`} />
              <StatCard icon={<FiCheckCircle />} label="Checked In"      value={stats.checked_in}
                hint={`${stats.attendance_rate ?? 0}% attendance · ${fmt(stats.pending)} pending`} />
            </section>
          )}

          <div className="dg-grid">
            {/* ── Recent events ── */}
            <section className="g-panel dg-events" aria-labelledby="dg-events-title">
              <div className="g-panel-head">
                <h2 id="dg-events-title" className="g-panel-title">Recent events</h2>
                <Link to="/events" className="g-link">View all <FiChevronRight aria-hidden="true" /></Link>
              </div>
              {eventsError ? (
                <LoadError message={eventsError} onRetry={retry} />
              ) : events.length === 0 ? (
                <div className="g-empty">
                  <FiCalendar aria-hidden="true" />
                  <p>No events yet.</p>
                  <button className="g-btn g-btn--primary" onClick={() => navigate('/events?new=1')}>
                    <FiPlus aria-hidden="true" /> Create your first event
                  </button>
                </div>
              ) : (
                <ul className="dg-event-list">
                  {events.map((ev) => {
                    const invited   = Number(ev.total_invitations ?? 0);
                    const checkedIn = Number(ev.checked_in ?? 0);
                    const st        = eventStatus(ev.event_date);
                    return (
                      <li key={ev.id}>
                        <Link to={`/events/${ev.id}`} className="dg-event">
                          <span className="dg-event-date" aria-hidden="true">
                            <FiCalendar />
                          </span>
                          <span className="dg-event-main">
                            <span className="dg-event-name">{ev.event_name}</span>
                            <span className="dg-event-meta">
                              {ev.event_type && <span>{ev.event_type}</span>}
                              {ev.event_date && <span>{formatDate(ev.event_date)}</span>}
                              {ev.venue && <span className="dg-event-venue"><FiMapPin aria-hidden="true" /> {ev.venue}</span>}
                            </span>
                          </span>
                          <span className="dg-event-side">
                            {st && <span className={`g-chip g-chip--${st.key}`}>{st.label}</span>}
                            <span className="dg-event-count"><strong>{fmt(checkedIn)}</strong> / {fmt(invited)} in</span>
                            <Meter value={percentOf(checkedIn, invited)} label={`${ev.event_name} check-in progress`} />
                          </span>
                          <FiArrowRight className="dg-event-arrow" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* ── RSVP responses ── */}
            {stats && (
              <section className="g-panel dg-rsvp" aria-labelledby="dg-rsvp-title">
                <div className="g-panel-head">
                  <h2 id="dg-rsvp-title" className="g-panel-title">RSVP responses</h2>
                  <span className="g-panel-hint">{fmt(rsvpTotal)} of {fmt(totalInv)} replied</span>
                </div>
                <RsvpBreakdown
                  attending={stats.rsvp_attending ?? 0}
                  declined={stats.rsvp_declined ?? 0}
                  awaiting={rsvpPending}
                />
              </section>
            )}
          </div>

          {/* ── Recent activity — only what /stats/global already returns ── */}
          {stats && (
            <div className="dg-grid dg-grid--even">
              <section className="g-panel" aria-labelledby="dg-recent-rsvp-title">
                <div className="g-panel-head">
                  <h2 id="dg-recent-rsvp-title" className="g-panel-title">Recent RSVPs</h2>
                  <Link to="/history" className="g-link">View all <FiChevronRight aria-hidden="true" /></Link>
                </div>
                {recentRSVP.length === 0 ? (
                  <p className="g-muted-line">No RSVP responses yet</p>
                ) : (
                  <ul className="dg-activity">
                    {recentRSVP.map((r, i) => {
                      const attending = r.response === 'attending';
                      return (
                        <li key={i}>
                          <span className={`dg-activity-dot ${attending ? 'dg-tone--ok' : 'dg-tone--bad'}`} aria-hidden="true" />
                          <span className="dg-activity-body">
                            <strong>{r.guest_name}</strong>
                            {r.event_name && <span>{r.event_name}</span>}
                          </span>
                          <span className="dg-activity-side">
                            <span className={`g-chip ${attending ? 'g-chip--ok' : 'g-chip--bad'}`}>
                              {attending ? <FiCheckCircle aria-hidden="true" /> : <FiXCircle aria-hidden="true" />}
                              {attending ? 'Attending' : 'Declined'}
                            </span>
                            <span className="dg-activity-time">{formatTime(r.created_at)}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="g-panel" aria-labelledby="dg-recent-checkin-title">
                <div className="g-panel-head">
                  <h2 id="dg-recent-checkin-title" className="g-panel-title">Recent check-ins</h2>
                  <Link to="/history" className="g-link">History <FiChevronRight aria-hidden="true" /></Link>
                </div>
                {recentCheckins.length === 0 ? (
                  <p className="g-muted-line">No check-ins yet</p>
                ) : (
                  <ul className="dg-activity">
                    {recentCheckins.map((c, i) => (
                      <li key={i}>
                        <span className="dg-activity-dot dg-tone--ok" aria-hidden="true" />
                        <span className="dg-activity-body">
                          <strong>{c.guest_name}</strong>
                          {c.event_name && <span>{c.event_name}</span>}
                        </span>
                        <span className="dg-activity-side">
                          <span className="g-code">{c.code}</span>
                          <span className="dg-activity-time">{formatTime(c.used_at)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
