import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FiArrowRight, FiCalendar, FiCheckCircle, FiInbox } from 'react-icons/fi';
import CardGenerator from '../components/CardGenerator';
import { listEvents } from '../utils/api';
import '../styles/create.css';
import '../styles/ui-green.css';
import '../styles/create-green.css';

export default function CreatePage() {
  const [searchParams] = useSearchParams();
  const preselectedId = searchParams.get('event') ? parseInt(searchParams.get('event'), 10) : null;

  const [events, setEvents]           = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading]         = useState(true);
  const [confirmed, setConfirmed]     = useState(false);

  useEffect(() => {
    listEvents()
      .then(({ data }) => {
        const list = data.events || [];
        setEvents(list);
        if (preselectedId) {
          const ev = list.find(e => e.id === preselectedId);
          if (ev) {
            setSelectedEvent(ev);
            setConfirmed(true);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [preselectedId]);

  if (loading) {
    return (
      <div className="create-page ui-green cg page-enter">
        <div className="g-loading"><span className="g-spinner" aria-hidden="true" />Loading events…</div>
      </div>
    );
  }

  if (!confirmed) {
    return (
      <div className="create-page ui-green cg page-enter">
        <header className="g-page-head">
          <div>
            <p className="g-eyebrow">Invitation Studio</p>
            <h1 className="g-title create-event-selector__title">Select Event</h1>
            <p className="g-subtitle create-event-selector__sub">Choose the event for this invitation card</p>
          </div>
        </header>

        <section className="g-panel create-event-selector" aria-label="Events">
          {events.length === 0 ? (
            <div className="g-empty">
              <FiInbox aria-hidden="true" />
              <p>No events found. Create an event first.</p>
            </div>
          ) : (
            <div className="create-event-list">
              {events.map(ev => (
                <button
                  key={ev.id}
                  className={`create-event-item${selectedEvent?.id === ev.id ? ' create-event-item--active' : ''}`}
                  onClick={() => setSelectedEvent(ev)}
                  type="button"
                  aria-pressed={selectedEvent?.id === ev.id}
                >
                  <span className="cg-event-icon" aria-hidden="true">
                    {selectedEvent?.id === ev.id ? <FiCheckCircle /> : <FiCalendar />}
                  </span>
                  <span className="create-event-item__name">{ev.event_name}</span>
                  {ev.event_date && (
                    <span className="create-event-item__date">
                      {new Date(ev.event_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  )}
                  <span className={`create-event-item__mode create-event-item__mode--${ev.event_mode || 'invitation'}`}>
                    {ev.event_mode === 'contribution' ? 'Contribution' : 'Invitation'}
                  </span>
                </button>
              ))}
            </div>
          )}

          {selectedEvent && (
            <button
              className="g-btn g-btn--primary create-event-confirm"
              onClick={() => setConfirmed(true)}
              type="button"
            >
              <span className="cg-confirm-text">Continue with "{selectedEvent.event_name}"</span>
              <FiArrowRight aria-hidden="true" />
            </button>
          )}
        </section>
      </div>
    );
  }

  return <CardGenerator event={selectedEvent} />;
}
