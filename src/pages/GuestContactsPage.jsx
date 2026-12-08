import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FiAlertTriangle, FiCalendar, FiCheck, FiChevronLeft, FiChevronRight, FiFilter,
  FiInfo, FiMessageCircle, FiPhoneOff, FiRefreshCw, FiSearch, FiUsers, FiX,
} from 'react-icons/fi';
import { listEvents, getEventCancellable } from '../utils/api';
import { validatePhone, displayPhone } from '../utils/phone';
import ContactComposer from '../components/contacts/ContactComposer';
import '../styles/contacts.css';

const PAGE_SIZE   = 50;
const CONCURRENCY = 3;      // gentle on the API: at most three event reads at once

function fmtDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function dayDiff(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((day(d) - day(new Date())) / 86400000);
}

/** One row per invitation — never merged, so every event association is kept. */
function toContacts(ev, invitations) {
  return (invitations || []).map((inv) => {
    const check = validatePhone(inv.phone_number);
    return {
      id:          inv.id,                        // stable invitation id
      guest_name:  inv.guest_name || '',
      phone_raw:   inv.phone_number || '',
      phone:       check.ok ? check.phone : '',
      phoneOk:     check.ok,
      phoneReason: check.reason || '',
      code:        inv.code || '',
      status:      inv.status,
      rsvp:        inv.rsvp_response || null,
      created_at:  inv.created_at,
      event_id:    ev.id,
      event_name:  ev.event_name || `Event #${ev.id}`,
      event_date:  ev.event_date || null,
      event_type:  ev.event_type || '',
      is_campaign: ev.event_mode === 'contribution',
    };
  });
}

function matches(c, needle, compact) {
  if (!needle) return true;
  if (c.guest_name.toLowerCase().includes(needle)) return true;
  if (c.event_name.toLowerCase().includes(needle)) return true;
  if (c.code.toLowerCase().includes(needle)) return true;
  if (compact) {
    if (c.code.toLowerCase().replace(/[^a-z0-9]/g, '').includes(compact)) return true;
    const digits = compact.replace(/\D/g, '');
    if (digits.length >= 3) {
      // match typed local (07…) and international (2557…) forms alike
      const local = digits.startsWith('0') ? digits.slice(1) : digits;
      if (c.phone.includes(local) || c.phone_raw.replace(/\D/g, '').includes(digits)) return true;
    }
  }
  return false;
}

export default function GuestContactsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQ = searchParams.get('q') || '';

  const [events, setEvents]       = useState([]);
  const [byEvent, setByEvent]     = useState({});        // eventId → contacts[]
  const [failed, setFailed]       = useState([]);        // event ids that could not be read
  const [phase, setPhase]         = useState('loading'); // loading | ready | error
  const [loadedCount, setLoadedCount] = useState(0);
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const ctrlRef = useRef(null);

  // The search text lives in the URL (?q=), so the global search can hand a
  // query to this page even while it is already open
  const q                       = urlQ;
  const deferredQ               = useDeferredValue(q);
  const [eventFilter, setEventFilter] = useState('');
  const [whenFilter, setWhenFilter]   = useState('all');
  const [phoneFilter, setPhoneFilter] = useState('all');
  const [sort, setSort]               = useState('newest');
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected]       = useState(() => new Set());
  const [composerOpen, setComposerOpen] = useState(false);

  // The page number belongs to one search + filter combination: change either and it is page 1 again
  const viewKey = [deferredQ, eventFilter, whenFilter, phoneFilter, sort].join('|');
  const [pageState, setPageState] = useState({ key: viewKey, page: 1 });
  const page    = pageState.key === viewKey ? pageState.page : 1;
  const setPage = (p) => setPageState({ key: viewKey, page: p });

  // Below the wide breakpoint the composer sits under the list: bring it into view
  useEffect(() => {
    if (!composerOpen || window.innerWidth >= 1360) return;
    document.getElementById('gc-composer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [composerOpen]);

  const updateQuery = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value.trim()) next.set('q', value); else next.delete('q');
    setSearchParams(next, { replace: true });
  };

  /* ── Load: the event list, then each event's guests ─────────────── */
  const readEvents = useCallback(async (list, signal) => {
    const queue = [...list];
    const worker = async () => {
      while (queue.length && !signal.aborted) {
        const ev = queue.shift();
        try {
          const { data } = await getEventCancellable(ev.id, { signal });
          if (signal.aborted) return;
          const contacts = toContacts({ ...ev, ...(data.event || {}) }, data.invitations);
          setByEvent((prev) => ({ ...prev, [ev.id]: contacts }));
          setFailed((prev) => prev.filter((id) => id !== ev.id));
        } catch (err) {
          if (signal.aborted || err?.code === 'ERR_CANCELED') return;
          setFailed((prev) => (prev.includes(ev.id) ? prev : [...prev, ev.id]));
        } finally {
          if (!signal.aborted) setLoadedCount((n) => n + 1);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
  }, []);

  // A full reload starts from a clean slate (the first load already does)
  const reloadAll = () => {
    setPhase('loading');
    setListError('');
    setLoadedCount(0);
    setFailed([]);
    setByEvent({});
    setEvents([]);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    listEvents()
      .then(async ({ data }) => {
        if (ctrl.signal.aborted) return;
        const list = data.events || [];
        setEvents(list);
        await readEvents(list, ctrl.signal);
        if (!ctrl.signal.aborted) setPhase('ready');
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setListError(err?.response?.data?.message || 'Could not load your events.');
        setPhase('error');
      });

    return () => ctrl.abort();
  }, [reloadKey, readEvents]);

  const retryFailed = async () => {
    const list = events.filter((e) => failed.includes(e.id));
    if (!list.length || !ctrlRef.current) return;
    setPhase('loading');
    setLoadedCount(events.length - list.length);
    await readEvents(list, ctrlRef.current.signal);
    if (!ctrlRef.current.signal.aborted) setPhase('ready');
  };

  /* ── Derived data ───────────────────────────────────────────────── */
  const all = useMemo(
    () => events.flatMap((e) => byEvent[e.id] || []),
    [events, byEvent],
  );

  // How many different events each number appears in — shown, never merged
  const eventsPerPhone = useMemo(() => {
    const m = new Map();
    all.forEach((c) => {
      if (!c.phone) return;
      if (!m.has(c.phone)) m.set(c.phone, new Set());
      m.get(c.phone).add(c.event_id);
    });
    return m;
  }, [all]);

  const filtered = useMemo(() => {
    const needle  = deferredQ.trim().toLowerCase();
    const compact = needle.replace(/[^a-z0-9]/g, '');
    const rows = all.filter((c) => {
      if (eventFilter && String(c.event_id) !== eventFilter) return false;
      if (phoneFilter === 'with' && !c.phoneOk) return false;
      if (phoneFilter === 'without' && c.phoneOk) return false;
      if (whenFilter !== 'all') {
        const d = dayDiff(c.event_date);
        if (whenFilter === 'upcoming' && !(d !== null && d >= 0)) return false;
        if (whenFilter === 'past' && !(d !== null && d < 0)) return false;
        if (whenFilter === 'nodate' && d !== null) return false;
      }
      return matches(c, needle, compact);
    });
    const byNewest = (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0);
    if (sort === 'name')  rows.sort((a, b) => a.guest_name.localeCompare(b.guest_name) || byNewest(a, b));
    else if (sort === 'event') rows.sort((a, b) => new Date(b.event_date || 0) - new Date(a.event_date || 0) || a.guest_name.localeCompare(b.guest_name));
    else rows.sort(byNewest);
    return rows;
  }, [all, deferredQ, eventFilter, phoneFilter, whenFilter, sort]);

  const pages    = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const curPage  = Math.min(page, pages);
  const pageRows = filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

  // Selection only ever holds ids from data this user was served
  const byId = useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const selectedContacts = useMemo(
    () => [...selected].map((id) => byId.get(id)).filter(Boolean),
    [selected, byId],
  );
  const filteredSelectable = useMemo(() => filtered.filter((c) => c.phoneOk), [filtered]);
  const filteredIds        = useMemo(() => new Set(filtered.map((c) => c.id)), [filtered]);
  const hiddenSelected     = selectedContacts.filter((c) => !filteredIds.has(c.id)).length;
  const pageSelectable     = pageRows.filter((c) => c.phoneOk);
  const pageAllSelected    = pageSelectable.length > 0 && pageSelectable.every((c) => selected.has(c.id));

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const togglePage = () => setSelected((prev) => {
    const next = new Set(prev);
    if (pageAllSelected) pageSelectable.forEach((c) => next.delete(c.id));
    else pageSelectable.forEach((c) => next.add(c.id));
    return next;
  });
  const selectAllFiltered = () => setSelected(new Set(filteredSelectable.map((c) => c.id)));
  const clearSelection    = () => { setSelected(new Set()); setComposerOpen(false); };

  const activeFilters = (eventFilter ? 1 : 0) + (whenFilter !== 'all' ? 1 : 0) + (phoneFilter !== 'all' ? 1 : 0);
  const resetFilters  = () => { setEventFilter(''); setWhenFilter('all'); setPhoneFilter('all'); setPage(1); };

  const loading = phase === 'loading';
  const total   = events.length;

  /* ── Render ─────────────────────────────────────────────────────── */
  return (
    <div className="ui-page gc-page page-enter">
      <header className="gc-header">
        <div>
          <span className="ui-eyebrow">Contact directory</span>
          <h1 className="gc-title">Guest Contacts</h1>
          <p className="gc-sub">
            Every guest from every event you manage, in one place. Event guest lists stay exactly as they are.
          </p>
        </div>
        <div className="gc-header-stats" aria-live="polite">
          <span><strong>{all.length.toLocaleString()}</strong> contacts</span>
          <span><strong>{eventsPerPhone.size.toLocaleString()}</strong> unique numbers</span>
          <span><strong>{total}</strong> events</span>
        </div>
      </header>

      {phase === 'error' ? (
        <div className="ui-card ui-empty">
          <div className="ui-empty-icon"><FiAlertTriangle size={26} /></div>
          <h3>Contacts could not be loaded</h3>
          <p>{listError}</p>
          <button type="button" className="ui-btn ui-btn--primary" onClick={reloadAll}>
            <FiRefreshCw size={16} /> Try again
          </button>
        </div>
      ) : (
        <>
          {loading && (
            <div className="gc-progress ui-card" role="status">
              <span className="ui-spinner" aria-hidden="true" />
              <div className="gc-progress-main">
                <p>Gathering guests from your events… <strong>{loadedCount}</strong> of <strong>{total || '…'}</strong></p>
                <div className="gc-progress-track" aria-hidden="true">
                  <div className="gc-progress-fill" style={{ width: `${total ? Math.round((loadedCount / total) * 100) : 0}%` }} />
                </div>
              </div>
            </div>
          )}

          {!loading && failed.length > 0 && (
            <div className="ui-alert ui-alert--warn gc-alert" role="alert">
              <FiAlertTriangle size={16} />
              <span>
                {failed.length} {failed.length === 1 ? 'event' : 'events'} could not be read, so {failed.length === 1 ? 'its' : 'their'} guests are not shown.
              </span>
              <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={retryFailed}>
                <FiRefreshCw size={14} /> Retry
              </button>
            </div>
          )}

          {!loading && total === 0 ? (
            <div className="ui-card ui-empty">
              <div className="ui-empty-icon"><FiUsers size={26} /></div>
              <h3>No contacts yet</h3>
              <p>Guests appear here as soon as they are added to one of your events.</p>
              <Link to="/events" className="ui-btn ui-btn--primary">Go to My Events</Link>
            </div>
          ) : (
            <div className={`gc-layout${composerOpen ? ' has-composer' : ''}`}>
              <section className="ui-card gc-list-card" aria-label="Contacts">
                {/* Search + filters */}
                <div className="gc-toolbar">
                  <label className="gc-search">
                    <FiSearch size={17} aria-hidden="true" />
                    <input
                      type="search"
                      value={q}
                      onChange={(e) => updateQuery(e.target.value)}
                      placeholder="Search name, phone, invitation code or event…"
                      aria-label="Search contacts by name, phone number, invitation code or event"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {q && (
                      <button type="button" className="gc-search-clear" onClick={() => updateQuery('')} aria-label="Clear search">
                        <FiX size={16} />
                      </button>
                    )}
                  </label>
                  <button
                    type="button"
                    className={`ui-btn ui-btn--secondary gc-filter-btn${activeFilters ? ' is-on' : ''}`}
                    aria-expanded={showFilters}
                    aria-controls="gc-filters"
                    onClick={() => setShowFilters((o) => !o)}
                  >
                    <FiFilter size={16} /> Filters{activeFilters ? ` (${activeFilters})` : ''}
                  </button>
                </div>

                {showFilters && (
                  <div className="gc-filters" id="gc-filters">
                    <label>
                      <span className="ui-label">Event</span>
                      <select className="ui-select" value={eventFilter} onChange={(e) => { setEventFilter(e.target.value); setPage(1); }}>
                        <option value="">All events</option>
                        {events.map((e) => (
                          <option key={e.id} value={String(e.id)}>
                            {e.event_name}{e.event_date ? ` — ${fmtDate(e.event_date)}` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="ui-label">Event date</span>
                      <select className="ui-select" value={whenFilter} onChange={(e) => { setWhenFilter(e.target.value); setPage(1); }}>
                        <option value="all">Any date</option>
                        <option value="upcoming">Upcoming &amp; today</option>
                        <option value="past">Past events</option>
                        <option value="nodate">No date set</option>
                      </select>
                    </label>
                    <label>
                      <span className="ui-label">Phone number</span>
                      <select className="ui-select" value={phoneFilter} onChange={(e) => { setPhoneFilter(e.target.value); setPage(1); }}>
                        <option value="all">All contacts</option>
                        <option value="with">Has a valid number</option>
                        <option value="without">Missing or invalid number</option>
                      </select>
                    </label>
                    <label>
                      <span className="ui-label">Sort by</span>
                      <select className="ui-select" value={sort} onChange={(e) => setSort(e.target.value)}>
                        <option value="newest">Recently added</option>
                        <option value="name">Name A–Z</option>
                        <option value="event">Event date</option>
                      </select>
                    </label>
                    {activeFilters > 0 && (
                      <button type="button" className="ui-link gc-reset" onClick={resetFilters}>Reset filters</button>
                    )}
                  </div>
                )}

                {/* Selection bar */}
                <div className={`gc-selbar${selected.size ? ' is-active' : ''}`} aria-live="polite">
                  {selected.size === 0 ? (
                    <>
                      <span className="gc-selbar-text">
                        {filtered.length.toLocaleString()} {filtered.length === 1 ? 'contact' : 'contacts'}
                        {deferredQ.trim() || activeFilters ? ' match' : ''}
                      </span>
                      {filteredSelectable.length > 0 && (
                        <button type="button" className="ui-link" onClick={selectAllFiltered}>
                          Select all {filteredSelectable.length.toLocaleString()} with a number
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="gc-selbar-text">
                        <FiCheck size={15} aria-hidden="true" /> <strong>{selected.size.toLocaleString()}</strong> selected
                        {hiddenSelected > 0 && <em> · {hiddenSelected} hidden by search or filters</em>}
                      </span>
                      <span className="gc-selbar-actions">
                        {filteredSelectable.length > selected.size && (
                          <button type="button" className="ui-link" onClick={selectAllFiltered}>
                            Select all {filteredSelectable.length.toLocaleString()} shown
                          </button>
                        )}
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={clearSelection}>
                          <FiX size={14} /> Clear
                        </button>
                        <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => setComposerOpen(true)}>
                          <FiMessageCircle size={15} /> Compose message
                        </button>
                      </span>
                    </>
                  )}
                </div>

                {/* List */}
                {filtered.length === 0 ? (
                  <div className="ui-empty gc-empty">
                    <div className="ui-empty-icon"><FiSearch size={24} /></div>
                    <h3>{loading ? 'Still gathering contacts…' : 'No contacts match'}</h3>
                    <p>{loading ? 'Guests appear here as each event is read.' : 'Try another name, number or code, or reset the filters.'}</p>
                  </div>
                ) : (
                  <>
                    <div className="gc-row gc-row--head" role="presentation">
                      <span className="gc-cell-pick">
                        <input
                          type="checkbox"
                          className="ui-checkbox"
                          checked={pageAllSelected}
                          disabled={pageSelectable.length === 0}
                          onChange={togglePage}
                          aria-label="Select every contact with a phone number on this page"
                        />
                      </span>
                      <span>Guest</span>
                      <span>Phone</span>
                      <span>Event</span>
                      <span>Code</span>
                      <span>Added</span>
                    </div>
                    <ul className="gc-rows">
                      {pageRows.map((c) => {
                        const inEvents = c.phone ? (eventsPerPhone.get(c.phone)?.size || 1) : 1;
                        const isSel = selected.has(c.id);
                        return (
                          <li key={c.id} className={`gc-row${isSel ? ' is-selected' : ''}`}>
                            <span className="gc-cell-pick">
                              <input
                                type="checkbox"
                                className="ui-checkbox"
                                checked={isSel}
                                disabled={!c.phoneOk}
                                onChange={() => toggle(c.id)}
                                aria-label={c.phoneOk ? `Select ${c.guest_name}` : `${c.guest_name} cannot be selected: ${c.phoneReason}`}
                                title={c.phoneOk ? undefined : c.phoneReason}
                              />
                            </span>
                            <span className="gc-cell-name">
                              <strong>{c.guest_name || '—'}</strong>
                              {inEvents > 1 && (
                                <span className="ui-badge ui-badge--lavender" title="This phone number appears in more than one of your events">
                                  In {inEvents} events
                                </span>
                              )}
                            </span>
                            <span className="gc-cell-phone" data-label="Phone">
                              {c.phoneOk ? displayPhone(c.phone_raw) : (
                                <span className="gc-nophone" title={c.phoneReason}>
                                  <FiPhoneOff size={13} aria-hidden="true" /> {c.phone_raw || 'No number'}
                                </span>
                              )}
                            </span>
                            <span className="gc-cell-event" data-label="Event">
                              <Link to={`/events/${c.event_id}`} className="gc-event-link">{c.event_name}</Link>
                              <small>
                                {c.event_date && <><FiCalendar size={11} aria-hidden="true" /> {fmtDate(c.event_date)}</>}
                                {c.is_campaign && <span className="ui-badge ui-badge--blush">Campaign</span>}
                              </small>
                            </span>
                            <span className="gc-cell-code" data-label="Code">
                              {c.code ? <span className="gc-code">{c.code}</span> : '—'}
                            </span>
                            <span className="gc-cell-date" data-label="Added">{fmtDate(c.created_at) || '—'}</span>
                          </li>
                        );
                      })}
                    </ul>

                    <nav className="gc-pager" aria-label="Contact pages">
                      <span>
                        {((curPage - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(curPage * PAGE_SIZE, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()}
                      </span>
                      {pages > 1 && (
                        <span className="gc-pager-ctrls">
                          <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={curPage <= 1} onClick={() => setPage(curPage - 1)} aria-label="Previous page">
                            <FiChevronLeft size={16} />
                          </button>
                          <span>Page {curPage} of {pages}</span>
                          <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={curPage >= pages} onClick={() => setPage(curPage + 1)} aria-label="Next page">
                            <FiChevronRight size={16} />
                          </button>
                        </span>
                      )}
                    </nav>
                  </>
                )}

                <p className="gc-footnote">
                  <FiInfo size={13} aria-hidden="true" />
                  One row per invitation. A guest invited to several events appears once per event, so every event record is kept.
                  Contacts without a valid phone number cannot be selected for messaging.
                </p>
              </section>

              {composerOpen && (
                <ContactComposer
                  contacts={selectedContacts}
                  onClose={() => setComposerOpen(false)}
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
