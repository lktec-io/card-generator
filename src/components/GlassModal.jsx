import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiX } from 'react-icons/fi';
import '../styles/ui-green.css';

/**
 * Centered glass dialog used by the Phase 1 pages (New Event form).
 *
 * Presentation only: it renders whatever it is given and calls onClose.
 * - Fades/scales in, and fades out before unmounting.
 * - Escape, the close button and a click on the backdrop all call onClose.
 * - Locks page scroll while open; focuses the first field; gives focus back
 *   to whatever opened it when it closes.
 * Rendered at document.body so no transformed ancestor can offset it.
 */
export default function GlassModal({ open, onClose, title, icon, subtitle, children }) {
  // `shown` outlives `open` by one exit animation.
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const closing = shown && !open;

  const panelRef  = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current?.(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // first field, else the dialog itself
    const t = setTimeout(() => {
      const panel = panelRef.current;
      const first = panel?.querySelector('input:not([type="hidden"]):not([disabled]), select, textarea');
      (first || panel)?.focus({ preventScroll: true });
    }, 30);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev || '';
      if (opener && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!shown) return null;

  return createPortal(
    <div
      className={`ui-green gm-backdrop${closing ? ' is-closing' : ''}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) setShown(false); }}
    >
      <div
        ref={panelRef}
        className="gm-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gm-title"
        tabIndex={-1}
      >
        <div className="gm-head">
          <div className="gm-head-text">
            {icon && <span className="gm-icon" aria-hidden="true">{icon}</span>}
            <div>
              <h2 id="gm-title" className="gm-title">{title}</h2>
              {subtitle && <p className="gm-subtitle">{subtitle}</p>}
            </div>
          </div>
          <button type="button" className="gm-close" onClick={onClose} aria-label="Close">
            <FiX aria-hidden="true" />
          </button>
        </div>
        <div className="gm-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
