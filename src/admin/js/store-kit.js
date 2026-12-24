/**
 * store-kit.js — what every Store page shares: reading the API with honest failure,
 * the report filter (always in the address), the charts, and small DOM helpers.
 *
 * Charts are plain SVG and buttons. Each one has: exact values on tap, focus and hover;
 * a sentence saying what it shows; the same numbers as a table; and a CSV from the server
 * built from the same facts. A click is always a link, so Back returns here.
 */
import { apiFetch } from './config.js';
import { escapeHtml as esc } from './utils.js';
import * as router from './router.js';

export { esc };
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const money = (cents) => (Number.isInteger(cents) ? (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '—');
export const count = (n) => Number(n || 0).toLocaleString('en-US');
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
export const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const when = (iso) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'unknown');
/** 2026-12-23 as "Dec 23", read as a calendar day, never through a time zone. */
export const day = (d, withYear = false) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC', ...(withYear ? { year: 'numeric' } : {}) }) : '');
export const TYPE_NAMES = { tshirt: 'T-Shirts', hoodie: 'Hoodies', tote: 'Totes', bottle: 'Bottles', magnet: 'Magnets', mug: 'Mugs', sticker: 'Stickers', lesson: 'Lessons' };
export const typeName = (t) => TYPE_NAMES[t] || (t ? t[0].toUpperCase() + t.slice(1) : 'Unknown');

// ── Reading and writing ──────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(message, { status = 0, data = {}, uncertain = false } = {}) { super(message); this.status = status; this.data = data; this.code = data.code; this.uncertain = uncertain; }
}
/**
 * One request. `uncertain` on the error means it may have reached the server (it timed
 * out, or the connection dropped), so a write must be checked before it is repeated.
 */
export async function call(path, { method = 'GET', body, timeout = 20000, signal } = {}) {
  if (method !== 'GET' && !navigator.onLine) throw new ApiError('You are offline. Nothing was sent.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  signal?.addEventListener('abort', () => ctl.abort());
  let res;
  try {
    res = await apiFetch(path, { method, signal: ctl.signal, ...(body instanceof FormData ? { body } : body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch (err) {
    if (signal?.aborted) throw Object.assign(new ApiError('superseded'), { stale: true });
    throw new ApiError(ctl.signal.aborted ? 'The server took too long to answer.' : 'The server could not be reached.', { uncertain: true });
  } finally { clearTimeout(timer); }
  if (!res) throw new ApiError('Your session ended. Sign in again.', { status: 401 });
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json().catch(() => ({})) : { text: await res.text() };
  if (!res.ok) throw new ApiError(data.error || data.message || `The server answered ${res.status}.`, { status: res.status, data, uncertain: res.status >= 502 });
  return { ...data, headers: res.headers };
}

/** Save the server's CSV. The file name says what it covers. */
export async function download(path) {
  const r = await call(path, { timeout: 60000 });
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'kaayko-store.csv';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([r.text], { type: 'text/csv' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Say something to a screen reader without moving focus. */
export function announce(text) {
  let live = document.getElementById('store-live');
  if (!live) { live = h('<div id="store-live" class="sr-only" role="status" aria-live="polite"></div>'); document.body.appendChild(live); }
  live.textContent = ''; setTimeout(() => { live.textContent = text; }, 30);
}

/**
 * Run `fn` every `ms` while the page is in front, and at once on coming back after longer
 * than that, or on reconnecting. Returns stop().
 */
export function keepFresh(fn, ms) {
  let last = Date.now();
  const go = () => { last = Date.now(); fn(); };
  const tick = setInterval(() => { if (!document.hidden && navigator.onLine && Date.now() - last >= ms) go(); }, 5000);
  const back = () => { if (!document.hidden && Date.now() - last >= ms) go(); };
  document.addEventListener('visibilitychange', back); window.addEventListener('focus', back); window.addEventListener('online', go);
  return () => { clearInterval(tick); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); window.removeEventListener('online', go); };
}

/** Redraw without dropping the keyboard user out of the page: the same control keeps focus. */
export function keepFocus(el, draw) {
  const all = () => [...el.querySelectorAll('a, button, select, input, summary, [tabindex]')];
  const at = el.contains(document.activeElement) ? all().indexOf(document.activeElement) : -1;
  draw();
  if (at >= 0) all()[at]?.focus({ preventScroll: true });
}

// ── The filter ───────────────────────────────────────────────────────────────

const KEYS = ['range', 'start', 'end', 'scope', 'kind', 'mode', 'product', 'type', 'size', 'fit', 'color'];
const DEFAULTS = { range: '30d', scope: 'house', kind: 'goods', mode: 'live' };
export const readFilter = (q) => Object.fromEntries(KEYS.map((k) => [k, q[k] || DEFAULTS[k] || '']));
/** Only what differs from the default goes in the address. */
export const packFilter = (f) => Object.fromEntries(KEYS.filter((k) => f[k] && f[k] !== DEFAULTS[k]).map((k) => [k, f[k]]));
export const apiQuery = (f, extra = {}) => new URLSearchParams(Object.entries({ ...Object.fromEntries(KEYS.filter((k) => f[k]).map((k) => [k, f[k]])), ...extra }).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
export const hrefFor = (view, query, param = null) => router.buildHash(view, param, query);

const OPTIONS = {
  scope: [['house', 'Kaayko catalog'], ['kreators', 'Kreator listings'], ['mine', 'My seller account'], ['all', 'All store']],
  range: [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['custom', 'Dates…']],
  mode: [['live', 'Live payments'], ['test', 'Test payments'], ['unknown', 'Mode not recorded']],
  kind: [['goods', 'Goods'], ['lessons', 'Lessons'], ['all', 'Goods and lessons']]
};
const select = (name, label, value) => `<label class="sk-pick"><span>${label}</span><select data-f="${name}">${OPTIONS[name].map(([v, t]) => `<option value="${v}"${v === value ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
export function filterBar(f) {
  return `<div class="sk-filters" role="group" aria-label="What this shows">
    <div class="sk-seg" role="group" aria-label="Dates">${OPTIONS.range.map(([v, t]) => `<button type="button" data-range="${v}" aria-pressed="${v === f.range}">${t}</button>`).join('')}</div>
    ${f.range === 'custom' ? `<form class="sk-dates"><label>From <input type="date" name="start" value="${esc(f.start)}" required></label><label>To <input type="date" name="end" value="${esc(f.end)}" required></label><button type="submit" class="sk-btn">Show</button></form>` : ''}
    <div class="sk-picks">${select('scope', 'Whose', f.scope)}${select('kind', 'What', f.kind)}${select('mode', 'Payments', f.mode)}</div>
  </div>`;
}
/** Wire a filterBar inside `root`. `onChange` gets the new filter. */
export function wireFilters(root, get, onChange) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b) return;
    const f = get();
    if (b.dataset.range === 'custom') onChange({ ...f, range: 'custom', start: f.start || '', end: f.end || '' }, { wait: !(f.start && f.end) });
    else onChange({ ...f, range: b.dataset.range, start: '', end: '' });
  });
  root.addEventListener('change', (e) => { const s = e.target.closest('select[data-f]'); if (s) onChange({ ...get(), [s.dataset.f]: s.value }); });
  root.addEventListener('submit', (e) => {
    const form = e.target.closest('.sk-dates'); if (!form) return;
    e.preventDefault();
    onChange({ ...get(), range: 'custom', start: form.elements.start.value, end: form.elements.end.value });
  });
}
export const scopeName = (s) => OPTIONS.scope.find(([v]) => v === s)?.[1] || s;
export const modeName = (s) => OPTIONS.mode.find(([v]) => v === s)?.[1] || s;

// ── Pieces of a report ───────────────────────────────────────────────────────

export const METRICS = {
  netCents: { label: 'Merchandise', unit: 'US dollars', show: money },
  orders: { label: 'Paid orders', unit: 'orders', show: count },
  units: { label: 'Units', unit: 'pieces', show: count }
};
const span = (b) => (b.from === b.to ? day(b.from) : `${day(b.from)} – ${day(b.to)}`);
export function changeText(c) {
  if (!c) return '';
  if (c.pct === null) return c.note;
  return c.pct === 0 ? 'Same as before' : `${c.pct > 0 ? '▲' : '▼'} ${Math.abs(c.pct)}% on the period before`;
}
const niceTop = (v, whole) => { if (v <= 0) return whole ? 1 : 100; const p = 10 ** Math.floor(Math.log10(v)); const m = [1, 2, 2.5, 5, 10].map((k) => k * p).find((t) => t >= v); return whole ? Math.max(1, Math.ceil(m)) : m; };

/** Sales over time. Solid is this period, dashed the one before; each bucket is a link to its order lines. */
export function lineChart(rep, metric, linkTo) {
  const M = METRICS[metric];
  const small = window.innerWidth < 640;           // drawn at the size it is shown, so its text stays readable
  const W = small ? Math.max(290, window.innerWidth - 60) : 760; const H = small ? 220 : 250; const L = 62; const R = 14; const T = 16; const B = 34;
  const cur = rep.buckets; const old = rep.previousBuckets;
  const n = Math.max(cur.length, 1);
  const top = niceTop(Math.max(...cur.map((b) => b[metric]), ...old.map((b) => b[metric]), 0), metric !== 'netCents');
  const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const path = (list) => list.slice(0, n).map((b, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(b[metric]).toFixed(1)}`).join('');
  const ticks = metric !== 'netCents' && top < 4 ? Array.from({ length: top + 1 }, (_, i) => i) : [0, top / 2, top];
  const every = Math.max(1, Math.ceil(n / (small ? 4 : 7)));
  const step = n === 1 ? W - L - R : (W - L - R) / (n - 1);
  const label = (b, i) => `${span(b)}${b.partial ? ' (so far)' : ''}: ${M.show(b[metric])}. Before, ${old[i] ? span(old[i]) : ''}: ${M.show(old[i]?.[metric] ?? 0)}`;
  return `<div class="sk-line"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${M.label} by ${rep.granularity}">
    <text x="${L}" y="10" class="sk-axis">${M.unit}, by ${rep.granularity}</text>
    ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="sk-grid"/><text x="${L - 8}" y="${y(t) + 4}" class="sk-axis" text-anchor="end">${metric === 'netCents' ? `$${count(Math.round(t) / 100)}` : count(t)}</text>`).join('')}
    ${cur.map((b, i) => ((i % every === 0 && n - 1 - i >= every / 2) || i === n - 1 ? `<text x="${x(i)}" y="${H - 10}" class="sk-axis" text-anchor="${n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${day(b.from)}</text>` : '')).join('')}
    <path d="${path(old)}" class="sk-prev"/><path d="${path(cur)}" class="sk-cur"/>
    ${n === 1 && old[0] ? `<circle cx="${x(0)}" cy="${y(old[0][metric])}" r="4" class="sk-dot-prev"/>` : ''}
    ${cur.map((b, i) => `<a href="${esc(linkTo(b))}" class="sk-hit" aria-label="${esc(label(b, i))}" data-tip="${esc(label(b, i))}"><rect x="${Math.max(L, x(i) - step / 2)}" y="${T}" width="${Math.min(step, W - R - Math.max(L, x(i) - step / 2))}" height="${H - T - B}"/><line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}"/><circle cx="${x(i)}" cy="${y(b[metric])}" r="${b.partial ? 5 : 4}" class="${b.partial ? 'is-partial' : ''}"/></a>`).join('')}
  </svg>
  <p class="sk-key"><span class="k-cur"></span>${esc(day(rep.range.from))} – ${esc(day(rep.range.to))}${rep.range.partial ? ' (today so far, open dot)' : ''}<span class="k-prev"></span>${esc(day(rep.range.previous.from))} – ${esc(day(rep.range.previous.to))}</p>
  <p class="sk-tip" aria-hidden="true">Point at, tap or tab to a ${rep.granularity} for its exact figures.</p></div>`;
}
/** Hover and focus show a bucket; the first tap on a touch screen shows it, the second opens it. */
export function wireChart(root) {
  const say = (a) => { const tip = a.closest('.sk-line').querySelector('.sk-tip'); tip.textContent = a.dataset.tip; a.closest('svg').querySelectorAll('.sk-hit').forEach((o) => o.classList.toggle('on', o === a)); };
  root.addEventListener('pointerover', (e) => { const a = e.target.closest('.sk-hit'); if (a && e.pointerType === 'mouse') say(a); });
  root.addEventListener('focusin', (e) => { const a = e.target.closest('.sk-hit'); if (a) say(a); });
  let touch = false;
  root.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; }, true);
  root.addEventListener('click', (e) => {
    const a = e.target.closest('.sk-hit');
    if (!a || !touch || a.dataset.shown) { return; }
    e.preventDefault(); root.querySelectorAll('.sk-hit[data-shown]').forEach((o) => delete o.dataset.shown); a.dataset.shown = '1'; say(a);
    a.closest('.sk-line').querySelector('.sk-tip').textContent += '. Tap again for the orders.';
  });
}

/** Ranked bars. Every row is a link; the figure is always printed, never only drawn. */
export function bars(rows, { empty = 'Nothing here.', unit = '' } = {}) {
  if (!rows.length) return `<p class="sk-empty">${esc(empty)}</p>`;
  const top = Math.max(...rows.map((r) => r.value), 1);
  return `${unit ? `<p class="sk-axisnote">${esc(unit)}, longest bar is ${esc(String(rows.find((r) => r.value === top)?.shown ?? top))}</p>` : ''}<ul class="sk-bars">${rows.map((r) => `<li><${r.href ? `a href="${esc(r.href)}"` : 'div'} class="sk-bar"><span class="sk-bar-name">${esc(r.name)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span><span class="sk-bar-track"><i style="width:${Math.max(0, (r.value / top) * 100).toFixed(1)}%"></i></span><b>${esc(String(r.shown))}</b></${r.href ? 'a' : 'div'}></li>`).join('')}</ul>`;
}

/**
 * A table that sorts. cols: [{ key, label, num, show(row), sort(row) }]. Clicking a
 * heading re-sorts in place; the caption says what the figures are.
 */
export function table(id, caption, cols, rows, sort = { key: cols[0].key, dir: 1 }) {
  const c = cols.find((x) => x.key === sort.key) || cols[0];
  const val = c.sort || ((r) => r[c.key]);
  const list = [...rows].sort((a, b) => { const p = val(a); const q = val(b); return (typeof p === 'number' && typeof q === 'number' ? p - q : String(p ?? '').localeCompare(String(q ?? ''))) * sort.dir; });
  return `<div class="sk-table-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="sk-table" data-table="${id}"><caption>${esc(caption)}</caption><thead><tr>${cols.map((x) => `<th scope="col"${x.num ? ' class="num"' : ''} aria-sort="${x.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${x.key}">${esc(x.label)}${x.key === c.key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>${list.map((r) => `<tr>${cols.map((x) => `<td${x.num ? ' class="num"' : ''} data-label="${esc(x.label)}">${x.show ? x.show(r) : esc(r[x.key] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** The size × colour grid for shirts, or ranked bars where there is one choice. */
export function matrix(variants, linkTo) {
  const sizes = [...new Set(variants.map((v) => v.size || null))].sort((a, b) => { const o = ['S', 'M', 'L', 'XL', '2XL', '3XL']; return (o.indexOf(a) + 1 || 99) - (o.indexOf(b) + 1 || 99) || String(a).localeCompare(String(b)); });
  const colors = [...new Set(variants.map((v) => v.color || null))].sort((a, b) => (a === null) - (b === null) || String(a).localeCompare(String(b)));
  const at = (s, c) => variants.filter((v) => (v.size || null) === s && (v.color || null) === c).reduce((n, v) => n + v.units, 0);
  const top = Math.max(...sizes.flatMap((s) => colors.map((c) => at(s, c))), 1);
  return `<div class="sk-table-wrap" tabindex="0" role="region" aria-label="Units by size and colour"><table class="sk-table sk-matrix"><caption>Units ordered. A dash means none were ordered; it does not mean the choice was on offer.</caption><thead><tr><th scope="col">Colour</th>${sizes.map((s) => `<th scope="col" class="num">${esc(s || 'Not recorded')}</th>`).join('')}</tr></thead><tbody>${colors.map((c) => `<tr><th scope="row">${esc(c || 'Not recorded')}</th>${sizes.map((s) => { const n = at(s, c); return `<td class="num">${n ? `<a href="${esc(linkTo({ size: s || '_none', color: c || '_none' }))}" style="--heat:${(n / top).toFixed(2)}" aria-label="${esc(`${n} in ${c || 'colour not recorded'}, ${s || 'size not recorded'}`)}">${n}</a>` : '–'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** A panel's own state. Figures from an earlier load stay on screen, marked old, when a refresh fails. */
export function notice(kind, text, retry = false) {
  return `<div class="sk-notice is-${kind}" role="${kind === 'error' ? 'alert' : 'status'}"><span>${esc(text)}</span>${retry ? '<button type="button" class="sk-btn" data-retry>Try again</button>' : ''}</div>`;
}
export const skeleton = (label) => `<div class="sk-loading" role="status">${esc(label)}</div>`;

/** What the figures are missing, in words, or nothing when they are complete. */
export function coverageNotes(rep) {
  const out = []; const c = rep.coverage; const m = c.modes;
  if (rep.filter.mode === 'live' && !m.live) out.push(['info', m.test || m.unknown ? `No verified live data in these dates. ${[m.test ? `${plural(m.test, 'test payment')}` : '', m.unknown ? `${plural(m.unknown, 'payment')} with no live or test record` : ''].filter(Boolean).join(' and ')} can be looked at under Payments.` : 'No paid orders in these dates.']);
  if (rep.filter.mode === 'test') out.push(['warn', 'Test payments. No real money moved.']);
  if (rep.filter.mode === 'unknown') out.push(['warn', 'These payments came in before live or test was recorded. They may be tests.']);
  if (c.truncated) out.push(['error', 'More than 5,000 payments in these dates, so these figures leave some out. Choose fewer days.']);
  else if (!c.complete) out.push(['error', `${plural(c.incompleteOrders, 'paid order')} here ${c.incompleteOrders === 1 ? 'is' : 'are'} missing pieces in our records, so these figures are too low.`]);
  if (c.otherCurrencies.length) out.push(['warn', `Payments in ${c.otherCurrencies.join(', ').toUpperCase()} are not included.`]);
  return out.map(([k, t]) => notice(k, t)).join('');
}
