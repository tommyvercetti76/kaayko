/** Store Overview: what needs doing now, then what sold. Opening it changes nothing. */
import * as K from '../../js/store-kit.js';
import * as R from '../../js/store-report.js';
import * as router from '../../js/router.js';
const { esc } = K;

let root = null; let f = null; let rep = null; let repErr = null; let work = null; let workErr = null; let seq = 0; let workSeq = 0; let stops = [];
const metric = { trend: 'netCents', sellers: 'units' };

const TILES = [['ready', 'Ready to pack'], ['mixed', 'Mixed orders'], ['no_address', 'Shipping details missing'], ['held', 'On hold: disputed'], ['reward', 'Scout rewards to pack'], ['maker', 'With a maker'], ['lesson', 'Lessons booked']];
const ALWAYS = new Set(['ready', 'no_address', 'held']);
const ageWord = (n) => (n === null ? 'age unknown' : n === 0 ? 'today' : `${K.plural(n, 'day')} old`);

function drawWork() {
  const el = root.querySelector('#so-work'); if (!el) return;
  if (!work) { el.innerHTML = workErr ? K.notice('error', `Work to do is unavailable. ${workErr}`, true) : K.skeleton('Reading open orders…'); return; }
  const due = work.orders.filter((o) => !['lesson', 'maker'].includes(o.state));
  const broken = work.listings.filter((l) => !l.hidden);
  const tile = (n, label, href) => `<a href="${esc(href)}" class="${n ? 'is-due' : ''}"><b>${K.count(n)}</b><span>${esc(label)}</span></a>`;
  el.innerHTML = `${workErr ? K.notice('warn', `Could not refresh: ${workErr} Showing ${K.clock(work.generatedAt)}.`, true) : ''}${work.truncated ? K.notice('error', 'More than 2,000 open order lines, so some are not counted here.') : ''}
    <div class="sk-work">${TILES.filter(([k]) => ALWAYS.has(k) || work.counts[k]).map(([k, label]) => tile(work.counts[k], label, K.hrefFor('orders', { work: k, scope: f.scope === 'house' ? '' : f.scope }))).join('')}
      ${tile(broken.length, 'Listings to fix', K.hrefFor('products', { problem: 'any', visibility: 'shown', scope: f.scope === 'house' ? '' : f.scope }))}</div>
    ${due.length ? `<ul class="sk-list">${due.slice(0, 6).map((o) => `<li><a class="sk-row" href="${esc(K.hrefFor('order', {}, o.orderId))}"><strong>${esc(o.orderNumber || 'Order with no number')} · ${esc(work.states[o.state].label)}</strong><span class="sk-age">${esc(ageWord(o.ageDays))}</span><small>${esc(work.states[o.state].next)} ${esc(o.owner)}: ${esc(o.titles.join(', '))}${o.lineCount > 3 ? ` and ${o.lineCount - 3} more` : ''}</small></a></li>`).join('')}</ul>${due.length > 6 ? `<a class="sk-btn" href="#/orders">All ${due.length} open orders</a>` : ''}` : '<p class="sk-take">Nothing to pack.</p>'}`;
  const fl = root.querySelector('#so-flow');
  const rows = TILES.map(([k, label]) => { const xs = work.orders.filter((o) => o.state === k); const old = Math.max(0, ...xs.map((o) => o.ageDays || 0)); return { name: label, note: xs.length ? `oldest ${ageWord(old)}` : '', value: xs.length, shown: xs.length, href: K.hrefFor('orders', { work: k }) }; }).filter((r) => r.value);
  fl.innerHTML = `<p class="sk-take">${work.orders.length ? `${K.plural(work.orders.length, 'open order')} right now, whatever dates are chosen above. Each is counted once.` : 'No open orders.'}</p>${K.bars(rows, { unit: 'Orders', empty: 'Nothing waiting.' })}
    ${work.orders.length ? `<details><summary>View data</summary>${K.table('flow', 'Open orders now', [{ key: 'orderNumber', label: 'Order', show: (o) => `<a href="${esc(K.hrefFor('order', {}, o.orderId))}">${esc(o.orderNumber || o.orderId)}</a>` }, { key: 'state', label: 'State', show: (o) => esc(work.states[o.state].label) }, { key: 'ageDays', label: 'Days old', num: true }, { key: 'owner', label: 'Who' }], work.orders)}</details><button type="button" class="sk-btn is-quiet" data-csv="backlog">Download CSV</button>` : ''}`;
}

function drawReport() {
  const el = root.querySelector('#so-report'); if (!el) return;
  const open = [...el.querySelectorAll('details')].map((d) => d.open);
  if (!rep) { el.innerHTML = repErr ? K.notice('error', `Sales are unavailable. ${repErr}`, true) : K.skeleton('Adding up sales…'); return; }
  const c = rep.catalogue;
  el.innerHTML = `${repErr ? K.notice('warn', `Could not refresh: ${repErr} Showing ${K.clock(rep.generatedAt)}.`, true) : ''}${K.coverageNotes(rep)}<p class="sk-def">${esc(R.asOfText(rep))}</p>
    ${R.sums(rep, f)}${R.trend(rep, f, metric.trend)}
    <div class="sk-two">${R.sellers(rep, f, metric.sellers)}<div>${R.unsold(rep, { limit: 8 })}
      <section class="sk-card"><header><h2>Catalogue now</h2></header>${c ? K.bars([
        { name: 'On sale', value: c.onSale, shown: c.onSale, href: K.hrefFor('products', { visibility: 'sale', scope: f.scope }) },
        { name: 'Shown, sold out', value: c.soldOut, shown: c.soldOut, href: K.hrefFor('products', { stock: 'out', scope: f.scope }) },
        { name: 'Shown, cannot be bought', value: c.shownNotBuyable, shown: c.shownNotBuyable, href: K.hrefFor('products', { visibility: 'stuck', scope: f.scope }) },
        { name: 'Hidden', value: c.hidden, shown: c.hidden, href: K.hrefFor('products', { visibility: 'hidden', scope: f.scope }) }
      ], { unit: 'Listings' }) : K.notice('error', 'The catalogue could not be read.', true)}</section></div></div>`;
  [...el.querySelectorAll('details')].forEach((d, i) => { d.open = open[i] || false; });
}
function fresh() { const el = root.querySelector('#so-fresh'); const t = [rep?.generatedAt, work?.generatedAt].filter(Boolean).sort()[0]; if (el) el.textContent = t ? `Updated ${K.clock(t)}` : ''; }

async function loadReport() {
  const mine = ++seq;
  try { const r = await K.call(`/admin/store/report?${K.apiQuery(f)}`); if (mine !== seq) return; rep = r; repErr = null; } catch (e) { if (mine !== seq) return; repErr = e.message; }
  drawReport(); fresh();
}
async function loadWork() {
  const mine = ++workSeq;
  try { const r = await K.call(`/admin/store/work?scope=${f.scope}`); if (mine !== workSeq) return; work = r; workErr = null; } catch (e) { if (mine !== workSeq) return; workErr = e.message; }
  drawWork(); fresh();
}
const query = (extra) => K.apiQuery(f, { ...extra, ...(rep && extra.view !== 'backlog' ? { version: rep.version, asOf: rep.asOf } : {}) });

function setFilter(next, { wait } = {}) {
  const sameScope = next.scope === f.scope;
  f = next; root.querySelector('#so-filters').innerHTML = K.filterBar(f);
  if (wait) return;
  rep = null; repErr = null; router.setQuery(K.packFilter(f), { push: true });
  drawReport(); loadReport();
  if (!sameScope) { work = null; drawWork(); loadWork(); }
}

export async function init(STATE) {
  const el = document.getElementById('store-view');
  const next = K.readFilter(STATE.routeQuery);
  if (JSON.stringify(next) !== JSON.stringify(f)) { rep = null; work = null; }
  f = next; repErr = workErr = null;
  if (!root) {
    root = el;
    K.wireFilters(root, () => f, setFilter);
    R.wireReport(root, { metric, rerender: drawReport, reload: () => { loadReport(); loadWork(); }, query });
    root.addEventListener('click', (e) => { if (e.target.closest('#so-refresh')) { K.announce('Refreshing'); loadReport(); loadWork(); } });
  }
  root.innerHTML = `<div class="sk"><div class="sk-head"><h1>Store</h1><div class="sk-fresh"><span id="so-fresh"></span><button type="button" class="sk-btn" id="so-refresh">Refresh</button></div></div>
    <section class="sk-card"><header><h2>Needs doing</h2></header><div id="so-work"></div></section>
    <div id="so-filters">${K.filterBar(f)}</div><div id="so-report"></div>
    <section class="sk-card"><header><h2>Open orders by state</h2></header><div id="so-flow"></div></section></div>`;
  drawWork(); drawReport(); fresh();
  leave(); stops = [K.keepFresh(loadWork, 60000), K.keepFresh(loadReport, 300000)];
  await Promise.all([loadReport(), loadWork()]);
}
export function leave() { stops.forEach((s) => s()); stops = []; }
