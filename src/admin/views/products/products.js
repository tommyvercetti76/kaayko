/** Products: find one, change what shoppers see, keep your place. */
import * as K from '../../js/store-kit.js';
import * as S from './shared.js';
import * as router from '../../js/router.js';
const { esc, money, count, plural } = K;

const PAGE = 60;
const DEF = { q: '', scope: 'house', type: '', visibility: '', stock: '', problem: '', sort: 'sales' };
const SORTS = { sales: ['Most sold, 30 days', (a, b) => units(b) - units(a)], changed: ['Last changed', (a, b) => String(b.updatedAt || '').localeCompare(a.updatedAt || '')], price: ['Price, low first', (a, b) => (a.state.priceCents ?? 1e9) - (b.state.priceCents ?? 1e9)], priceDown: ['Price, high first', (a, b) => (b.state.priceCents ?? -1) - (a.state.priceCents ?? -1)], name: ['Name', () => 0] };
const has = (p, list, codes) => p.state[list].some((r) => codes.includes(r.code));
const PROBLEMS = {
  any: ['Anything to fix', (p) => S.why(p.state).length > 0],
  photo: ['Photo missing or expiring', (p) => has(p, 'issues', ['no_photo', 'photo_expired', 'photo_mismatch', 'color_no_photo'])],
  price: ['Price', (p) => has(p, 'reasons', ['no_price']) || has(p, 'issues', ['price_fallback'])],
  choices: ['Sizes or colours', (p) => has(p, 'reasons', ['no_colors', 'no_sessions']) || has(p, 'issues', ['no_sizes'])]
};
const VISIBLE = { shown: ['Shown', (p) => p.state.visibility === 'shown'], sale: ['On sale', (p) => p.state.label === 'On sale'], stuck: ['Shown, cannot be bought', (p) => p.state.listed && !p.state.orderable && p.state.stock !== 'sold_out'], hidden: ['Hidden', (p) => p.state.visibility === 'hidden'], blocked: ['Held back', (p) => p.state.visibility === 'blocked'] };
const ACTIONS = {
  hide: { patch: { isAvailable: false }, undo: 'show', done: 'Hidden' }, show: { patch: { isAvailable: true }, undo: 'hide', done: 'Shown' },
  soldOut: { patch: { soldOut: true }, undo: 'inStock', done: 'Marked sold out' }, inStock: { patch: { soldOut: false }, undo: 'soldOut', done: 'Back in stock' }
};
const BULK = { hide: 'Hide', show: 'Show', soldOut: 'Mark sold out', inStock: 'Back in stock' };

let root = null; let f = { ...DEF }; let all = null; let err = null; let sold = null; let soldErr = false; let readAt = null;
let shown = PAGE; let seq = 0; let stop = null; let typing = null;
const notes = new Map();      // id → { kind, text, undo } said on the row until the filter changes
const busy = new Set();
const kept = new Set();       // rows just changed stay put even when the filter no longer matches
const picked = new Map();     // id → product as it was when ticked
let plan = null;              // the bulk change being confirmed, or its results

const units = (p) => sold?.get(p.id) || 0;
const inScope = (p) => (f.scope === 'all' ? true : f.scope === 'house' ? !p.kreatorId : f.scope === 'mine' ? p.mine : Boolean(p.kreatorId));
const text = (p) => (p._find ||= [p.title, p.id, p.productID, p.theme, p.storeName, ...p.tags].filter(Boolean).join(' ').toLowerCase());
function matches(p) {
  if (kept.has(p.id)) return true;
  if (!inScope(p) || (p.state.visibility === 'deleted' && f.visibility !== 'deleted')) return false;
  if (f.type && (p.productType || '_none') !== f.type) return false;
  if (f.visibility && VISIBLE[f.visibility] && !VISIBLE[f.visibility][1](p)) return false;
  if (f.stock && (f.stock === 'out') !== (p.state.stock === 'sold_out')) return false;
  if (f.problem && PROBLEMS[f.problem] && !PROBLEMS[f.problem][1](p)) return false;
  return f.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text(p).includes(w));
}
let order = [];               // fixed until the filter changes, so a row never jumps when it is edited
function reorder() {
  const by = SORTS[f.sort]?.[1] || SORTS.sales[1];
  order = (all || []).filter(matches).sort((a, b) => by(a, b) || a.title.localeCompare(b.title)).map((p) => p.id);
}
const find = (id) => all.find((p) => p.id === id);

const choices = (p) => {
  const c = p.colorOptions?.length || 0; const on = p.availableColors.length;
  const kids = p.state.kidsCuts.filter((k) => !k.onSale).map((k) => k.label);
  return [p.productType === 'lesson' ? '' : p.availableSizes.join(', '), c ? `${on} of ${plural(c, 'colour')}` : '', kids.length ? `${kids.join(', ')} not on sale yet` : ''].filter(Boolean).join(' · ');
};
function row(p) {
  const s = p.state; const n = notes.get(p.id); const b = busy.has(p.id); const problems = S.why(s);
  const dead = s.visibility === 'deleted';
  return `<li class="pl-row${p.isAvailable ? '' : ' is-hidden'}${b ? ' is-busy' : ''}" data-id="${esc(p.id)}">
    <label class="pl-pick"><input type="checkbox" data-pick ${picked.has(p.id) ? 'checked' : ''} ${p.kreatorId || dead ? 'disabled' : ''} aria-label="Select ${esc(p.title)}"></label>
    ${S.thumb(p)}
    <div class="pl-main"><a class="pl-name" href="${esc(K.hrefFor('product', {}, p.id))}">${esc(p.title || 'No name')}</a>
      <small>${esc([K.typeName(p.productType), choices(p), p.kreatorId ? `sold by ${p.storeName || 'a Kreator'}` : ''].filter(Boolean).join(' · '))}</small>
      <small class="pl-id">${esc(p.id)}</small>
      ${problems.length ? `<small class="pl-why">${esc(problems.join('. '))}</small>` : ''}</div>
    <div class="pl-state">${S.pill(s)}<b>${money(s.priceCents)}</b><small>${sold ? `${count(units(p))} sold, 30 days` : soldErr ? 'sales unavailable' : '…'}</small><small>${p.updatedAt ? `changed ${esc(K.when(p.updatedAt))}` : ''}</small></div>
    <div class="pl-acts">
      ${dead ? '' : `<button type="button" class="sk-btn" data-write data-act="${p.isAvailable ? 'hide' : 'show'}" ${b ? 'disabled' : ''}>${p.isAvailable ? 'Hide' : 'Show'}</button>
      ${p.productType === 'lesson' ? '' : `<button type="button" class="sk-btn" data-write data-act="${p.soldOut ? 'inStock' : 'soldOut'}" ${b ? 'disabled' : ''}>${p.soldOut ? 'Back in stock' : 'Sold out'}</button>`}`}
      <a class="sk-btn" href="${esc(K.hrefFor('product', {}, p.id))}">Edit</a>
      ${s.listed ? `<a class="sk-link" href="${esc(S.storeUrl(p))}" target="_blank" rel="noopener">View on store</a>` : `<a class="sk-link" href="${esc(K.hrefFor('product', { tab: 'preview' }, p.id))}">Preview</a>`}
      <a class="sk-link" href="${esc(K.hrefFor('store-analytics', { product: p.id, scope: p.kreatorId ? 'all' : '' }))}">Performance</a>
    </div>
    ${b || n ? `<div class="pl-note is-${b ? 'busy' : n.kind}" role="${n?.kind === 'error' ? 'alert' : 'status'}"><span>${esc(b ? 'Saving…' : n.text)}</span>${!b && n.undo ? `<button type="button" class="sk-btn" data-write data-act="${n.undo}" data-undo>Undo</button>` : ''}${!b && n.reload ? '<button type="button" class="sk-btn" data-reload-row>Show the saved version</button>' : ''}</div>` : ''}
  </li>`;
}

function redraw(id) {
  const el = root.querySelector(`.pl-row[data-id="${CSS.escape(id)}"]`); const p = find(id);
  if (!el || !p) return;
  const was = el.contains(document.activeElement) ? document.activeElement.dataset.act || document.activeElement.className : null;
  el.replaceWith(K.h(row(p)));
  if (was !== null) { const now = root.querySelector(`.pl-row[data-id="${CSS.escape(id)}"]`); (now.querySelector('[data-undo]') || now.querySelector('[data-act]:not(:disabled)') || now.querySelector('.pl-name'))?.focus({ preventScroll: true }); }
}
function draw() {
  const el = root.querySelector('#pl-list'); if (!el) return;
  root.querySelector('#pl-fresh').textContent = readAt ? `Updated ${K.clock(readAt)}` : '';
  if (!all) { el.innerHTML = err ? K.notice('error', `Products could not be read. ${err}`, true) : K.skeleton('Reading the catalogue…'); return; }
  const list = order.slice(0, shown).map(find).filter(Boolean);
  const active = Object.keys(DEF).filter((k) => !['scope', 'sort'].includes(k) && f[k]);
  el.innerHTML = `${err ? K.notice('warn', `Could not refresh: ${err} Showing ${K.clock(readAt)}.`, true) : ''}
    <p class="sk-take" role="status">${order.length ? `${plural(order.length, 'product')}${order.length > list.length ? `, showing ${list.length}` : ''}` : f.q ? `Nothing matches “${esc(f.q)}” ${active.length > 1 ? 'with these filters' : `in ${esc(K.scopeName(f.scope))}`}.` : 'Nothing matches these filters.'} ${active.length ? '<button type="button" class="sk-link" data-clear>Clear search and filters</button>' : ''}</p>
    <ul class="pl-list">${list.map(row).join('')}</ul>
    ${order.length > list.length ? `<button type="button" class="sk-btn" data-more>Show ${Math.min(PAGE, order.length - list.length)} more</button>` : ''}`;
}

function drawBulk() {
  const el = root.querySelector('#pl-bulk'); if (!el) return;
  if (!picked.size && !plan) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  if (!plan) {
    const view = new Set(order.slice(0, shown)); const away = [...picked.keys()].filter((id) => !view.has(id)).length;
    el.innerHTML = `<strong>${plural(picked.size, 'product')} selected</strong>${away ? `<span>${away} not in the list you are looking at</span>` : ''}
      <span class="pl-bulk-acts">${Object.entries(BULK).map(([k, t]) => `<button type="button" class="sk-btn" data-write data-bulk="${k}">${t}</button>`).join('')}<button type="button" class="sk-btn is-quiet" data-bulk-clear>Clear</button></span>`;
    return;
  }
  const field = Object.keys(ACTIONS[plan.action].patch)[0]; const to = ACTIONS[plan.action].patch[field];
  const word = (v) => (field === 'isAvailable' ? (v ? 'Shown' : 'Hidden') : v ? 'Sold out' : 'In stock');
  const view = new Set(order.slice(0, shown));
  const res = plan.results ? new Map(plan.results.map((r) => [r.id, r])) : null;
  const rows = plan.items.map((p) => { const r = res?.get(p.id); return `<li><strong>${esc(p.title)}</strong> <small>${esc(p.id)}${view.has(p.id) ? '' : ' · not in view'}</small><span>${r ? (r.ok ? (r.unchanged ? 'Already so' : `Done: ${word(to)}`) : `Not changed: ${esc(r.error)}`) : p[field] === to ? `Already ${word(to).toLowerCase()}` : `${word(p[field])} → ${word(to)}`}</span></li>`; }).join('');
  const failed = plan.results?.filter((r) => !r.ok) || [];
  el.innerHTML = `<div class="pl-plan"><h2 id="pl-plan-h" tabindex="-1">${plan.results ? `${plan.results.filter((r) => r.ok && !r.unchanged).length} changed, ${failed.length} not` : `${BULK[plan.action]}: ${plural(plan.items.length, 'product')}`}</h2>
    ${plan.error ? K.notice('error', plan.error) : ''}<ul>${rows}</ul><span class="pl-bulk-acts">${plan.results
    ? `${failed.length ? `<button type="button" class="sk-btn is-main" data-write data-bulk-retry>Try the ${failed.length} again</button>` : ''}<button type="button" class="sk-btn" data-bulk-done>Close</button>`
    : `<button type="button" class="sk-btn is-main" data-write data-bulk-go ${plan.busy ? 'disabled' : ''}>${plan.busy ? 'Saving…' : `${BULK[plan.action]} ${plan.items.length}`}</button><button type="button" class="sk-btn" data-bulk-done ${plan.busy ? 'disabled' : ''}>Cancel</button>`}</span></div>`;
}

const put = (p) => { const i = all.findIndex((x) => x.id === p.id); if (i >= 0) all[i] = p; if (picked.has(p.id)) picked.set(p.id, p); };

async function act(id, name, undoing) {
  if (busy.has(id)) return;
  const p = find(id); const a = ACTIONS[name];
  busy.add(id); kept.add(id); notes.delete(id); redraw(id);
  try {
    const now = await S.savePatch(p, a.patch);
    put(now);
    const still = name === 'show' && now.soldOut ? ' It is still marked sold out.' : '';
    notes.set(id, { kind: 'ok', text: `${undoing ? 'Undone. ' : ''}${a.done}, saved.${still} Checking the store…`, undo: undoing ? null : a.undo });
    K.announce(`${now.title}: ${a.done}, saved`);
    busy.delete(id); redraw(id);
    let line;
    try { line = (await S.verify(id)).text; } catch (_) { line = 'The store could not be checked just now.'; }
    const n = notes.get(id);
    if (n && n.kind === 'ok' && !busy.has(id)) { n.text = `${undoing ? 'Undone. ' : ''}${a.done}, saved.${still} ${line}`; redraw(id); }
  } catch (e) {
    busy.delete(id);
    if (e.product) put(e.product);
    notes.set(id, { kind: 'error', text: e.code === 'CONFLICT' ? 'Not saved: someone else changed this since you opened the page.' : `Not saved. ${e.message}`, reload: e.code === 'CONFLICT' });
    redraw(id);
  }
}

async function bulkGo(items) {
  plan.busy = true; plan.error = null; drawBulk();
  const before = plan.results || [];
  try {
    const r = await K.call('/admin/products/bulk', { method: 'POST', timeout: 120000, body: { action: plan.action, items: items.map((p) => ({ id: p.id, revision: p.revision })) } });
    plan.results = [...before.filter((x) => !items.some((p) => p.id === x.id)), ...r.results];
    r.results.forEach((x) => { if (x.product) { put(x.product); kept.add(x.id); } if (x.ok) picked.delete(x.id); });
  } catch (e) {
    if (e.uncertain) { await load(true); plan.items = plan.items.map((p) => find(p.id) || p); plan.error = 'No answer arrived. The list was read again: each line shows what is saved now.'; } else plan.error = `Nothing was changed. ${e.message}`;
  }
  plan.busy = false; draw(); drawBulk(); root.querySelector('#pl-plan-h')?.focus();
}

async function load(quiet) {
  const mine = ++seq;
  if (!quiet && !all) draw();
  const list = K.call('/admin/products').then((r) => { if (mine !== seq) return; all = r.products; readAt = r.generatedAt || new Date().toISOString(); err = null; types = r.productTypes; }, (e) => { if (mine === seq) err = e.message; });
  const sales = K.call('/admin/store/report?range=30d&scope=all&kind=all').then((r) => { if (mine !== seq) return; sold = new Map(r.products.map((p) => [p.productId, p.units])); soldErr = false; }, () => { if (mine === seq) soldErr = !sold; });
  await list; if (mine !== seq) return;
  if (busy.size) { await sales; return; }               // never redraw over a save in progress
  if (!notes.size && !picked.size) reorder(); else order = [...order.filter((id) => all.some((p) => p.id === id)), ...all.filter((p) => matches(p) && !order.includes(p.id)).map((p) => p.id)];
  drawFilters(); draw(); drawBulk();
  await sales; if (mine !== seq || busy.size) return;
  if (f.sort === 'sales' && !notes.size && !picked.size) reorder();
  const y = window.scrollY; draw(); window.scrollTo(0, y);
}
let types = [];

const opt = (v, t, now) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(t)}</option>`;
function drawFilters() {
  const el = root.querySelector('#pl-filters'); if (!el || el.contains(document.activeElement)) return;
  const pick = (name, label, options) => `<label class="sk-pick"><span>${label}</span><select data-k="${name}">${options.map(([v, t]) => opt(v, t, f[name])).join('')}</select></label>`;
  el.innerHTML = `${pick('scope', 'Whose', [['house', 'Kaayko catalog'], ['kreators', 'Kreator listings'], ['mine', 'My seller account'], ['all', 'All store']])}
    ${pick('type', 'Type', [['', 'All types'], ...types.map((t) => [typeof t === 'string' ? t : t.key, K.typeName(typeof t === 'string' ? t : t.key)]), ['_none', 'No type']])}
    ${pick('visibility', 'On the store', [['', 'Any'], ...Object.entries(VISIBLE).map(([k, v]) => [k, v[0]])])}
    ${pick('stock', 'Stock', [['', 'Any'], ['in', 'In stock'], ['out', 'Sold out']])}
    ${pick('problem', 'Needs fixing', [['', 'Any'], ...Object.entries(PROBLEMS).map(([k, v]) => [k, v[0]])])}
    ${pick('sort', 'Order', Object.entries(SORTS).map(([k, v]) => [k, v[0]]))}`;
}
function apply(next, { push = true } = {}) {
  f = { ...f, ...next }; shown = PAGE; notes.clear(); kept.clear();
  router.setQuery(Object.fromEntries(Object.entries(f).filter(([k, v]) => v && v !== DEF[k])), { push });
  reorder(); draw(); drawBulk();
}

function newForm() {
  const el = root.querySelector('#pl-new');
  el.hidden = false;
  el.innerHTML = `<form class="sk-card"><header><h2>New product</h2></header><div class="sk-picks"><label class="sk-pick"><span>Name</span><input class="pl-input" name="title" required maxlength="120" autocomplete="off"></label><label class="sk-pick"><span>Type</span><select name="type">${types.map((t) => (typeof t === 'string' ? t : t.key)).filter((t) => !['lesson', 'sticker'].includes(t)).map((t) => opt(t, K.typeName(t), 'tshirt')).join('')}</select></label></div><p class="sk-def">It starts hidden. Add photos, then show it.</p><div id="pl-new-err"></div><button type="submit" class="sk-btn is-main" data-write>Create</button> <button type="button" class="sk-btn" data-new-cancel>Cancel</button></form>`;
  el.querySelector('input').focus();
}

function onClick(e) {
  const t = (s) => e.target.closest(s);
  const r = t('.pl-row'); const a = t('[data-act]');
  if (a && r) { act(r.dataset.id, a.dataset.act, a.hasAttribute('data-undo')); return; }
  if (t('[data-reload-row]')) { const id = r.dataset.id; K.call(S.pathOf(id)).then((x) => { put(x.product); notes.delete(id); redraw(id); }, (x) => { notes.set(id, { kind: 'error', text: x.message }); redraw(id); }); return; }
  if (t('[data-more]')) { const n = shown; shown += PAGE; draw(); root.querySelectorAll('.pl-row')[n]?.querySelector('.pl-name')?.focus({ preventScroll: true }); return; }
  if (t('[data-clear]')) { root.querySelector('#pl-q').value = ''; apply({ ...DEF, scope: f.scope, sort: f.sort }); drawFilters(); return; }
  if (t('[data-retry]') || t('#pl-refresh')) { K.announce('Refreshing'); load(); return; }
  if (t('#pl-add')) { newForm(); return; }
  if (t('[data-new-cancel]')) { root.querySelector('#pl-new').hidden = true; root.querySelector('#pl-add').focus(); return; }
  const b = t('[data-bulk]');
  if (b) { plan = { action: b.dataset.bulk, items: [...picked.keys()].map((id) => find(id) || picked.get(id)), results: null }; drawBulk(); root.querySelector('#pl-plan-h').focus(); return; }
  if (t('[data-bulk-go]')) { bulkGo(plan.items); return; }
  if (t('[data-bulk-retry]')) { const bad = new Set(plan.results.filter((x) => !x.ok).map((x) => x.id)); load(true).then(() => bulkGo(plan.items.filter((p) => bad.has(p.id)).map((p) => find(p.id) || p))); return; }
  if (t('[data-bulk-done]')) { plan = null; drawBulk(); return; }
  if (t('[data-bulk-clear]')) { picked.clear(); draw(); drawBulk(); }
}

export async function init(STATE) {
  const next = { ...DEF, ...Object.fromEntries(Object.entries(STATE.routeQuery).filter(([k]) => k in DEF)) };
  const same = JSON.stringify(next) === JSON.stringify(f);
  f = next;
  if (!same) { shown = PAGE; }
  notes.clear(); kept.clear(); plan = null;
  if (!root) {
    root = document.getElementById('products-view');
    S.watchPhotos(root);
    root.addEventListener('click', onClick);
    root.addEventListener('change', (e) => {
      const s = e.target.closest('select[data-k]'); if (s) { apply({ [s.dataset.k]: s.value }); return; }
      if (e.target.matches('[data-pick]')) { const p = find(e.target.closest('.pl-row').dataset.id); if (e.target.checked) picked.set(p.id, p); else picked.delete(p.id); drawBulk(); }
    });
    root.addEventListener('input', (e) => { if (e.target.id !== 'pl-q') return; clearTimeout(typing); typing = setTimeout(() => apply({ q: e.target.value.trim() }, { push: false }), 120); });
    root.addEventListener('submit', async (e) => {
      e.preventDefault(); const form = e.target; const btn = form.querySelector('[type=submit]'); if (btn.disabled) return;
      btn.disabled = true;
      try { const r = await K.call('/admin/products/new', { method: 'POST', body: { title: form.elements.title.value, productType: form.elements.type.value } }); router.navigate('product', r.id); } catch (x) {
        form.querySelector('#pl-new-err').innerHTML = K.notice('error', x.uncertain ? `${x.message} Search for “${form.elements.title.value}” before creating it again.` : x.message); btn.disabled = false;
      }
    });
  }
  root.innerHTML = `<div class="sk"><div class="sk-head"><h1>Products</h1><div class="sk-fresh"><span id="pl-fresh"></span><button type="button" class="sk-btn" id="pl-refresh">Refresh</button><button type="button" class="sk-btn is-main" id="pl-add" data-write>New product</button></div></div>
    <div id="pl-new" hidden></div>
    <label class="pl-search"><span class="sr-only">Find a product</span><input type="search" id="pl-q" class="pl-input" placeholder="Name, ID, tag or theme" value="${esc(f.q)}" autocomplete="off" spellcheck="false"></label>
    <details class="pl-more"${window.innerWidth > 720 || ['type', 'visibility', 'stock', 'problem'].some((k) => f[k]) ? ' open' : ''}><summary>Filters and order</summary><div class="sk-picks" id="pl-filters"></div></details>
    <div id="pl-list"></div><div id="pl-bulk" class="pl-bulk" hidden></div></div>`;
  if (all) reorder();
  drawFilters(); draw(); drawBulk(); leave(); stop = K.keepFresh(() => { if (!busy.size && !plan) load(true); }, 60000);
  await load();
}
export function leave() { if (stop) stop(); stop = null; }
