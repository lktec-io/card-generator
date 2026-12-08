// Mirror of the server's phone rules (server/utils/phone.js) so the browser
// builds WhatsApp links to exactly the number the server would message.
// Tanzania (255) is the home country: 07xx… and 7xx… become 2557xx…

const TZ_CODE = '255';

const toDigits = (s) => String(s || '').replace(/\D+/g, '');

export function normalisePhone(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const explicitlyInternational = s.startsWith('+') || s.startsWith('00');
  let d = toDigits(s);
  if (!d) return '';
  if (s.startsWith('00')) d = d.replace(/^00/, '');
  if (explicitlyInternational) return d;
  if (d.startsWith('0')) return TZ_CODE + d.slice(1);
  if (d.startsWith(TZ_CODE)) return d;
  if (/^[67]\d{8}$/.test(d)) return TZ_CODE + d;
  return d;
}

/** @returns {{ ok: boolean, phone: string, reason?: string }} */
export function validatePhone(raw) {
  const original = String(raw == null ? '' : raw).trim();
  if (!original) return { ok: false, phone: '', reason: 'No phone number' };
  const phone = normalisePhone(original);
  if (!phone) return { ok: false, phone: '', reason: 'No digits in the number' };
  if (phone.startsWith(TZ_CODE)) {
    return /^255[67]\d{8}$/.test(phone)
      ? { ok: true, phone }
      : { ok: false, phone, reason: 'Not a valid Tanzanian mobile number' };
  }
  return phone.length >= 8 && phone.length <= 15
    ? { ok: true, phone }
    : { ok: false, phone, reason: 'Not a valid international number' };
}

export const displayPhone = (raw) => {
  const p = normalisePhone(raw);
  return p ? `+${p}` : '';
};
