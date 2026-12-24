/**
 * store-report.js — the report panels Overview and Analytics both show, drawn from one
 * GET /admin/store/report answer.
 */
import * as K from './store-kit.js';
const { esc, money, count, plural, day } = K;

/** Links from this page into the lines behind a figure, keeping the period and filters. */
export const linesHref = (f, extra = {}) => K.hrefFor('store-analytics', { ...K.packFilter(f), ...extra, show: 'lines' });
export const productHref = (f, id) => K.hrefFor('store-analytics', { ...K.packFilter(f), product: id || '_none' });

export function asOfText(rep) {
  const r = rep.range;
  return `${day(r.from, true)} – ${day(r.to, true)}${r.partial ? ', today so far' : ''}, compared with ${day(r.previous.from)} – ${day(r.previous.to)}${r.partial ? ' up to the same time of day' : ''}. US dollars, Chicago time.`;
}

export function sums(rep, f) {
  const s = rep.summary; const c = s.current;
  const one = (key, title, value, extra = '') => `<div class="sk-sum"><h3>${title}</h3><b>${value}</b><span class="sk-chg">${esc(key === 'refundedCents' && s.change[key]?.pct === null ? 'None the period before' : K.changeText(s.change[key]))}</span><p class="sk-def">${esc(rep.definitions[{ netCents: 'net', refundedCents: 'refunds' }[key] || key])}</p>${extra}</div>`;
  return `<div class="sk-sums">
    ${one('netCents', 'Merchandise after refunds', money(c.netCents))}
    ${one('orders', 'Paid orders', count(c.orders), c.orders ? `<a class="sk-link" href="${esc(linesHref(f))}">See them</a>` : '')}
    ${one('units', 'Units ordered', count(c.units))}
    ${one('refundedCents', 'Refunds', money(c.refundedCents))}
  </div>`;
}

const csvButton = (view, label = 'Download CSV') => `<button type="button" class="sk-btn is-quiet" data-csv="${view}">${label}</button>`;
const metricPicker = (metric, keys, name) => `<div class="sk-seg" role="group" aria-label="Measure">${keys.map((k) => `<button type="button" data-metric="${k}" data-for="${name}" aria-pressed="${k === metric}">${K.METRICS[k].label}</button>`).join('')}</div>`;

export function trend(rep, f, metric) {
  const M = K.METRICS[metric];
  const now = rep.summary.current[metric]; const before = rep.summary.previous[metric];
  const best = [...rep.buckets].sort((a, b) => b[metric] - a[metric])[0];
  const take = now ? `${M.show(now)} ${metric === 'netCents' ? 'in merchandise' : metric === 'orders' ? 'paid orders' : 'units'}, ${before ? `${M.show(before)} the period before` : 'none the period before'}. The ${rep.granularity === 'day' ? 'best day' : 'best week'} began ${day(best.from)} with ${M.show(best[metric])}.` : 'Nothing sold in these dates.';
  return `<section class="sk-card" data-panel="trend"><header><h2>Sales over time</h2>${metricPicker(metric, ['netCents', 'orders', 'units'], 'trend')}</header>
    <p class="sk-take">${esc(take)}</p>
    ${K.lineChart(rep, metric, (b) => linesHref(f, { from: b.from, to: b.to }))}
    <details><summary>View data</summary>${K.table('trend', 'Merchandise is after discounts and refunds.', [
      { key: 'from', label: rep.granularity === 'day' ? 'Day' : 'Week', show: (b) => `<a href="${esc(linesHref(f, { from: b.from, to: b.to }))}">${esc(b.from === b.to ? day(b.from) : `${day(b.from)} – ${day(b.to)}`)}</a>${b.partial ? ' (so far)' : ''}` },
      { key: 'netCents', label: 'Merchandise', num: true, show: (b) => money(b.netCents) }, { key: 'orders', label: 'Orders', num: true }, { key: 'units', label: 'Units', num: true },
      { key: 'prev', label: 'Merchandise before', num: true, sort: (b) => b.was, show: (b) => money(b.was) }
    ], rep.buckets.map((b, i) => ({ ...b, was: rep.previousBuckets[i]?.netCents ?? 0 })))}</details>${csvButton('sales')}</section>`;
}

const nowNote = (p) => (!p.now ? 'no longer in the catalogue' : p.now.orderable ? '' : `now: ${p.now.label.toLowerCase()}`);
export function sellers(rep, f, metric, { all = false } = {}) {
  const key = metric === 'netCents' ? 'netCents' : 'units';
  const list = [...rep.products].sort((a, b) => b[key] - a[key] || String(a.title).localeCompare(b.title));
  const rows = (all ? list : list.slice(0, 10)).map((p) => ({ name: p.title, note: [K.typeName(p.type), p.seller, nowNote(p)].filter(Boolean).join(' · '), value: p[key], shown: K.METRICS[key].show(p[key]), href: productHref(f, p.productId) }));
  const top = list[0];
  return `<section class="sk-card" data-panel="sellers"><header><h2>Best sellers</h2>${metricPicker(key, ['units', 'netCents'], 'sellers')}</header>
    <p class="sk-take">${top ? esc(`${top.title} leads with ${key === 'units' ? plural(top.units, 'unit') : money(top.netCents)}. ${plural(list.length, 'product')} sold.`) : 'Nothing sold in these dates.'}</p>
    ${K.bars(rows, { unit: key === 'units' ? 'Units ordered' : 'Merchandise after refunds', empty: 'No products to rank.' })}
    ${!all && list.length > 10 ? `<a class="sk-btn" href="${esc(K.hrefFor('store-analytics', { ...K.packFilter(f), show: 'products' }))}">View all ${list.length}</a>` : ''}${csvButton('products')}</section>`;
}

export function unsold(rep, { limit = 10 } = {}) {
  const list = rep.unsold;
  if (!list) return `<section class="sk-card"><header><h2>On sale, not sold</h2></header>${rep.catalogue ? '<p class="sk-empty">Clear the size and colour filters to see this.</p>' : K.notice('error', 'The catalogue could not be read, so this list is unavailable.', true)}</section>`;
  const row = (p) => `<li><a class="sk-row" href="${esc(K.hrefFor('product', {}, p.productId))}"><strong>${esc(p.title)}</strong><span class="sk-age">${p.added ? `since ${esc(day(p.added, true))}` : 'date unknown'}</span><small>${esc([K.typeName(p.type), p.seller].filter(Boolean).join(' · '))}</small></a></li>`;
  return `<section class="sk-card"><header><h2>On sale, not sold</h2></header>
    <p class="sk-take">${list.length ? `${plural(list.length, 'product')} on sale now had no orders in these dates. Longest listed first.` : 'Everything on sale sold at least once.'}</p>
    <ul class="sk-list">${list.slice(0, limit).map(row).join('')}</ul>
    ${list.length > limit ? `<details><summary>Show the other ${list.length - limit}</summary><ul class="sk-list">${list.slice(limit).map(row).join('')}</ul></details>` : ''}${list.length ? csvButton('unsold') : ''}</section>`;
}

/** Buttons shared by every report page: measure, CSV, retry. */
export function wireReport(root, { metric, rerender, reload, query }) {
  K.wireChart(root);
  root.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-metric]');
    if (m) { metric[m.dataset.for] = m.dataset.metric; rerender(); root.querySelector(`[data-metric="${m.dataset.metric}"][data-for="${m.dataset.for}"]`)?.focus(); return; }
    if (e.target.closest('[data-retry]')) { reload(); return; }
    const c = e.target.closest('[data-csv]');
    if (!c) return;
    c.disabled = true;
    try { await K.download(`/admin/store/report.csv?${query({ view: c.dataset.csv })}`); K.announce('CSV downloaded'); } catch (err) {
      c.insertAdjacentHTML('afterend', K.notice('error', err.message)); setTimeout(() => c.nextElementSibling?.classList.contains('sk-notice') && c.nextElementSibling.remove(), 8000);
    } finally { c.disabled = false; }
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]'); if (!b) return;
    const t = b.closest('[data-table]'); const th = b.closest('th'); const i = [...th.parentElement.children].indexOf(th);
    const dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
    const num = (s) => { const v = s.replace(/[$,]/g, '').trim(); return v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null; };
    const key = (tr) => tr.children[i].dataset.v ?? tr.children[i].textContent.trim();
    const original = t.dataset.first ? null : [...t.tBodies[0].rows].forEach((r, n) => { r.dataset.n = n; }); t.dataset.first = '1'; void original;
    const isDay = i === 0 && t.dataset.table === 'trend';                 // days sort by date, not by the word "Dec"
    [...t.tBodies[0].rows].sort((a, z) => { if (isDay) return (a.dataset.n - z.dataset.n) * dir; const p = num(key(a)); const q = num(key(z)); return (p !== null && q !== null ? p - q : key(a).localeCompare(key(z))) * dir; }).forEach((r) => t.tBodies[0].appendChild(r));
    t.querySelectorAll('th').forEach((x) => { x.setAttribute('aria-sort', x === th ? (dir > 0 ? 'ascending' : 'descending') : 'none'); const k = x.querySelector('button'); if (k) k.textContent = k.textContent.replace(/ [↑↓]$/, '') + (x === th ? (dir > 0 ? ' ↑' : ' ↓') : ''); });
  });
}
