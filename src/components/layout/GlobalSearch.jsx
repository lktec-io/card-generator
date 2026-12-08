import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiCalendar, FiSearch, FiUser, FiUsers } from 'react-icons/fi';
import { listEvents, searchGuests } from '../../utils/api';

/**
 * Global search over data the existing API already exposes, within the
 * signed-in user's scope (the server applies it):
 *   Events — GET /events, fetched once when the box is first focused
 *   Guests — GET /invitations/search?q=  (name match, server-limited to 20)
 * Invitation codes are not searchable server-side, so a code query is handed
 * to Guest Contacts, which searches codes inside the events the user can open.
 */
export default function GlobalSearch() {
  const navigate = useNavigate();
  const listId   = useId();
  const boxRef   = useRef(null);
  const inputRef = useRef(null);

  const [q, setQ]               = useState('');
  const [open, setOpen]         = useState(false);
  const [events, setEvents]     = useState(null);     // null = not loaded yet
  // Guest results are stored with the term they answer, so a stale answer is never shown
  const [guestRes, setGuestRes] = useState({ term: '', guests: [], state: 'idle' });
  const [active, setActive]     = useState(0);

  const term = q.trim();
  const fresh      = guestRes.term === term;
  const guests     = useMemo(
    () => (term.length >= 2 && fresh ? guestRes.guests : []),
    [term, fresh, guestRes.guests],
  );
  const guestState = term.length < 2 ? 'idle' : fresh ? guestRes.state : 'loading';

  const loadEvents = () => {
    if (events !== null) return;
    setEvents([]);
    listEvents()
      .then(({ data }) => setEvents(data.events || []))
      .catch(() => setEvents([]));
  };

  // Guests: debounced, and a superseded request is cancelled
  useEffect(() => {
    if (term.length < 2) return undefined;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchGuests(term, { signal: ctrl.signal })
        .then(({ data }) => setGuestRes({ term, guests: data.guests || [], state: 'done' }))
        .catch((err) => { if (err?.code !== 'ERR_CANCELED') setGuestRes({ term, guests: [], state: 'error' }); });
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [term]);

  const eventHits = useMemo(() => {
    if (term.length < 2 || !events) return [];
    const needle = term.toLowerCase();
    return events
      .filter((e) => String(e.event_name || '').toLowerCase().includes(needle)
        || String(e.venue || '').toLowerCase().includes(needle))
      .slice(0, 6);
  }, [events, term]);

  // One flat list drives keyboard navigation; groups are only presentation
  const items = useMemo(() => {
    const out = eventHits.map((e) => ({ kind: 'event', key: `e${e.id}`, data: e }));
    guests.slice(0, 8).forEach((g) => out.push({ kind: 'guest', key: `g${g.id}`, data: g }));
    if (term.length >= 2) out.push({ kind: 'contacts', key: 'contacts' });
    return out;
  }, [eventHits, guests, term]);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  // "/" focuses the search from anywhere that is not a text field
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const choose = (item) => {
    if (!item) return;
    setOpen(false);
    setQ('');
    if (item.kind === 'event')    navigate(`/events/${item.data.id}`);
    // the search result carries no event id, so the guest is opened in Guest Contacts by code
    if (item.kind === 'guest')    navigate(`/contacts?q=${encodeURIComponent(item.data.invitation_code || item.data.guest_name)}`);
    if (item.kind === 'contacts') navigate(`/contacts?q=${encodeURIComponent(term)}`);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); return; }
    if (!open || items.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActive((i) => (i - 1 + items.length) % items.length); }
    if (e.key === 'Enter')     { e.preventDefault(); choose(items[active]); }
  };

  const showPanel = open && term.length >= 2;
  const optionProps = (item) => {
    const my = items.indexOf(item);
    return {
      id: `${listId}-${my}`,
      role: 'option',
      'aria-selected': active === my,
      className: `gs-item${active === my ? ' is-active' : ''}`,
      onMouseEnter: () => setActive(my),
      onClick: () => choose(item),
    };
  };

  return (
    <div className="gs" ref={boxRef}>
      <label className="gs-field">
        <FiSearch size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={q}
          placeholder="Search events, guests or codes…"
          aria-label="Search events, guests or invitation codes"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-activedescendant={showPanel && items.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => { loadEvents(); setOpen(true); }}
          onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
          onKeyDown={onKeyDown}
        />
        {!q && <span className="gs-kbd" aria-hidden="true">/</span>}
      </label>

      {showPanel && (
        <div className="gs-panel" id={listId} role="listbox" aria-label="Search results">
          {eventHits.length > 0 && <p className="gs-group-label">Events</p>}
          {eventHits.map((e) => {
            const item = items.find((it) => it.key === `e${e.id}`);
            return (
              <button type="button" key={item.key} {...optionProps(item)}>
                <FiCalendar size={16} aria-hidden="true" />
                <span className="gs-item-main">
                  <span className="gs-item-title">{e.event_name}</span>
                  <span className="gs-item-sub">
                    {[e.event_type, e.event_date && new Date(e.event_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            );
          })}

          {guests.length > 0 && <p className="gs-group-label">Guests</p>}
          {guests.slice(0, 8).map((g) => {
            const item = items.find((it) => it.key === `g${g.id}`);
            return (
              <button type="button" key={item.key} {...optionProps(item)}>
                <FiUser size={16} aria-hidden="true" />
                <span className="gs-item-main">
                  <span className="gs-item-title">{g.guest_name}</span>
                  <span className="gs-item-sub">{g.status === 'used' ? 'Checked in' : 'Not checked in'}</span>
                </span>
                {g.invitation_code && <span className="gs-code">{g.invitation_code}</span>}
              </button>
            );
          })}

          {guestState === 'loading' && <p className="gs-note">Searching guests…</p>}
          {guestState === 'error' && <p className="gs-note">Guest search is unavailable right now.</p>}
          {guestState === 'done' && guests.length === 0 && eventHits.length === 0 && (
            <p className="gs-note">No events or guest names match “{term}”.</p>
          )}

          <p className="gs-group-label">More</p>
          <button type="button" {...optionProps(items[items.length - 1])}>
            <FiUsers size={16} aria-hidden="true" />
            <span className="gs-item-main">
              <span className="gs-item-title">Search Guest Contacts for “{term}”</span>
              <span className="gs-item-sub">Names, phone numbers and invitation codes across your events</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
