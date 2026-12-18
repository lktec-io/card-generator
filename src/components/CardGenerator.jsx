import { useState, useEffect, useRef, useCallback } from 'react';
import Draggable from 'react-draggable';
import QRCode from 'qrcode';
import {
  FiAlertCircle, FiCalendar, FiCheckCircle, FiDownload, FiEye, FiImage,
  FiMove, FiRefreshCw, FiType, FiUploadCloud, FiUser,
} from 'react-icons/fi';
import { generateCard, renderCard } from '../utils/api';
import '../styles/create.css';
import '../styles/ui-green.css';
import '../styles/create-green.css';

// ════════════════════════════════════════════════════════════════════════════
//  ★ QR SIZE CONTROL ★  — change QR_SIZE and nothing else.
//    Bigger number = bigger QR in the preview AND on the generated card.
//    ⚠️ Must stay in sync with QR_SIZE in server/utils/imageProcessor.js
// ════════════════════════════════════════════════════════════════════════════
const QR_SIZE   = 260;                    // ← THE ONE VALUE TO CHANGE (was 170)
const QR_PAD    = 16;                     // white quiet-zone padding around it
const QR_BLOCK  = QR_SIZE + QR_PAD * 2;   // canvas units (positions only)

const ANCHOR_R  = 7;   // half of 14px anchor dot


export default function CardGenerator({ event }) {
  const isContribution = event?.event_mode === 'contribution';

  // ── Upload ─────────────────────────────────────────────────────────────────
  const [imageFile,    setImageFile]    = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [dragOver,     setDragOver]     = useState(false);
  const fileInputRef = useRef(null);

  // ── Form ───────────────────────────────────────────────────────────────────
  const [guestName,       setGuestName]       = useState('');
  const [phone,           setPhone]           = useState('');
  const [nameColor,       setNameColor]       = useState('#111111');
  const [cnColor,         setCnColor]         = useState('#222222');
  // String state for free input — empty means "use server default (150/100)"
  const [nameFontSizeStr, setNameFontSizeStr] = useState('');
  const [cnFontSizeStr,   setCnFontSizeStr]   = useState('');
  const [showQR,          setShowQR]          = useState(true);
  const [showCN,          setShowCN]          = useState(true);
  const [cardType,        setCardType]        = useState('single');   // Single / Double
  const [showType,        setShowType]        = useState(true);
  const [typeColor,       setTypeColor]       = useState('#444444');
  const [typeFontSizeStr, setTypeFontSizeStr] = useState('');

  // ── Status ─────────────────────────────────────────────────────────────────
  const [loading,     setLoading]     = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [result,      setResult]      = useState(null);
  const [error,       setError]       = useState(null);
  const [qrDataUrl,   setQrDataUrl]   = useState('');

  // Render a real QR preview — same library & quality as the RSVP page
  useEffect(() => {
    if (!result?.code) { setQrDataUrl(''); return; }
    QRCode.toDataURL(result.code, {
      errorCorrectionLevel: 'M',
      margin:               1,
      width:                400,
    }).then(setQrDataUrl).catch(() => setQrDataUrl(''));
  }, [result?.code]);

  // ── Canvas geometry ────────────────────────────────────────────────────────
  const [canvasH,     setCanvasH]     = useState(1350);
  const [outputCardW, setOutputCardW] = useState(1200);
  const [overlayW,    setOverlayW]    = useState(400);
  const [pos,         setPos]         = useState(null);
  // Natural image pixel dimensions → sent to server so it skips metadata() read
  const [naturalImgW, setNaturalImgW] = useState(0);
  const [naturalImgH, setNaturalImgH] = useState(0);

  const overlayRef    = useRef(null);
  const nameAnchorRef = useRef(null);
  const cnAnchorRef   = useRef(null);
  const typeAnchorRef = useRef(null);
  const qrBoxRef      = useRef(null);

  // posScale: converts 1080-canvas coords → screen pixels (for drag positions)
  const posScale  = overlayW / 1080;
  const fontScale = overlayW / outputCardW;
  const overlayH  = Math.round(canvasH * posScale);
  const qrBoxPx   = Math.round(QR_BLOCK * posScale);

  // Derived font sizes — null when empty (server uses its built-in default)
  const nameFontSize = nameFontSizeStr !== '' ? Math.max(1, parseInt(nameFontSizeStr, 10) || 1) : null;
  const cnFontSize   = cnFontSizeStr   !== '' ? Math.max(1, parseInt(cnFontSizeStr,   10) || 1) : null;
  const typeFontSize = typeFontSizeStr !== '' ? Math.max(1, parseInt(typeFontSizeStr, 10) || 1) : null;

  // ── Track overlay width ────────────────────────────────────────────────────
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setOverlayW(entry.contentRect.width));
    ro.observe(el);
    setOverlayW(el.offsetWidth || 400);
    return () => ro.disconnect();
  }, [imagePreview]);

  // ── Image file handler ─────────────────────────────────────────────────────
  const handleImageFile = useCallback((file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageFile(file);
    setImagePreview(prev => { if (prev) URL.revokeObjectURL(prev); return url; });
    setResult(null);
    setError(null);
    setPos(null);
  }, []);

  const onFileChange = (e) => { if (e.target.files?.[0]) handleImageFile(e.target.files[0]); };

  // ── Image natural dimensions → geometry ───────────────────────────────────
  const onImgLoad = useCallback((e) => {
    const { naturalWidth: nw, naturalHeight: nh } = e.currentTarget;
    setNaturalImgW(nw);
    setNaturalImgH(nh);
    const ch  = Math.round(1080 * nh / nw);
    const ocw = Math.max(nw, 1200);
    setCanvasH(ch);
    setOutputCardW(ocw);
    const ow = overlayRef.current?.offsetWidth || 400;
    setOverlayW(ow);
    setPos(prev => {
      if (prev) return prev;
      const qrTop  = Math.round(ch * 0.52);
      const qrLeft = Math.round((1080 - QR_BLOCK) / 2);
      const nameY  = Math.round(qrTop + QR_BLOCK + ch * 0.06);
      const codeY  = Math.round(nameY + ch * 0.07);
      const typeY  = Math.round(codeY + ch * 0.05);
      return { nameX: 540, nameY, codeX: 540, codeY, qrLeft, qrTop, typeX: 540, typeY };
    });
  }, []);

  const updatePos = useCallback((patch) => setPos(p => ({ ...p, ...patch })), []);

  // ── Generate ───────────────────────────────────────────────────────────────
  const handleGenerate = async () => {
    if (!imageFile)        { setError('Please upload an invitation image.'); return; }
    if (!guestName.trim()) { setError('Please enter the guest name.');       return; }
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('image',          imageFile);
      fd.append('guest_name',     guestName.trim());
      if (phone.trim())           fd.append('phone_number',   phone.trim());
      if (event?.id)              fd.append('event_id',       event.id);
      fd.append('card_type',     cardType);
      fd.append('name_color',    nameColor);
      fd.append('cn_color',      cnColor);
      fd.append('type_color',    typeColor);
      if (nameFontSize !== null) fd.append('name_font_size', nameFontSize);
      if (cnFontSize   !== null) fd.append('cn_font_size',   cnFontSize);
      if (typeFontSize !== null) fd.append('type_font_size', typeFontSize);
      fd.append('show_qr',       showQR ? '1' : '0');
      fd.append('show_cn',       showCN ? '1' : '0');
      fd.append('show_type',     showType ? '1' : '0');
      if (naturalImgW > 0) { fd.append('natural_w', naturalImgW); fd.append('natural_h', naturalImgH); }
      if (pos) {
        fd.append('pos_name_x',  pos.nameX);
        fd.append('pos_name_y',  pos.nameY);
        fd.append('pos_code_x',  pos.codeX);
        fd.append('pos_code_y',  pos.codeY);
        fd.append('pos_qr_left', pos.qrLeft);
        fd.append('pos_qr_top',  pos.qrTop);
        fd.append('pos_type_x',  pos.typeX);
        fd.append('pos_type_y',  pos.typeY);
      }
      const { data } = await generateCard(fd);
      if (!data.success) throw new Error(data.message || 'Generation failed');
      setResult(data);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Generation failed. Please try again.';
      setError(msg);
      console.error('[CardGenerator] generate failed:', msg);
    } finally {
      setLoading(false);
    }
  };

  // ── Download — re-render at adjusted positions ─────────────────────────────
  const handleDownload = async () => {
    if (!imageFile || !result) return;
    setDownloading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('image',          imageFile);
      fd.append('code',           result.code);
      fd.append('guest_name',     guestName.trim());
      fd.append('card_type',     cardType);
      fd.append('name_color',    nameColor);
      fd.append('cn_color',      cnColor);
      fd.append('type_color',    typeColor);
      if (nameFontSize !== null) fd.append('name_font_size', nameFontSize);
      if (cnFontSize   !== null) fd.append('cn_font_size',   cnFontSize);
      if (typeFontSize !== null) fd.append('type_font_size', typeFontSize);
      fd.append('show_qr',       showQR ? '1' : '0');
      fd.append('show_cn',       showCN ? '1' : '0');
      fd.append('show_type',     showType ? '1' : '0');
      if (naturalImgW > 0) { fd.append('natural_w', naturalImgW); fd.append('natural_h', naturalImgH); }
      if (pos) {
        fd.append('pos_name_x',  pos.nameX);
        fd.append('pos_name_y',  pos.nameY);
        fd.append('pos_code_x',  pos.codeX);
        fd.append('pos_code_y',  pos.codeY);
        fd.append('pos_qr_left', pos.qrLeft);
        fd.append('pos_qr_top',  pos.qrTop);
        fd.append('pos_type_x',  pos.typeX);
        fd.append('pos_type_y',  pos.typeY);
      }
      const resp = await renderCard(fd);
      const blob = resp.data instanceof Blob ? resp.data : new Blob([resp.data], { type: 'image/png' });
      const url  = URL.createObjectURL(blob);
      const a    = Object.assign(document.createElement('a'), { href: url, download: `${result.code}.png` });
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Download failed. Please try again.';
      setError(msg);
    } finally {
      setDownloading(false);
    }
  };

  // ── Drag stop handlers ─────────────────────────────────────────────────────
  const onNameStop = useCallback((_, d) => updatePos({
    nameX: Math.round((d.x + ANCHOR_R) / posScale),
    nameY: Math.round((d.y + ANCHOR_R) / posScale),
  }), [posScale, updatePos]);
  const onCnStop = useCallback((_, d) => updatePos({
    codeX: Math.round((d.x + ANCHOR_R) / posScale),
    codeY: Math.round((d.y + ANCHOR_R) / posScale),
  }), [posScale, updatePos]);
  const onTypeStop = useCallback((_, d) => updatePos({
    typeX: Math.round((d.x + ANCHOR_R) / posScale),
    typeY: Math.round((d.y + ANCHOR_R) / posScale),
  }), [posScale, updatePos]);
  const onQrStop = useCallback((_, d) => updatePos({
    qrLeft: Math.max(0, Math.round(d.x / posScale)),
    qrTop:  Math.max(0, Math.round(d.y / posScale)),
  }), [posScale, updatePos]);

  const dragReady = !!(imagePreview && pos && overlayW > 50);

  // Preview font sizes — null means empty input → fall back to defaults for accurate preview
  const previewNamePx = Math.max(4, Math.round((nameFontSize ?? 150) * fontScale));
  const previewCnPx   = Math.max(3, Math.round((cnFontSize   ?? 100) * fontScale));
  const previewTypePx = Math.max(3, Math.round((typeFontSize ?? 70)  * fontScale));
  const typeLabel     = cardType === 'double' ? 'Double' : 'Single';

  return (
    <div className="create-page ui-green cg page-enter">

      {/* Header */}
      <header className="g-page-head create-header">
        <div>
          <p className="g-eyebrow">Invitation Studio</p>
          <h1 className="g-title">Create Invitation Card</h1>
          {event && (
            <p className="g-subtitle cg-event-line">
              <FiCalendar aria-hidden="true" />
              <strong>{event.event_name}</strong>
              {event.event_date && ` — ${new Date(event.event_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}
            </p>
          )}
        </div>
      </header>

      <div className="create-layout">

        {/* ══ LEFT: Form ═══════════════════════════════════════════════════ */}
        <div className="form-panel">

          {/* Step 1 — card image */}
          <section className="g-panel cg-step" aria-labelledby="cg-step-image">
            <div className="cg-step-head">
              <span className="cg-step-num" aria-hidden="true">1</span>
              <div>
                <h2 id="cg-step-image" className="cg-step-title"><FiImage aria-hidden="true" /> Card image</h2>
                <p className="cg-step-hint">The invitation design the guest details are printed on.</p>
              </div>
            </div>

            <div
              className={`upload-box${dragOver ? ' drag-over' : ''}${imagePreview ? ' has-image' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => { e.preventDefault(); setDragOver(false); handleImageFile(e.dataTransfer.files[0]); }}
            >
              {imagePreview
                ? (
                  <>
                    <img src={imagePreview} alt="Card preview" />
                    <span className="cg-upload-replace"><FiRefreshCw aria-hidden="true" /> Click or drop to replace</span>
                  </>
                )
                : (
                  <>
                    <div className="upload-icon"><FiUploadCloud aria-hidden="true" /></div>
                    <div className="upload-title">Upload Card Image</div>
                    <div className="upload-sub">PNG / JPG · Click or drag &amp; drop</div>
                  </>
                )}
            </div>
            <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onFileChange} />
          </section>

          {/* Step 2 — guest */}
          <section className="g-panel cg-step" aria-labelledby="cg-step-guest">
            <div className="cg-step-head">
              <span className="cg-step-num" aria-hidden="true">2</span>
              <div>
                <h2 id="cg-step-guest" className="cg-step-title"><FiUser aria-hidden="true" /> Guest details</h2>
                <p className="cg-step-hint">Printed on the card exactly as typed.</p>
              </div>
            </div>

            {/* Guest name */}
            <div className="form-group">
              <label>Guest Name</label>
              <input
                type="text"
                placeholder="e.g. John &amp; Jane Smith"
                value={guestName}
                onChange={e => setGuestName(e.target.value)}
                maxLength={100}
              />
            </div>

            {/* Phone */}
            <div className="form-group">
              <label>Phone <span className="form-optional">(optional)</span></label>
              <input
                type="tel"
                placeholder="+255 7XX XXX XXX"
                value={phone}
                onChange={e => setPhone(e.target.value)}
              />
            </div>

            {/* Type — Single / Double */}
            <div className="form-group">
              <label>Type</label>
              <div className="type-selector" role="radiogroup" aria-label="Card type">
                {['single', 'double'].map(t => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={cardType === t}
                    className={`type-option${cardType === t ? ' type-option--active' : ''}`}
                    onClick={() => setCardType(t)}
                  >
                    {t === 'single' ? 'Single' : 'Double'}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Step 3 — text style */}
          <section className="g-panel cg-step" aria-labelledby="cg-step-style">
            <div className="cg-step-head">
              <span className="cg-step-num" aria-hidden="true">3</span>
              <div>
                <h2 id="cg-step-style" className="cg-step-title"><FiType aria-hidden="true" /> Text style</h2>
                <p className="cg-step-hint">Leave a size empty to use the default.</p>
              </div>
            </div>

            {/* Font sizes — free input, empty = use server defaults (150 / 100) */}
            <div className="font-size-row">
              <div className="font-size-field">
                <label>Name Size (px)</label>
                <input
                  type="number"
                  value={nameFontSizeStr}
                  placeholder="Enter Name Size"
                  onChange={e => setNameFontSizeStr(e.target.value)}
                />
              </div>
              {!isContribution && (
                <div className="font-size-field">
                  <label>CN Size (px)</label>
                  <input
                    type="number"
                    value={cnFontSizeStr}
                    placeholder="Enter CN Size"
                    onChange={e => setCnFontSizeStr(e.target.value)}
                  />
                </div>
              )}
              {!isContribution && (
                <div className="font-size-field">
                  <label>Type Size (px)</label>
                  <input
                    type="number"
                    value={typeFontSizeStr}
                    placeholder="Enter Type Size"
                    onChange={e => setTypeFontSizeStr(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Colors */}
            <div className="color-pickers-grid">
              <label className="color-picker-row">
                <span className="color-picker-label">Name color</span>
                <input
                  type="color" value={nameColor}
                  className="cg-swatch"
                  onChange={e => setNameColor(e.target.value)}
                />
                <span className="color-hex-sm">{nameColor}</span>
              </label>
              {!isContribution && (
                <label className="color-picker-row">
                  <span className="color-picker-label">CN color</span>
                  <input
                    type="color" value={cnColor}
                    className="cg-swatch"
                    onChange={e => setCnColor(e.target.value)}
                  />
                  <span className="color-hex-sm">{cnColor}</span>
                </label>
              )}
              {!isContribution && (
                <label className="color-picker-row">
                  <span className="color-picker-label">Type color</span>
                  <input
                    type="color" value={typeColor}
                    className="cg-swatch"
                    onChange={e => setTypeColor(e.target.value)}
                  />
                  <span className="color-hex-sm">{typeColor}</span>
                </label>
              )}
            </div>

            {/* Show/hide toggles */}
            {!isContribution && (
              <div className="toggle-row">
                <label className="toggle-label">
                  <input type="checkbox" checked={showQR} onChange={e => setShowQR(e.target.checked)} />
                  Show QR
                </label>
                <label className="toggle-label">
                  <input type="checkbox" checked={showCN} onChange={e => setShowCN(e.target.checked)} />
                  Show CN
                </label>
                <label className="toggle-label">
                  <input type="checkbox" checked={showType} onChange={e => setShowType(e.target.checked)} />
                  Show Type
                </label>
              </div>
            )}
          </section>

          {/* Error */}
          {error && (
            <div className="cg-error" role="alert">
              <FiAlertCircle aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Generate */}
          <button
            className="g-btn g-btn--primary cg-generate"
            onClick={handleGenerate}
            disabled={loading || !imageFile || !guestName.trim()}
          >
            {loading
              ? <><span className="btn-spinner" />Generating…</>
              : <><FiCheckCircle aria-hidden="true" />Generate Card</>}
          </button>

          {/* Post-gen summary */}
          {result && (
            <div className="g-panel inv-summary">
              <div className="inv-code">{result.code}</div>
              <div className="inv-name">{result.guest_name}</div>
              {result.card_type && (
                <div className={`inv-type inv-type--${result.card_type}`}>
                  {result.card_type === 'double' ? 'Double' : 'Single'}
                </div>
              )}
              <div className="inv-drag-hint"><FiMove aria-hidden="true" /> Drag elements on the preview, then download</div>
            </div>
          )}
        </div>

        {/* ══ RIGHT: Drag canvas ═══════════════════════════════════════════ */}
        <section className="g-panel drag-preview-wrap" aria-labelledby="cg-preview-title">
          <div className="cg-preview-head">
            <h2 id="cg-preview-title" className="cg-step-title"><FiEye aria-hidden="true" /> Live preview</h2>
            {imagePreview && <span className="g-panel-hint"><FiMove aria-hidden="true" /> Drag to reposition</span>}
          </div>
          {imagePreview ? (
            <>
              {/* Legend */}
              <div className="drag-hint-label">
                <span><span className="legend-dot" style={{ background: '#3b82f6' }} />Name</span>
                {!isContribution && showCN && (
                  <span><span className="legend-dot" style={{ background: '#10b981' }} />CN</span>
                )}
                {!isContribution && showType && (
                  <span><span className="legend-dot" style={{ background: '#d4af37' }} />Type</span>
                )}
                {!isContribution && showQR && <span><span className="legend-dot legend-dot--qr" />QR (drag box)</span>}
              </div>

              {/* Canvas */}
              <div
                ref={overlayRef}
                className="drag-canvas-container"
                style={{ touchAction: 'none' }}
              >
                <img src={imagePreview} alt="Card" onLoad={onImgLoad} draggable={false} />

                {dragReady && (
                  <>
                    {/* QR placeholder box (positions use posScale) */}
                    {!isContribution && showQR && (
                      <Draggable
                        nodeRef={qrBoxRef}
                        position={{ x: pos.qrLeft * posScale, y: pos.qrTop * posScale }}
                        bounds={{ top: 0, left: 0, right: overlayW - qrBoxPx, bottom: overlayH - qrBoxPx }}
                        onStop={onQrStop}
                      >
                        <div ref={qrBoxRef} className="drag-qr-box" style={{ width: qrBoxPx, height: qrBoxPx }}>
                          {qrDataUrl
                            ? <img src={qrDataUrl} alt="QR" style={{ width: '100%', height: '100%', display: 'block', imageRendering: 'pixelated' }} />
                            : 'QR'}
                        </div>
                      </Draggable>
                    )}

                    {/* SVG text preview — same font-family as server (Georgia, serif) */}
                    <svg className="drag-canvas-svg" style={{ zIndex: 6 }} aria-hidden="true">
                      <text
                        x={pos.nameX * posScale}
                        y={pos.nameY * posScale}
                        textAnchor="middle"
                        fontFamily="Georgia, serif"
                        fontSize={previewNamePx}
                        fontWeight="700"
                        fill={nameColor}
                        letterSpacing="2"
                        style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.6))' }}
                      >
                        {guestName || 'Guest Name'}
                      </text>

                      {!isContribution && showCN && (
                        <text
                          x={pos.codeX * posScale}
                          y={pos.codeY * posScale}
                          textAnchor="middle"
                          fontFamily="Georgia, serif"
                          fontSize={previewCnPx}
                          fontWeight="600"
                          fill={cnColor}
                          letterSpacing="4"
                          style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.6))' }}
                        >
                          {result?.code || 'CN-0000'}
                        </text>
                      )}

                      {!isContribution && showType && (
                        <text
                          x={pos.typeX * posScale}
                          y={pos.typeY * posScale}
                          textAnchor="middle"
                          fontFamily="Georgia, serif"
                          fontSize={previewTypePx}
                          fontWeight="600"
                          fill={typeColor}
                          letterSpacing="3"
                          style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.6))' }}
                        >
                          {typeLabel}
                        </text>
                      )}
                    </svg>

                    {/* Name anchor dot — center = text baseline center */}
                    <Draggable
                      nodeRef={nameAnchorRef}
                      position={{ x: pos.nameX * posScale - ANCHOR_R, y: pos.nameY * posScale - ANCHOR_R }}
                      bounds={{ top: -ANCHOR_R, left: -ANCHOR_R, right: overlayW - ANCHOR_R, bottom: overlayH - ANCHOR_R }}
                      onStop={onNameStop}
                    >
                      <div ref={nameAnchorRef} className="drag-anchor" style={{ zIndex: 10 }}>
                        <div className="drag-anchor__dot" style={{ background: '#3b82f6' }} />
                      </div>
                    </Draggable>

                    {/* CN anchor dot */}
                    {!isContribution && showCN && (
                      <Draggable
                        nodeRef={cnAnchorRef}
                        position={{ x: pos.codeX * posScale - ANCHOR_R, y: pos.codeY * posScale - ANCHOR_R }}
                        bounds={{ top: -ANCHOR_R, left: -ANCHOR_R, right: overlayW - ANCHOR_R, bottom: overlayH - ANCHOR_R }}
                        onStop={onCnStop}
                      >
                        <div ref={cnAnchorRef} className="drag-anchor" style={{ zIndex: 10 }}>
                          <div className="drag-anchor__dot" style={{ background: '#10b981' }} />
                        </div>
                      </Draggable>
                    )}

                    {/* Type anchor dot */}
                    {!isContribution && showType && (
                      <Draggable
                        nodeRef={typeAnchorRef}
                        position={{ x: pos.typeX * posScale - ANCHOR_R, y: pos.typeY * posScale - ANCHOR_R }}
                        bounds={{ top: -ANCHOR_R, left: -ANCHOR_R, right: overlayW - ANCHOR_R, bottom: overlayH - ANCHOR_R }}
                        onStop={onTypeStop}
                      >
                        <div ref={typeAnchorRef} className="drag-anchor" style={{ zIndex: 10 }}>
                          <div className="drag-anchor__dot" style={{ background: '#d4af37' }} />
                        </div>
                      </Draggable>
                    )}
                  </>
                )}
              </div>

              {/* Download — below canvas */}
              {result && (
                <div className="download-bar">
                  <button
                    className="g-btn g-btn--primary cg-download"
                    onClick={handleDownload}
                    disabled={downloading}
                  >
                    {downloading
                      ? <><span className="btn-spinner" />Preparing…</>
                      : <><FiDownload aria-hidden="true" />Download Card</>}
                  </button>
                  <div className="cg-download-hint">
                    Adjust positions above, then download
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="result-placeholder">
              <div className="result-placeholder-icon"><FiImage aria-hidden="true" /></div>
              <div>Upload a card image to begin</div>
            </div>
          )}
        </section>

      </div>
    </div>
  );
}
