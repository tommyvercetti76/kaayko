/** shared.js — saving a product, told truthfully. Used by the list and the editor. */
import { call, esc, ApiError } from '../../js/store-kit.js';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const pathOf = (id, rest = '') => `/admin/products/${encodeURIComponent(id)}${rest}`;

/**
 * Save changed fields. Sends what was on screen, so the server can refuse an edit made on
 * old information. When the answer never arrives, the product is read again and what is
 * actually stored decides: a lost reply is neither "saved" nor "failed".
 */
export async function savePatch(p, patch) {
  const body = { ...patch, _revision: p.revision, _base: Object.fromEntries(Object.keys(patch).map((k) => [k, p[k]])) };
  return settle(p, patch, () => call(pathOf(p.id), { method: 'PATCH', body }));
}
export async function settle(p, patch, send) {
  try { return (await send()).product; } catch (err) {
    if (!err.uncertain) throw err;
    let now;
    try { now = (await call(pathOf(p.id))).product; } catch (_) {
      throw new ApiError('No answer from the server, and the product could not be read again. It may or may not have saved. Check it before trying again.', { data: { unknown: true } });
    }
    if (Object.keys(patch).length && Object.keys(patch).every((k) => same(now[k], patch[k]))) return now;
    throw Object.assign(new ApiError(`${err.message} It was checked again and nothing was saved.`), { product: now });
  }
}

/** Ask the public page and checkout what they do with it now. Kept apart from "saved". */
export async function verify(id) {
  const v = await call(pathOf(id, '/verify'));
  const text = !v.listed ? 'Checked: the store does not show it.'
    : v.checkout.sells ? `Checked: on the store, and checkout sells it for $${(v.checkout.priceCents / 100).toFixed(2)}.`
      : `Checked: the store shows it. Checkout will not sell it: ${v.checkout.why}`;
  return { ...v, text };
}

export function thumb(p, size = '') {
  const src = p.previewSrc[0] || p.imgSrc[0] || '';
  const none = `<span class="pl-nophoto">${src ? 'Photo missing' : 'No photo'}</span>`;
  return `<span class="pl-thumb ${size}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" width="56" height="68">` : none}</span>`;
}
/** A photo that will not load says so instead of showing a broken-image mark. */
export function watchPhotos(root) {
  root.addEventListener('error', (e) => { if (e.target.matches?.('.pl-thumb img')) e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'pl-nophoto', textContent: 'Photo missing' })); }, true);
}
export const PILL = { 'On sale': 'ok', Hidden: 'off', Deleted: 'off', 'Shown, sold out': 'warn' };
export const pill = (s) => `<span class="pl-pill is-${PILL[s.label] || 'bad'}">${esc(s.label)}</span>`;
export const why = (s) => [...s.reasons.filter((r) => !['hidden', 'sold_out', 'deleted'].includes(r.code)), ...s.issues].map((r) => r.text);
export const storeUrl = (p) => `/store/p/${encodeURIComponent(p.id)}`;
