import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FiArrowRight, FiCalendar, FiCheckCircle, FiChevronDown, FiClock, FiGrid,
  FiList, FiMapPin, FiPhone, FiPlus, FiShield, FiTrash2, FiUserCheck, FiUsers,
} from 'react-icons/fi';
import { listEvents, createEvent, deleteEvent, listUsersDropdown } from '../utils/api';
import { isAdmin } from '../utils/auth';
import ConfirmModal from '../components/ConfirmModal';
import GlassModal from '../components/GlassModal';
import '../styles/events.css';
import '../styles/ui-green.css';
import '../styles/events-green.css';

const EVENT_TYPES = [
  'Wedding', 'Kitchen Party', 'Birthday', 'Sendoff',
  'Graduation', 'Conference', 'Church Event', 'Corporate Event',
];

const EMPTY_FORM = {
  event_name: '', event_type: 'Wedding', event_mode: 'invitation', event_date: '', event_time: '',
  venue: '', maps_link: '', contact_name: '', contact_phone: '',
  dress_code_main: '#d4af37', dress_code_secondary: '#1a1a2e', dress_code_accent: '#ffffff',
  dress_code_notes: '', template_id: null, assigned_to: '',
  name_color: '#111111', cn_color: '#222222',
};

// Same wording as the event page: the one assignee stored in events.assigned_to
function assigneeLabel(ev) {
  if (!ev.assigned_to) return 'Verifier: Not assigned';
  const name = ev.assigned_to_name || `User #${ev.assigned_to}`;
  return ev.assigned_to_role === 'event_manager' ? `Manager: ${name}` : `Verifier: ${name}`;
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

/** The secondary fields, shown only when an event is expanded. Data already loaded — no request. */
function EventDetails({ ev, id }) {
  const isContribution = ev.event_mode === 'contribution';
  return (
    <div className="ev-more" id={id}>
      <dl className="ev-more-grid">
        {ev.event_time && <div><dt><FiClock size={13} /> Time</dt><dd>{ev.event_time}</dd></div>}
        {ev.venue && <div><dt><FiMapPin size={13} /> Venue</dt><dd>{ev.venue}</dd></div>}
        {!isContribution && <div><dt><FiShield size={13} /> Assigned</dt><dd>{assigneeLabel(ev)}</dd></div>}
        {ev.contact_name && <div><dt><FiPhone size={13} /> Contact</dt><dd>{ev.contact_name}{ev.contact_phone ? ` · ${ev.contact_phone}` : ''}</dd></div>}
        <div><dt><FiUsers size={13} /> Invited</dt><dd>{ev.total_invitations ?? 0}</dd></div>
        {!isContribution && <div><dt><FiCheckCircle size={13} /> Checked in</dt><dd>{ev.checked_in ?? 0}</dd></div>}
        {!isContribution && <div><dt><FiUserCheck size={13} /> RSVP</dt><dd>{ev.rsvp_attending ?? 0} attending · {ev.rsvp_declined ?? 0} declined</dd></div>}
        {isContribution && <div><dt><FiCalendar size={13} /> Mode</dt><dd>Contribution campaign</dd></div>}
        {!isContribution && ev.maps_link && (
          <div><dt><FiMapPin size={13} /> Map</dt>
            <dd><a href={ev.maps_link} target="_blank" rel="noreferrer" className="ev-more-link" onClick={(e) => e.stopPropagation()}>Open directions</a></dd></div>
        )}
      </dl>
      {!isContribution && (ev.dress_code_main || ev.dress_code_secondary || ev.dress_code_accent || ev.dress_code_notes) && (
        <div className="ev-more-dress">
          <span className="ev-more-dress-label"><FiUsers size={13} /> Dress code</span>
          <span className="ev-more-swatches">
            {[['Primary', ev.dress_code_main], ['Secondary', ev.dress_code_secondary], ['Accent', ev.dress_code_accent]]
              .filter(([, c]) => c)
              .map(([label, c]) => <span key={label} className="ev-more-swatch" style={{ background: c }} title={`${label} ${c}`} aria-label={`${label} colour ${c}`} />)}
          </span>
          {ev.dress_code_notes && <p className="ev-more-dress-notes">{ev.dress_code_notes}</p>}
        </div>
      )}
    </div>
  );
}

function DetailsToggle({ ev, open, onToggle }) {
  return (
    <button
      type="button"
      className={`ev-more-toggle${open ? ' is-open' : ''}`}
      aria-expanded={open}
      aria-controls={`ev-more-${ev.id}`}
      onClick={(e) => onToggle(e, ev.id)}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {open ? 'Hide details' : 'View details'} <FiChevronDown size={15} aria-hidden="true" />
    </button>
  );
}

function formatDate(raw) {
  if (!raw) return null;
  return new Date(raw).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Cards open on Enter/Space as well as click — same destination as before. */
function openOnKey(e, go) {
  if (e.target !== e.currentTarget) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
}

export default function EventsPage() {
  const [events,     setEvents]     = useState([]);
  const [loading,    setLoading]    = useState(true);
  // "New Event" from the Dashboard arrives as /events?new=1 and opens the form
  const [searchParams, setSearchParams] = useSearchParams();
  const [showForm,   setShowForm]   = useState(() => searchParams.get('new') === '1');
  const [viewMode,   setViewMode]   = useState(() => localStorage.getItem('eventsView') || 'grid');

  const switchView = (v) => { setViewMode(v); localStorage.setItem('eventsView', v); };
  const [form,       setForm]       = useState(EMPTY_FORM);
  const [saving,     setSaving]     = useState(false);
  const [formError,  setFormError]  = useState('');
  const [deleteId,   setDeleteId]   = useState(null);
  const [usersList,  setUsersList]  = useState([]);
  // Each event expands on its own; nothing is expanded by default.
  const [openIds,    setOpenIds]    = useState(() => new Set());
  const navigate = useNavigate();

  // Drop ?new=1 once read, so a reload or Back does not reopen the form
  useEffect(() => {
    if (searchParams.has('new')) setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleDetails = (e, id) => {
    e.stopPropagation();                         // never opens the event page
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };


  const load = () => {
    setLoading(true);
    listEvents()
      .then(({ data }) => setEvents(data.events || []))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  useEffect(() => {
    if (isAdmin()) {
      listUsersDropdown().then(({ data }) => setUsersList(data.users || [])).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(f => ({ ...f, [name]: value }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.event_name.trim()) { setFormError('Event name is required.'); return; }
    setSaving(true);
    setFormError('');
    try {
      const { data } = await createEvent(form);
      setEvents(prev => [data.event, ...prev]);
      setShowForm(false);
      setForm(EMPTY_FORM);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to create event.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteEvent(id);
      setEvents(prev => prev.filter(e => e.id !== id));
    } catch {
      alert('Failed to delete event.');
    } finally {
      setDeleteId(null);
    }
  };

  return (
    <div className="events-page ui-green ep-page page-enter">
      <div className="events-container">

        {/* ── Header ── */}
        <header className="g-page-head">
          <div>
            <p className="g-eyebrow">My Events</p>
            <h1 className="g-title">Events</h1>
            <p className="g-subtitle">Manage weddings, parties, conferences and more — open an event to work with its guests.</p>
          </div>
          <div className="g-head-actions">
            <div className="ep-view" role="group" aria-label="Layout">
              <button type="button" className={`ep-view-btn${viewMode === 'list' ? ' active' : ''}`} onClick={() => switchView('list')} title="List view" aria-label="List view" aria-pressed={viewMode === 'list'}>
                <FiList />
              </button>
              <button type="button" className={`ep-view-btn${viewMode === 'grid' ? ' active' : ''}`} onClick={() => switchView('grid')} title="Grid view" aria-label="Grid view" aria-pressed={viewMode === 'grid'}>
                <FiGrid />
              </button>
            </div>
            <button className="g-btn g-btn--primary" onClick={() => { setShowForm(true); setFormError(''); }}>
              <FiPlus aria-hidden="true" /> New Event
            </button>
          </div>
        </header>

        {/* ── Create form — the same form, now in a centered dialog ── */}
        <GlassModal
          open={showForm}
          onClose={() => setShowForm(false)}
          title="New Event"
          subtitle="Fill in the event details. Only the name is required."
          icon={<FiCalendar />}
        >
            <form onSubmit={handleCreate} className="event-form">
              <p className="ef-section">Basics</p>

              {/* ── Name + type ── */}
              <div className="ef-row">
                <div className="ef-field ef-field--wide">
                  <label>Event Name *</label>
                  <input name="event_name" value={form.event_name} onChange={handleChange}
                    placeholder="e.g. John & Jane Wedding"
                    required />
                </div>
                <div className="ef-field">
                  <label>Category</label>
                  <select name="event_type" value={form.event_type} onChange={handleChange}>
                    {EVENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {/* ── Date + time ── */}
              <div className="ef-row">
                <div className="ef-field">
                  <label>Date</label>
                  <input name="event_date" type="date" value={form.event_date} onChange={handleChange} />
                </div>
                <div className="ef-field">
                  <label>Time</label>
                  <input name="event_time" type="text" value={form.event_time} onChange={handleChange} placeholder="e.g. 5:00 PM" />
                </div>
              </div>

              <p className="ef-section">Venue &amp; contact</p>
              {/* ── Venue + maps ── */}
              <div className="ef-row">
                <div className="ef-field ef-field--wide">
                  <label>Venue</label>
                  <input name="venue" value={form.venue} onChange={handleChange} placeholder="Venue name or address" />
                </div>
                <div className="ef-field ef-field--full">
                  <label>Google Maps Link</label>
                  <input name="maps_link" value={form.maps_link} onChange={handleChange} placeholder="https://maps.google.com/..." />
                </div>
              </div>

              {/* ── Contact ── */}
              <div className="ef-row">
                <div className="ef-field">
                  <label>Contact Name</label>
                  <input name="contact_name" value={form.contact_name} onChange={handleChange} placeholder="e.g. Event Coordinator" />
                </div>
                <div className="ef-field">
                  <label>Contact Phone</label>
                  <input name="contact_phone" type="tel" value={form.contact_phone} onChange={handleChange} placeholder="e.g. +255754123456" />
                </div>
              </div>

              <p className="ef-section">Dress code</p>
              {/* ── Dress code ── */}
              <div className="ef-row ef-row--3">
                <div className="ef-field">
                  <label>Primary Color</label>
                  <div className="color-picker-wrap">
                    <input type="color" name="dress_code_main" value={form.dress_code_main || '#d4af37'} onChange={handleChange} />
                    <span className="color-swatch" style={{ background: form.dress_code_main || '#d4af37' }} />
                    <span className="color-hex">{form.dress_code_main || '#d4af37'}</span>
                  </div>
                </div>
                <div className="ef-field">
                  <label>Secondary Color</label>
                  <div className="color-picker-wrap">
                    <input type="color" name="dress_code_secondary" value={form.dress_code_secondary || '#1a1a2e'} onChange={handleChange} />
                    <span className="color-swatch" style={{ background: form.dress_code_secondary || '#1a1a2e' }} />
                    <span className="color-hex">{form.dress_code_secondary || '#1a1a2e'}</span>
                  </div>
                </div>
                <div className="ef-field">
                  <label>Accent Color</label>
                  <div className="color-picker-wrap">
                    <input type="color" name="dress_code_accent" value={form.dress_code_accent || '#ffffff'} onChange={handleChange} />
                    <span className="color-swatch" style={{ background: form.dress_code_accent || '#ffffff' }} />
                    <span className="color-hex">{form.dress_code_accent || '#ffffff'}</span>
                  </div>
                </div>
              </div>
              <div className="ef-field ef-field--full">
                <label>Dress Code Notes</label>
                <textarea name="dress_code_notes" value={form.dress_code_notes} onChange={handleChange} rows={2}
                  placeholder="e.g. Ladies: Royal Blue gowns. Gentlemen: Black suit." />
              </div>

              {/* ── Assign (admin only) ── */}
              {isAdmin() && usersList.length > 0 && (
                <div className="ef-field ef-field--full">
                  <label>Assign To (optional)</label>
                  <select name="assigned_to" value={form.assigned_to} onChange={handleChange}>
                    <option value="">— No assignment —</option>
                    {usersList.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role === 'event_manager' ? 'Manager' : u.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {formError && <p className="ef-error">{formError}</p>}
              <div className="ef-actions">
                <button type="button" className="btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
                <button type="submit" className="btn-gold" disabled={saving}>
                  {saving ? 'Creating…' : 'Create Event'}
                </button>
              </div>
            </form>
        </GlassModal>

        {/* ── Events list ── */}
        {loading ? (
          <div className="g-loading"><span className="g-spinner" aria-hidden="true" /> Loading events…</div>
        ) : events.length === 0 ? (
          <div className="g-panel g-empty ep-empty">
            <FiCalendar aria-hidden="true" />
            <h3>No events yet</h3>
            <p>Create your first event to start managing invitations.</p>
            <button className="g-btn g-btn--primary" onClick={() => setShowForm(true)}>
              <FiPlus aria-hidden="true" /> New Event
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          /* ── GRID VIEW ── */
          <div className="events-grid">
            {events.map(ev => (
              <div
                key={ev.id}
                className="event-card"
                role="link"
                tabIndex={0}
                aria-label={`Open ${ev.event_name}`}
                onClick={() => navigate(`/events/${ev.id}`)}
                onKeyDown={(e) => openOnKey(e, () => navigate(`/events/${ev.id}`))}
              >
                <div className="event-card-body">
                  <div className="event-card-top">
                    <span className="ep-chips">
                      {ev.event_type && <span className="g-chip">{ev.event_type}</span>}
                      {eventStatus(ev.event_date) && <span className={`g-chip g-chip--${eventStatus(ev.event_date).key}`}>{eventStatus(ev.event_date).label}</span>}
                    </span>
                    <button className="event-delete-btn" onClick={e => { e.stopPropagation(); setDeleteId(ev.id); }} onKeyDown={(e) => e.stopPropagation()} title="Delete event" aria-label={`Delete ${ev.event_name}`}><FiTrash2 size={15} /></button>
                  </div>
                  <h3 className="event-card-name">{ev.event_name}</h3>
                  <div className="event-card-meta">
                    {ev.event_date && <span><FiCalendar size={13} /> {formatDate(ev.event_date)}</span>}
                    {ev.venue && <span className="ep-venue"><FiMapPin size={13} /> {ev.venue}</span>}
                  </div>
                  <div className="ep-figures">
                    <span><FiUsers size={13} aria-hidden="true" /><strong>{ev.total_invitations ?? 0}</strong> invited</span>
                    {ev.event_mode !== 'contribution' && <span><FiCheckCircle size={13} aria-hidden="true" /><strong>{ev.checked_in ?? 0}</strong> checked in</span>}
                    {ev.event_mode !== 'contribution' && <span><FiUserCheck size={13} aria-hidden="true" /><strong>{ev.rsvp_attending ?? 0}</strong> RSVP</span>}
                  </div>
                  {openIds.has(ev.id) && <EventDetails ev={ev} id={`ev-more-${ev.id}`} />}
                </div>
                <div className="event-card-footer">
                  <DetailsToggle ev={ev} open={openIds.has(ev.id)} onToggle={toggleDetails} />
                  <span className="event-card-open">Open event <FiArrowRight size={15} /></span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* ── LIST VIEW ── */
          <div className="events-list-view">
            {events.map(ev => (
              <div
                key={ev.id}
                className="events-list-row"
                role="link"
                tabIndex={0}
                aria-label={`Open ${ev.event_name}`}
                onClick={() => navigate(`/events/${ev.id}`)}
                onKeyDown={(e) => openOnKey(e, () => navigate(`/events/${ev.id}`))}
              >
                <span className="ep-row-icon" aria-hidden="true"><FiCalendar /></span>
                <div className="events-list-main">
                  <div className="events-list-name-row">
                    <h3 className="events-list-name">{ev.event_name}</h3>
                  </div>
                  <div className="events-list-meta">
                    {ev.event_type && <span className="g-chip">{ev.event_type}</span>}
                    {eventStatus(ev.event_date) && <span className={`g-chip g-chip--${eventStatus(ev.event_date).key}`}>{eventStatus(ev.event_date).label}</span>}
                    {ev.event_date && <span><FiCalendar size={13} /> {formatDate(ev.event_date)}</span>}
                    <DetailsToggle ev={ev} open={openIds.has(ev.id)} onToggle={toggleDetails} />
                  </div>
                  {openIds.has(ev.id) && <EventDetails ev={ev} id={`ev-more-${ev.id}`} />}
                </div>
                <div className="events-list-stats">
                  <span className="ev-stat" title="Invited"><FiUsers size={14} aria-hidden="true" /><strong>{ev.total_invitations ?? 0}</strong><span className="ep-sr">invited</span></span>
                  <span className="ev-stat" title="Checked in"><FiCheckCircle size={14} aria-hidden="true" /><strong>{ev.checked_in ?? 0}</strong><span className="ep-sr">checked in</span></span>
                  <span className="ev-stat" title="RSVP attending"><FiUserCheck size={14} aria-hidden="true" /><strong>{ev.rsvp_attending ?? 0}</strong><span className="ep-sr">RSVP attending</span></span>
                </div>
                <div className="events-list-actions">
                  <button className="event-delete-btn" onClick={e => { e.stopPropagation(); setDeleteId(ev.id); }} onKeyDown={(e) => e.stopPropagation()} title="Delete event" aria-label={`Delete ${ev.event_name}`}><FiTrash2 size={15} /></button>
                  <FiArrowRight size={16} className="events-list-arrow" aria-hidden="true" />
                </div>
              </div>
            ))}
          </div>
        )}

        <ConfirmModal
          open={!!deleteId}
          title="Delete Event?"
          message="All invitations for this event will be unlinked. This cannot be undone."
          confirmLabel="Delete"
          onConfirm={() => handleDelete(deleteId)}
          onCancel={() => setDeleteId(null)}
        />
      </div>
    </div>
  );
}
