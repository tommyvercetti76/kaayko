/** Store Analytics: one report, any filter, down to the order lines behind it. */
import * as K from '../../js/store-kit.js';
import * as R from '../../js/store-report.js';
import * as router from '../../js/router.js';
const { esc, money } = K;

let root = null; let f = null; let show = {}; let rep = null; let err = null; let lines = null; let linesErr = null; let reach = null; let seq = 0; let stop = null;
const metric = { trend: 'netCents', sellers: 'units' };
const CHIPS = { product: (v) => (v === '_none' ? 'Product not recorded' : rep?.products.find((p) => p.productId === v)?.title || reach?.product?.title || v), type: (v) => (v === '_none' ? 'Type not recorded' : K.typeName(v)), fit: (v) => (v === '_none' ? 'Fit not recorded' : `Fit: ${v === 'Female' ? 'Women’s' : v}`), size: (v) => (v === '_none' ? 'Size not recorded' : `Size: ${v}`), color: (v) => (v === '_none' ? 'Colour not recorded' : v) };
const pack = () => ({ ...K.packFilter(f), ...show });
const here = (over) => K.hrefFor('store-analytics', Object.fromEntries(Object.entries({ ...pack(), ...over }).filter(([, v]) => v)));

function chips() {
  const on = Object.keys(CHIPS).filter((k) => f[k]);
  const bucket = show.from ? `<button type="button" class="sk-chip" data-clear="from">${esc(show.from === show.to ? K.day(show.from) : `${K.day(show.from)} – ${K.day(show.to)}`)} <span aria-hidden="true">✕</span><span class="sr-only">remove</span></button>` : '';
  if (!on.length && !bucket) return '';
  return `<div class="sk-chips">${on.map((k) => `<button type="button" class="sk-chip" data-clear="${k}">${esc(CHIPS[k](f[k]))} <span aria-hidden="true">✕</span><span class="sr-only">remove</span></button>`).join('')}${bucket}<button type="button" class="sk-link" data-clear="all">Clear all</button></div>`;
}

function variants() {
  const vs = rep.variants;
  if (!vs.length) return '';
  const types = [...new Set(vs.map((v) => v.type || '_none'))];
  const link = (extra) => here({ ...extra, show: 'lines', from: '', to: '' });
  const block = (t) => {
    const mine = vs.filter((v) => (v.type || '_none') === t);
    const wear = ['tshirt', 'hoodie'].includes(t);
    const total = mine.reduce((n, v) => n + v.units, 0);
    if (wear) {
      const fits = [...new Set(mine.map((v) => v.gender || '_none'))];
      return `<h3>${esc(K.typeName(t))} · ${K.plural(total, 'unit')}</h3>${fits.length > 1 || f.fit ? `<div class="sk-seg" role="group" aria-label="Fit"><a href="${esc(here({ fit: '' }))}"${f.fit ? '' : ' aria-current="true"'}>All fits</a>${fits.map((g) => `<a href="${esc(here({ fit: g, type: t }))}"${f.fit === g ? ' aria-current="true"' : ''}>${esc(g === '_none' ? 'Not recorded' : g === 'Female' ? 'Women’s' : g)}</a>`).join('')}</div>` : ''}${K.matrix(mine, (x) => link({ type: t, ...x }))}`;
    }
    const by = new Map(); mine.forEach((v) => by.set(v.size || null, (by.get(v.size || null) || 0) + v.units));
    return `<h3>${esc(t === '_none' ? 'Type not recorded' : K.typeName(t))} · ${K.plural(total, 'unit')}</h3>${K.bars([...by].sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ name: s || 'Not recorded', value: n, shown: n, href: link({ type: t, size: s || '_none' }) })), { unit: t === 'magnet' ? 'Units by shape' : ['mug', 'bottle'].includes(t) ? 'Units by volume' : 'Units by option' })}`;
  };
  return `<section class="sk-card"><header><h2>What people chose</h2></header>${types.map(block).join('')}<button type="button" class="sk-btn is-quiet" data-csv="variants">Download CSV</button></section>`;
}

function money2() {
  const c = rep.checkout; const d = rep.disputes;
  return `<section class="sk-card"><header><h2>Charged at checkout</h2></header>${c ? K.table('checkout', `${rep.definitions.charged} ${rep.definitions.average}`, [{ key: 'k', label: 'Figure' }, { key: 'v', label: 'Amount', num: true }], [
    { k: '1. Charged, tax included', v: money(c.chargedCents) }, { k: '2. Of that, sales tax', v: money(c.taxCents) }, { k: '3. Refunded, tax included', v: money(c.refundedCents) }, { k: '4. Left after refunds', v: money(c.afterRefundsCents) }, { k: '5. Average checkout', v: money(c.averageCents) }]) : `<p class="sk-empty">${esc(rep.checkoutNote)}</p>`}
    ${d.open || d.lost ? K.notice('warn', `${d.open ? `${K.plural(d.open, 'open dispute')}, ${money(d.openCents)}. ` : ''}${d.lost ? `${K.plural(d.lost, 'lost dispute')}, ${money(d.lostCents)}. ` : ''}Not taken off the sales figures above.`) : ''}</section>`;
}

function reachCard() {
  if (!f.product || f.product === '_none') return '';
  if (!reach) return `<section class="sk-card"><header><h2>Links to this product</h2></header>${K.skeleton('Looking for its links…')}</section>`;
  if (reach.error || reach.links === null) return `<section class="sk-card"><header><h2>Links to this product</h2></header>${K.notice('warn', 'Its links could not be read, so nothing is shown.', true)}</section>`;
  if (!reach.links.length) return '';
  return `<section class="sk-card"><header><h2>Links to this product</h2></header>${K.table('reach', 'All time, not the dates above. A QR scan is counted only when the code carries its mark, so older prints count as opens.', [
    { key: 'code', label: 'Link', show: (l) => `<a href="${esc(K.hrefFor('link-detail', {}, l.code))}">${esc(l.shortUrl.replace('https://', ''))}</a>${l.enabled ? '' : ' (off)'}` }, { key: 'opens', label: 'Opens', num: true }, { key: 'scans', label: 'Of which QR scans', num: true }, { key: 'scans30', label: 'QR scans, 30 days', num: true, show: (l) => (l.scans30 === null ? 'unavailable' : l.scans30) }], reach.links)}</section>`;
}

function drawLines() {
  const el = root.querySelector('#sa-lines'); if (!el) return;
  if (show.show !== 'lines') { el.innerHTML = ''; return; }
  if (!lines) { el.innerHTML = `<section class="sk-card"><header><h2>Order lines</h2></header>${linesErr ? K.notice('error', linesErr, true) : K.skeleton('Reading the orders…')}</section>`; return; }
  const t = lines.totals;
  el.innerHTML = `<section class="sk-card" id="sa-lines-card" tabindex="-1"><header><h2>Order lines</h2><a class="sk-btn is-quiet" href="${esc(here({ show: '', from: '', to: '' }))}">Close</a></header>
    ${lines.changed ? K.notice('warn', 'New sales or refunds came in since the figures above. Refresh to line them up.') : ''}${linesErr ? K.notice('error', linesErr) : ''}
    <p class="sk-take">${K.plural(lines.rowCount, 'line')} from ${K.plural(t.orders, 'paid order')}: ${K.plural(t.units, 'unit')}, ${money(t.netCents)} after ${money(t.refundedCents)} in refunds.</p>
    ${lines.rows.length ? K.table('lines', lines.nextCursor ? `Showing ${lines.rows.length} of ${lines.rowCount}. The sentence above covers all of them.` : 'Every matching line.', [
      { key: 'paidAt', label: 'Paid', show: (r) => esc(K.day(r.day)) }, { key: 'orderNumber', label: 'Order', show: (r) => `<a href="${esc(K.hrefFor('order', {}, r.orderId))}">${esc(r.orderNumber || 'no number')}</a>` },
      { key: 'title', label: 'Product', show: (r) => (r.productId ? `<a href="${esc(K.hrefFor('product', {}, r.productId))}">${esc(r.title)}</a>` : `${esc(r.title)} (product not recorded)`) }, { key: 'choice', label: 'Choice', show: (r) => esc([r.color, r.fit === 'Female' ? 'Women’s' : r.fit, r.size].filter(Boolean).join(' · ') || 'not recorded') },
      { key: 'seller', label: 'Sold by', show: (r) => esc(r.seller || 'Kaayko') }, { key: 'quantity', label: 'Units', num: true }, { key: 'refundedCents', label: 'Refunds', num: true, show: (r) => money(r.refundedCents) }, { key: 'netCents', label: 'After refunds', num: true, show: (r) => money(r.netCents) }], lines.rows, { key: 'paidAt', dir: -1 }) : '<p class="sk-empty">No order lines match.</p>'}
    ${lines.nextCursor ? '<button type="button" class="sk-btn" data-more>Show 100 more</button>' : ''}<button type="button" class="sk-btn is-quiet" data-csv="lines">Download CSV</button></section>`;
}

function draw() {
  const el = root.querySelector('#sa-body'); if (!el) return;
  root.querySelector('#sa-chips').innerHTML = chips();
  root.querySelector('#sa-fresh').textContent = rep ? `Updated ${K.clock(rep.generatedAt)}` : '';
  if (!rep) { el.innerHTML = err ? K.notice('error', `The report is unavailable. ${err}`, true) : K.skeleton('Adding up sales…'); return; }
  const open = [...el.querySelectorAll('details')].map((d) => d.open);
  const x = rep.coverage;
  el.innerHTML = `${err ? K.notice('warn', `Could not refresh: ${err} Showing ${K.clock(rep.generatedAt)}.`, true) : ''}${K.coverageNotes(rep)}<p class="sk-def">${esc(R.asOfText(rep))}</p>
    ${f.product && f.product !== '_none' ? `<p><a class="sk-btn" href="${esc(K.hrefFor('product', {}, f.product))}">Open this product</a></p>` : ''}
    ${R.sums(rep, f)}${R.trend(rep, f, metric.trend)}${variants()}
    ${f.product ? '' : `<div class="sk-two">${R.sellers(rep, f, metric.sellers, { all: show.show === 'products' })}${R.unsold(rep)}</div>
    <section class="sk-card"><header><h2>Every product sold</h2></header>${rep.products.length ? K.table('products', 'Names are as they were when bought.', [
      { key: 'title', label: 'Product', show: (p) => `<a href="${esc(R.productHref(f, p.productId))}">${esc(p.title)}</a>` }, { key: 'type', label: 'Type', show: (p) => esc(K.typeName(p.type)) }, { key: 'seller', label: 'Sold by', show: (p) => esc(p.seller || 'Kaayko') }, { key: 'orders', label: 'Orders', num: true }, { key: 'units', label: 'Units', num: true }, { key: 'refundedCents', label: 'Refunds', num: true, show: (p) => money(p.refundedCents) }, { key: 'netCents', label: 'After refunds', num: true, show: (p) => money(p.netCents) }, { key: 'now', label: 'Listing now', show: (p) => esc(p.now ? p.now.label : 'Not in the catalogue') }], rep.products, { key: 'units', dir: -1 }) : '<p class="sk-empty">Nothing sold in these dates.</p>'}</section>`}
    ${reachCard()}${money2()}
    ${x.exceptionCount ? `<section class="sk-card"><header><h2>Records that do not add up</h2></header>${K.table('odd', `${K.plural(x.exceptionCount, 'problem')} found in these dates.`, [{ key: 'orderId', label: 'Order', show: (o) => `<a href="${esc(K.hrefFor('order', {}, o.orderId))}">Open</a>` }, { key: 'text', label: 'Problem' }], x.exceptions)}</section>` : ''}`;
  [...el.querySelectorAll('details')].forEach((d, i) => { d.open = open[i] || false; });
}

async function load() {
  const mine = ++seq;
  const get = K.call(`/admin/store/report?${K.apiQuery(f)}`).then((r) => { if (mine === seq) { rep = r; err = null; } }, (e) => { if (mine === seq) err = e.message; });
  const link = f.product && f.product !== '_none' ? K.call(`/admin/products/${encodeURIComponent(f.product)}`).then((r) => { if (mine === seq) reach = r; }, (e) => { if (mine === seq) reach = { error: e.message }; }) : null;
  await get; if (mine !== seq) return;
  K.keepFocus(root.querySelector('#sa-body'), draw);
  if (show.show === 'lines') await loadLines(mine);
  await link; if (mine === seq && link) K.keepFocus(root.querySelector('#sa-body'), draw);
}
async function loadLines(mine = seq, more = false) {
  try {
    const r = await K.call(`/admin/store/rows?${K.apiQuery(f, { from: show.from, to: show.to, version: rep?.version, asOf: rep?.asOf, cursor: more ? lines.nextCursor : '' })}`);
    if (mine !== seq) return;
    const jump = !lines && !more;
    lines = more ? { ...r, rows: [...lines.rows, ...r.rows] } : r; linesErr = null; drawLines();
    if (jump && !window.history.state?.y) root.querySelector('#sa-lines-card')?.scrollIntoView({ block: 'start' });
  } catch (e) { if (mine === seq) { linesErr = e.message; drawLines(); } }
}
const query = (extra) => K.apiQuery(f, { ...extra, ...(extra.view === 'lines' ? { from: show.from, to: show.to } : {}), ...(rep ? { version: rep.version, asOf: rep.asOf } : {}) });

export async function init(STATE) {
  const q = STATE.routeQuery; const next = K.readFilter(q);
  const same = JSON.stringify(next) === JSON.stringify(f);
  f = next; show = Object.fromEntries(['show', 'from', 'to'].filter((k) => q[k]).map((k) => [k, q[k]]));
  if (!same) { rep = null; reach = null; }
  lines = null; err = linesErr = null;
  if (!root) {
    root = document.getElementById('store-analytics-view');
    K.wireFilters(root, () => f, (n, { wait } = {}) => { if (wait) { f = n; root.querySelector('#sa-filters').innerHTML = K.filterBar(f); return; } router.navigate('store-analytics', null, { query: K.packFilter(n) }); });
    R.wireReport(root, { metric, rerender: draw, reload: () => { linesErr = null; load(); }, query });
    root.addEventListener('click', (e) => {
      const c = e.target.closest('[data-clear]')?.dataset.clear;
      if (c === 'all') router.navigate('store-analytics', null, { query: K.packFilter({ ...f, product: '', type: '', size: '', fit: '', color: '' }) });
      else if (c === 'from') router.navigate('store-analytics', null, { query: { ...pack(), from: '', to: '' } });
      else if (c) router.navigate('store-analytics', null, { query: { ...pack(), [c]: '' } });
      if (e.target.closest('[data-more]')) loadLines(seq, true);
      if (e.target.closest('#sa-refresh')) { K.announce('Refreshing'); load(); }
    });
  }
  root.innerHTML = `<div class="sk"><div class="sk-head"><h1>Store analytics</h1><div class="sk-fresh"><span id="sa-fresh"></span><button type="button" class="sk-btn" id="sa-refresh">Refresh</button></div></div><div id="sa-filters">${K.filterBar(f)}</div><div id="sa-chips"></div><div id="sa-lines"></div><div id="sa-body"></div></div>`;
  draw(); drawLines(); leave(); stop = K.keepFresh(load, 300000);
  await load();
}
export function leave() { if (stop) stop(); stop = null; }
