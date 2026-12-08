import { useMemo, useState } from 'react';
import {
  FiAlertTriangle, FiCheck, FiCheckCircle, FiExternalLink, FiInfo, FiLock,
  FiMessageCircle, FiMessageSquare, FiSkipForward, FiX,
} from 'react-icons/fi';
import ConfirmModal from '../ConfirmModal';
import { displayPhone } from '../../utils/phone';

const MAX_CHARS  = 3000;   // WhatsApp links carry the text in the URL — keep well inside safe limits
const LONG_CHARS = 1000;

/** The text one guest receives: the message, then the optional contact line. */
function buildMessage(body, label, number, guestName) {
  let text = String(body || '').replace(/\{guest_name\}/g, guestName || '').trimEnd();
  const num = String(number || '').trim();
  if (num) {
    const lbl = String(label || '').trim();
    text += `\n\n${lbl ? `${lbl} ` : ''}${num}`;
  }
  return text;
}

function contactNumberError(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (!/^[+\d\s()-]+$/.test(v)) return 'Use digits only (a leading + and spaces are fine).';
  const digits = v.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return 'This does not look like a complete phone number.';
  return '';
}

const MODES = [
  {
    key: 'whatsapp',
    icon: FiMessageCircle,
    title: 'Normal WhatsApp message',
    sub: 'Opens each chat with your message ready. You press Send.',
    available: true,
  },
  {
    key: 'template',
    icon: FiCheckCircle,
    title: 'Approved WhatsApp template',
    sub: 'Not available for announcements yet',
    available: false,
    reason:
      'The Beem integration sends one approved invitation template, configured on the server, for a guest’s own event. ' +
      'It cannot list other templates or carry custom text. Sending an announcement as an approved template needs a backend ' +
      'endpoint that lists approved templates and sends a chosen one, with its variables, to selected invitations. ' +
      'To re-send guests their own invitation through Beem, use the Messaging tab inside the event.',
  },
  {
    key: 'sms',
    icon: FiMessageSquare,
    title: 'SMS',
    sub: 'Not available for announcements yet',
    available: false,
    reason:
      'The existing SMS endpoints send an event’s invitation SMS or its post-event thank-you. Neither is an announcement ' +
      'channel, so custom SMS from Guest Contacts needs a backend change. Invitation and thank-you SMS stay available inside each event.',
  },
];

export default function ContactComposer({ contacts, onClose }) {
  const [mode, setMode]       = useState('whatsapp');
  const [body, setBody]       = useState('');
  const [label, setLabel]     = useState('Kwa mawasiliano:');
  const [number, setNumber]   = useState('');
  const [touched, setTouched] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Sending session: a frozen snapshot, so changing the selection mid-way changes nothing
  const [session, setSession] = useState(null);   // { recipients, status: {phone: 'opened'|'skipped'}, cursor, text }
  const [blocked, setBlocked] = useState(false);

  // One message per phone number, even when a guest is in several selected events
  const recipients = useMemo(() => {
    const seen = new Map();
    contacts.forEach((c) => { if (c.phoneOk && !seen.has(c.phone)) seen.set(c.phone, c); });
    return [...seen.values()];
  }, [contacts]);
  const merged = contacts.filter((c) => c.phoneOk).length - recipients.length;

  const numberErr  = contactNumberError(number);
  const sample     = recipients[0]?.guest_name || 'Guest';
  const preview    = buildMessage(body, label, number, sample);
  const chars      = preview.length;
  const bodyEmpty  = !body.trim();
  const tooLong    = chars > MAX_CHARS;
  const canReview  = mode === 'whatsapp' && !bodyEmpty && !numberErr && !tooLong && recipients.length > 0;
  const usesName   = /\{guest_name\}/.test(body);

  const startSession = () => {
    setConfirming(false);
    setBlocked(false);
    setSession({
      recipients,
      status: {},
      cursor: 0,
      body, label, number,
    });
  };

  const linkFor = (r, s) =>
    `https://wa.me/${r.phone}?text=${encodeURIComponent(buildMessage(s.body, s.label, s.number, r.guest_name))}`;

  const nextPending = (s, status, from) => {
    for (let i = from; i < s.recipients.length; i += 1) if (!status[s.recipients[i].phone]) return i;
    for (let i = 0; i < from; i += 1) if (!status[s.recipients[i].phone]) return i;
    return -1;
  };

  // Opening must happen in the click itself, or the browser treats it as a pop-up
  // The status recorded is "opened", never "sent" or "delivered": WhatsApp
  // does not report back to this page.
  const tryOpen = (index) => {
    const r = session.recipients[index];
    let win;
    try { win = window.open(linkFor(r, session), '_blank'); } catch { win = null; }
    if (!win) { setBlocked(true); return; }          // pop-up blocked: nothing is marked
    try { win.opener = null; } catch { /* cross-origin already */ }
    setBlocked(false);
    setSession((s) => {
      const status = { ...s.status, [r.phone]: 'opened' };
      const n = nextPending(s, status, index + 1);
      return { ...s, status, cursor: n === -1 ? s.cursor : n };
    });
  };

  const skip = (index) => setSession((s) => {
    const r = s.recipients[index];
    const status = { ...s.status, [r.phone]: 'skipped' };
    const n = nextPending(s, status, index + 1);
    return { ...s, status, cursor: n === -1 ? s.cursor : n };
  });

  /* ── Sending view ───────────────────────────────────────────────── */
  if (session) {
    const opened  = Object.values(session.status).filter((v) => v === 'opened').length;
    const skipped = Object.values(session.status).filter((v) => v === 'skipped').length;
    const totalR  = session.recipients.length;
    const allDone = opened + skipped >= totalR;
    const cur     = session.recipients[session.cursor];
    const curDone = cur && session.status[cur.phone];

    return (
      <aside id="gc-composer" className="ui-card gc-composer" aria-label="Sending WhatsApp messages">
        <div className="gc-composer-head">
          <div>
            <span className="ui-eyebrow">Normal WhatsApp</span>
            <h2 className="ui-card-title">Send one chat at a time</h2>
          </div>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setSession(null)}>
            Finish
          </button>
        </div>

        <div className="gc-send-progress" role="status" aria-live="polite">
          <div className="gc-progress-track"><div className="gc-progress-fill" style={{ width: `${Math.round(((opened + skipped) / totalR) * 100)}%` }} /></div>
          <p><strong>{opened}</strong> opened · <strong>{skipped}</strong> skipped · <strong>{totalR - opened - skipped}</strong> to go</p>
        </div>

        {allDone ? (
          <div className="ui-alert ui-alert--info">
            <FiCheck size={16} />
            <span>
              Every chat has been opened or skipped. WhatsApp does not report back to this page,
              so check each chat to confirm the message was actually sent.
            </span>
          </div>
        ) : cur && !curDone && (
          <div className="gc-current">
            <p className="gc-current-label">Next</p>
            <p className="gc-current-name">{cur.guest_name}</p>
            <p className="gc-current-meta">{displayPhone(cur.phone)} · {cur.event_name}</p>
            <div className="gc-current-actions">
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => tryOpen(session.cursor)}>
                <FiExternalLink size={16} /> Open WhatsApp chat
              </button>
              <button type="button" className="ui-btn ui-btn--secondary" onClick={() => skip(session.cursor)}>
                <FiSkipForward size={16} /> Skip
              </button>
            </div>
          </div>
        )}

        {blocked && (
          <div className="ui-alert ui-alert--warn">
            <FiAlertTriangle size={16} />
            <span>The browser blocked the WhatsApp window. Allow pop-ups for this site, then try again.</span>
          </div>
        )}

        <ul className="gc-queue" aria-label="Recipients">
          {session.recipients.map((r, i) => {
            const st = session.status[r.phone];
            return (
              <li key={r.phone} className={`gc-queue-row${i === session.cursor && !st ? ' is-current' : ''}`}>
                <span className="gc-queue-main">
                  <strong>{r.guest_name}</strong>
                  <small>{displayPhone(r.phone)}</small>
                </span>
                {st === 'opened'  && <span className="ui-badge ui-badge--green">Opened</span>}
                {st === 'skipped' && <span className="ui-badge ui-badge--muted">Skipped</span>}
                {!st && <span className="ui-badge ui-badge--muted">Waiting</span>}
                <button
                  type="button"
                  className="ui-btn ui-btn--ghost ui-btn--sm"
                  onClick={() => tryOpen(i)}
                  aria-label={st === 'opened' ? `Open the chat with ${r.guest_name} again` : `Open the chat with ${r.guest_name}`}
                  title={st === 'opened' ? 'Open again' : 'Open chat'}
                >
                  <FiExternalLink size={14} />
                </button>
              </li>
            );
          })}
        </ul>

        <p className="gc-footnote">
          <FiInfo size={13} aria-hidden="true" />
          “Opened” means the chat opened with your message filled in. It is not a delivery confirmation.
        </p>
      </aside>
    );
  }

  /* ── Compose view ───────────────────────────────────────────────── */
  const current = MODES.find((m) => m.key === mode);

  return (
    <aside id="gc-composer" className="ui-card gc-composer" aria-label="Compose a message">
      <div className="gc-composer-head">
        <div>
          <span className="ui-eyebrow">Message composer</span>
          <h2 className="ui-card-title">
            {recipients.length.toLocaleString()} {recipients.length === 1 ? 'recipient' : 'recipients'}
          </h2>
          {merged > 0 && (
            <p className="ui-hint">{merged} duplicate {merged === 1 ? 'number was' : 'numbers were'} combined, so nobody gets the message twice.</p>
          )}
        </div>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onClose} aria-label="Close composer">
          <FiX size={16} />
        </button>
      </div>

      <fieldset className="gc-modes">
        <legend className="ui-label">Send as</legend>
        {MODES.map((m) => (
          <label key={m.key} className={`gc-mode${mode === m.key ? ' is-on' : ''}${m.available ? '' : ' is-off'}`}>
            <input
              type="radio"
              name="gc-mode"
              value={m.key}
              checked={mode === m.key}
              onChange={() => setMode(m.key)}
            />
            <m.icon size={18} aria-hidden="true" />
            <span>
              <strong>{m.title}</strong>
              <small>{m.sub}</small>
            </span>
            {!m.available && <FiLock size={14} className="gc-mode-lock" aria-label="Unavailable" />}
          </label>
        ))}
      </fieldset>

      {!current.available ? (
        <div className="ui-alert ui-alert--info">
          <FiInfo size={16} />
          <span>{current.reason}</span>
        </div>
      ) : (
        <>
          <div className="gc-field">
            <label className="ui-label" htmlFor="gc-body">Message</label>
            <textarea
              id="gc-body"
              className="ui-textarea"
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder="Write your message…"
              aria-invalid={touched && bodyEmpty}
              aria-describedby="gc-body-hint"
            />
            <p className="ui-hint" id="gc-body-hint">
              {touched && bodyEmpty
                ? <span className="gc-err">Write a message before sending.</span>
                : <>Tip: <code>{'{guest_name}'}</code> is replaced with each guest’s name.</>}
            </p>
          </div>

          <div className="gc-field-row">
            <div className="gc-field">
              <label className="ui-label" htmlFor="gc-label">Contact line label</label>
              <input id="gc-label" className="ui-input" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />
            </div>
            <div className="gc-field">
              <label className="ui-label" htmlFor="gc-number">Contact number <span className="gc-optional">(optional)</span></label>
              <input
                id="gc-number"
                className="ui-input"
                type="tel"
                inputMode="tel"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="e.g. 0712 345 678"
                aria-invalid={!!numberErr}
                aria-describedby="gc-number-hint"
              />
              <p className="ui-hint" id="gc-number-hint">
                {numberErr ? <span className="gc-err">{numberErr}</span> : 'Added at the bottom of the message.'}
              </p>
            </div>
          </div>

          <div className="gc-preview">
            <p className="ui-label">Preview{usesName ? ` for ${sample}` : ''}</p>
            <div className="gc-bubble">
              {bodyEmpty
                ? <span className="gc-bubble-empty">Your message will appear here.</span>
                : preview}
            </div>
            <p className={`ui-hint${chars > LONG_CHARS ? ' gc-warn' : ''}`}>
              {chars.toLocaleString()} characters
              {tooLong ? ` (too long; the limit is ${MAX_CHARS.toLocaleString()})` : chars > LONG_CHARS ? ' (long messages are harder to read on a phone)' : ''}
            </p>
          </div>

          <div className="ui-alert ui-alert--info gc-how">
            <FiInfo size={16} />
            <span>
              WhatsApp opens one chat at a time with your message ready. Nothing is sent automatically:
              you press Send in WhatsApp for each guest.
            </span>
          </div>

          <button
            type="button"
            className="ui-btn ui-btn--primary gc-review"
            disabled={!canReview}
            onClick={() => { setTouched(true); if (canReview) setConfirming(true); }}
          >
            <FiMessageCircle size={16} /> Review &amp; start ({recipients.length.toLocaleString()})
          </button>
        </>
      )}

      <ConfirmModal
        open={confirming}
        danger={false}
        icon={<FiMessageCircle size={26} />}
        title="Start sending?"
        confirmLabel="Start"
        cancelLabel="Back"
        onCancel={() => setConfirming(false)}
        onConfirm={startSession}
        message={(
          <div className="gc-confirm">
            <dl>
              <div><dt>Recipients</dt><dd>{recipients.length.toLocaleString()}</dd></div>
              <div><dt>Method</dt><dd>Normal WhatsApp message, one chat at a time</dd></div>
            </dl>
            <p className="gc-confirm-label">Message{usesName ? ` (for ${sample})` : ''}</p>
            <div className="gc-bubble gc-bubble--sm">{preview}</div>
          </div>
        )}
      />
    </aside>
  );
}
