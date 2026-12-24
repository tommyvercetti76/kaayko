/**
 * One product: details, photos, how the page will look, how it sells, what changed.
 * Nothing typed here reaches a shopper until Publish, and Publish shows every old → new first.
 */
import * as K from '../../js/store-kit.js';
import * as R from '../../js/store-report.js';
import * as S from './shared.js';
import * as router from '../../js/router.js';
import { satireFor } from '/js/store-satire.js';
import { askYes } from '../../js/ask.js';
const { esc, money, plural } = K;

const TABS = { details: 'Details', media: 'Variants and photos', preview: 'Store preview', performance: 'Performance', history: 'History' };
const NAMES = { title: 'Name', description: 'One line', actualPrice: 'Price', productType: 'Type', category: 'Category', theme: 'Theme', tags: 'Tags', storyCopy: 'Story', fileRows: 'Story facts', availableSizes: 'Sizes', availableColors: 'Colours on sale', isAvailable: 'On the store', soldOut: 'Stock', imgSrc: 'Photos', previewSrc: 'Small photos', colorOptions: 'Colour photos', photos: 'Photos', taxCode: 'Tax code' };
const VIEWS = { men: 'Unisex', women: 'Women’s', youth: 'Youth', toddler: 'Toddler', bib: 'Bib' };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

let root = null; let id = null; let tab = 'details'; let seq = 0;
let d = null; let err = null;        // d: { product, draft, links, type, types, neverShown }
let edits = {}; let base = {};       // changed fields only, and what each held when it was first touched
let media = null; let openRev = null; let draftVersion = null;
let usual = null; let hist = null; let rep = null; let note = null; let bad = {}; let review = false; let clash = null; let saving = false; let uploads = 0;
let restoring = null; let phone = true; let metric = { trend: 'units', sellers: 'units' }; const f = () => K.readFilter({ range: '90d', scope: 'all', kind: 'all', product: id });

const p = () => d.product;
const val = (k) => (k in edits ? edits[k] : p()[k]);
const dirty = () => Object.keys(edits).length > 0 || Boolean(media);
const show = (k, v) => {
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return k === 'storyCopy' || k === 'fileRows' ? 'the usual one' : 'empty';
  if (k === 'isAvailable') return v ? 'shown' : 'hidden';
  if (k === 'soldOut') return v ? 'sold out' : 'in stock';
  if (k === 'actualPrice') return money(Math.round(v * 100));
  if (k === 'productType') return K.typeName(v);
  if (k === 'imgSrc' || k === 'previewSrc') return plural(v.length, 'photo');
  if (k === 'colorOptions') return v.map((c) => c.name).join(', ');
  if (k === 'fileRows') return v.map((r) => `${r.label}: ${r.value}`).join('; ');
  return Array.isArray(v) ? v.join(', ') : String(v);
};
function set(k, v) {
  if (!(k in base)) { base[k] = p()[k]; if (!openRev) openRev = p().revision; }
  if (same(v, p()[k])) { delete edits[k]; delete base[k]; } else edits[k] = v;
  if (bad[k]) { const el = root.querySelector(`[data-field="${k}"]`); el?.classList.remove('is-bad'); el?.querySelector('.pe-bad')?.remove(); }   // corrected: the complaint goes, the cursor stays
  delete bad[k]; review = false; bar();
}
function photosNow() {
  return media || { photos: p().imgSrc.map((url, i) => ({ url, preview: p().previewSrc.length === p().imgSrc.length ? p().previewSrc[i] : url })), colors: (p().colorOptions || []).map((c) => ({ name: c.name, hex: c.hex, ...Object.fromEntries(Object.keys(VIEWS).filter((v) => v in c).map((v) => [v, Number.isInteger(c[v]) ? p().imgSrc[c[v]] ?? null : null])) })) };
}
function touchMedia(fn) {
  const m = structuredClone(photosNow()); fn(m);
  if (!openRev) openRev = p().revision;
  media = m; const now = m; media = null; const saved = photosNow(); media = same(now, saved) ? null : now;
  delete bad.photos; review = false; body(); bar();
}
const mediaBody = () => (media ? { photos: media.photos.map(({ url, preview }) => ({ url, ...(preview ? { preview } : {}) })), colors: media.colors.map(({ hex, ...c }) => c) } : null);   // eslint-disable-line no-unused-vars

// ── Tabs ─────────────────────────────────────────────────────────────────────

const field = (k, label, input, help = '') => `<div class="pe-field${bad[k] ? ' is-bad' : ''}" data-field="${k}"><label for="pe-${k}">${label}</label>${input}${bad[k] ? `<small class="pe-bad" role="alert">${esc(bad[k])}</small>` : ''}${help ? `<small>${help}</small>` : ''}</div>`;
const input = (k, v, extra = '') => `<input class="pl-input" id="pe-${k}" data-in="${k}" value="${esc(v)}" ${extra}>`;

function details() {
  const x = p(); const type = val('productType'); const rows = val('fileRows'); const story = val('storyCopy');
  const kids = x.state.kidsCuts.filter((c) => !c.onSale).map((c) => c.label);
  const fallback = x.actualPrice === null && d.type ? `No price of its own. Checkout charges ${money(d.type.priceCents)}, the usual ${esc(d.type.singular)} price.` : '';
  return `${field('title', 'Name', input('title', val('title'), 'maxlength="120"'), 'Past orders keep the name they were bought under.')}
    ${field('actualPrice', 'Price in US dollars', input('actualPrice', val('actualPrice') ?? '', 'inputmode="decimal"'), `${fallback} ${kids.length ? `${esc(kids.join(', '))}: not on sale until ${kids.length > 1 ? 'their' : 'its'} sizes and price are set.` : ''}`)}
    ${field('description', 'One line under the name', input('description', val('description'), 'maxlength="300"'))}
    ${x.productType === 'lesson' ? '' : field('productType', 'Type', `<select class="pl-input" id="pe-productType" data-in="productType">${[...new Map([[type, K.typeName(type)], ...d.types.map((t) => [t.key, K.typeName(t.key)])])].map(([v, t]) => `<option value="${esc(v)}"${v === type ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`, type !== x.productType ? 'Check the sizes too: they do not change by themselves.' : '')}
    ${field('theme', 'Theme', input('theme', val('theme'), 'maxlength="40"'))}
    ${field('tags', 'Tags', input('tags', val('tags').join(', ')), 'Separate with commas.')}
    ${field('storyCopy', 'What inspired this piece', `<textarea class="pl-input" id="pe-storyCopy" data-in="storyCopy" maxlength="600">${esc(story)}</textarea>`, `${story ? '<button type="button" class="sk-link" data-usual="storyCopy">Use the usual story</button>' : usual ? `Empty, so the page says: “${esc(usual.story)}”` : ''}`)}
    <div class="pe-field${bad.fileRows ? ' is-bad' : ''}" data-field="fileRows"><span class="pe-label">Facts under the story</span>
      ${rows.map((r, i) => `<div class="pe-row"><input class="pl-input" data-row="${i}" data-part="label" value="${esc(r.label)}" maxlength="40" aria-label="Fact ${i + 1} name"><input class="pl-input" data-row="${i}" data-part="value" value="${esc(r.value)}" maxlength="80" aria-label="Fact ${i + 1}"><button type="button" class="sk-btn" data-row-out="${i}" aria-label="Remove fact ${i + 1}">✕</button></div>`).join('')}
      ${bad.fileRows ? `<small class="pe-bad" role="alert">${esc(bad.fileRows)}</small>` : ''}
      <div class="pe-line">${rows.length < 4 ? '<button type="button" class="sk-btn" data-row-in>Add a fact</button>' : ''}${rows.length ? '<button type="button" class="sk-link" data-usual="fileRows">Use the usual facts</button>' : usual?.rows.length ? '<button type="button" class="sk-link" data-rows-copy>Start from the usual facts</button>' : ''}</div>
      ${!rows.length && usual ? `<small>Empty, so the page shows: ${esc(usual.rows.map(([a, b]) => `${a}: ${b}`).join('; ') || 'none')}</small>` : ''}</div>`;
}

function mediaTab() {
  const x = p(); const m = photosNow(); const on = val('availableColors'); const locked = Boolean(x.kreatorId);
  const what = { magnet: 'Shapes', mug: 'Volume', bottle: 'Volume' }[x.productType] || 'Sizes';
  const uses = (url) => m.colors.flatMap((c) => Object.keys(VIEWS).filter((v) => c[v] === url).map((v) => `${c.name}, ${VIEWS[v]}`));
  const cuts = Object.keys(VIEWS).filter((v) => ['men', 'women'].includes(v) || m.colors.some((c) => c[v]));
  const shapes = x.productType === 'magnet' && x.availableSizes.length > 1 ? x.availableSizes : [];
  return `${x.productType === 'lesson' ? '' : field('availableSizes', what, input('availableSizes', val('availableSizes').join(', ')), 'Separate with commas. Checkout sells only these.')}
    ${m.colors.length ? `<div class="pe-field" data-field="availableColors"><span class="pe-label">Colours on sale</span><div class="pe-line">${m.colors.map((c) => `<label class="pe-check"><input type="checkbox" data-color="${esc(c.name)}" ${on.some((n) => n.toLowerCase() === c.name.toLowerCase()) ? 'checked' : ''}><span class="pe-swatch" style="background:${esc(c.hex)}"></span>${esc(c.name)}</label>`).join('')}</div>${bad.availableColors ? `<small class="pe-bad" role="alert">${esc(bad.availableColors)}</small>` : ''}<small>An unticked colour and its photos leave the store.</small></div>` : ''}
    ${x.state.kidsCuts.some((c) => !c.onSale) ? K.notice('info', `${x.state.kidsCuts.filter((c) => !c.onSale).map((c) => c.label).join(', ')} photos show as “not on sale yet”. Nobody can order them.`) : ''}
    <div class="pe-field" style="max-width:none" data-field="photos"><span class="pe-label">Photos</span>${bad.photos ? `<small class="pe-bad" role="alert">${esc(bad.photos)}</small>` : ''}
      ${locked ? K.notice('info', 'The seller manages these photos.') : ''}${uploads ? K.notice('info', `Uploading ${plural(uploads, 'photo')}…`) : ''}
      ${m.photos.length ? '' : '<p class="sk-empty">No photos yet.</p>'}
      <ul class="pe-photos">${m.photos.map((ph, i) => `<li><span class="pl-thumb"><img src="${esc(ph.preview || ph.url)}" alt="Photo ${i + 1}" loading="lazy"></span><small>${i + 1}${i === 0 ? ', the cover' : ''}${shapes[i] ? `, ${esc(shapes[i])}` : ''}${uses(ph.url).length ? ` · ${esc(uses(ph.url).join('; '))}` : m.colors.length ? ' · every colour' : ''}</small>
        ${locked ? '' : `<div class="pe-line"><button type="button" class="sk-btn" data-move="${i}" data-by="-1" aria-label="Move photo ${i + 1} earlier" ${i ? '' : 'disabled'}>←</button><button type="button" class="sk-btn" data-move="${i}" data-by="1" aria-label="Move photo ${i + 1} later" ${i < m.photos.length - 1 ? '' : 'disabled'}>→</button><button type="button" class="sk-btn" data-write data-replace="${i}">Replace</button><button type="button" class="sk-btn" data-photo-out="${i}" aria-label="Remove photo ${i + 1}">✕</button></div>`}</li>`).join('')}</ul>
      ${locked ? '' : '<p style="margin-top:12px"><button type="button" class="sk-btn" data-write data-add-photo>Add photos</button> <small>JPEG, PNG or WebP, up to 15 MB. Kept exactly as you send them.</small></p>'}</div>
    ${m.colors.length && !locked ? `<div class="sk-table-wrap" tabindex="0" role="region" aria-label="Photo for each colour"><table class="sk-table"><caption>Which photo each colour uses</caption><thead><tr><th scope="col">Colour</th>${cuts.map((v) => `<th scope="col">${VIEWS[v]}</th>`).join('')}</tr></thead><tbody>${m.colors.map((c, ci) => `<tr><th scope="row">${esc(c.name)}</th>${cuts.map((v) => `<td><select class="pl-input" data-slot="${ci}" data-view-key="${v}" aria-label="${esc(c.name)}, ${VIEWS[v]}"><option value="">none</option>${m.photos.map((ph, i) => `<option value="${i}"${ph.url === c[v] ? ' selected' : ''}>Photo ${i + 1}</option>`).join('')}</select></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}`;
}

function historyTab() {
  if (!hist) return K.skeleton('Reading the history…');
  if (hist.error) return K.notice('error', hist.error, true);
  const src = { publish: 'Published', restore: 'Put back', create: 'Created', duplicate: 'Copied from another product', uploader: 'Uploaded' };
  return `<p class="sk-def">${esc(hist.note)}</p>${hist.entries.length ? '' : '<p class="sk-empty">No changes recorded yet.</p>'}<ul class="sk-list">${hist.entries.map((e) => {
    const ch = Object.entries(e.changes); const can = ch.filter(([k]) => k !== 'taxCode');
    return `<li style="padding:12px 0"><strong>${esc(src[e.source] || (e.source.startsWith('bulk') ? 'Changed with others' : 'Changed'))}</strong> <small>${esc(K.when(e.at))} · ${esc(e.by)}${e.copiedFrom ? ` · from ${esc(e.copiedFrom)}` : ''}</small>
      ${ch.map(([k, c]) => `<div>${esc(NAMES[k] || k)}: ${esc(show(k, c.from))} → ${esc(show(k, c.to))}</div>`).join('')}
      ${restoring?.id === e.id ? `<fieldset class="sk-card" style="margin-top:10px"><legend>Put back</legend>${can.map(([k, c]) => `<label class="pe-check"><input type="checkbox" data-back="${k}" checked>${esc(NAMES[k] || k)}: now ${esc(show(k, p()[k]))}, will be ${esc(show(k, c.from))}</label><br>`).join('')}${restoring.error ? K.notice('error', restoring.error) : ''}<button type="button" class="sk-btn is-main" data-write data-restore-go ${saving ? 'disabled' : ''}>${saving ? 'Saving…' : 'Put these back'}</button> <button type="button" class="sk-btn" data-restore-no>Cancel</button></fieldset>` : can.length ? `<button type="button" class="sk-btn" data-write data-restore="${esc(e.id)}" ${dirty() ? 'disabled title="Publish or cancel your edits first"' : ''}>Put back…</button>` : ''}</li>`;
  }).join('')}</ul>`;
}

function performance() {
  const links = d.links === null ? K.notice('warn', 'This product’s links could not be read.', true) : d.links.length ? K.table('links', 'All time. Older prints carry no QR mark, so their scans count only as opens.', [{ key: 'code', label: 'Link', show: (l) => `<a href="${esc(K.hrefFor('link-detail', {}, l.code))}">${esc(l.shortUrl.replace('https://', ''))}</a>${l.enabled ? '' : ' (off)'}` }, { key: 'opens', label: 'Opens', num: true }, { key: 'scans', label: 'Of which QR scans', num: true }], d.links) : '<p class="sk-empty">No short link opens this product.</p>';
  const report = !rep ? K.skeleton('Adding up sales…') : rep.error ? K.notice('error', `Sales are unavailable. ${rep.error}`, true) : `${K.coverageNotes(rep)}<p class="sk-def">${esc(R.asOfText(rep))}</p>${R.sums(rep, f())}${R.trend(rep, f(), metric.trend)}`;
  return `<p><a class="sk-btn" href="${esc(K.hrefFor('store-analytics', { product: id, scope: p().kreatorId ? 'all' : '', range: '90d' }))}">Open the full report</a></p>${report}<section class="sk-card"><header><h2>Links to this product</h2></header>${links}</section>`;
}

const preview = () => `<div class="sk-seg" role="group" aria-label="Screen"><button type="button" data-phone="1" aria-pressed="${phone}">Phone</button><button type="button" data-phone="" aria-pressed="${!phone}">Computer</button></div>
  <p class="sk-def" id="pe-pv-note">The real product page, with ${dirty() ? 'your unpublished edits' : 'what is saved'}. Buttons that buy are off here.</p>
  <iframe class="pe-frame${phone ? ' is-phone' : ''}" id="pe-frame" title="Store preview" src="/product?preview=1"></iframe>`;
async function feedPreview() {
  const frame = root.querySelector('#pe-frame'); if (!frame) return;
  try {
    const r = await K.call(S.pathOf(id, '/preview'), { method: 'POST', body: { fields: edits, media: mediaBody() } });
    if (!frame.isConnected) return;
    frame.contentWindow.postMessage({ type: 'kaayko-preview', product: r.product }, location.origin);
    if (r.fieldErrors.length) root.querySelector('#pe-pv-note').innerHTML = `<span class="pe-bad" role="alert">Shown without these, which cannot be published: ${esc(r.fieldErrors.map((e) => `${NAMES[e.field] || e.field}: ${e.message}`).join('; '))}</span>`;
  } catch (e) { const n = root.querySelector('#pe-pv-note'); if (n) n.innerHTML = K.notice('error', `The preview is unavailable. ${e.message}`); }
}

// ── The frame around the tabs ────────────────────────────────────────────────

function head() {
  if (!d) return;                       // a check that finished after its page was reopened
  const x = p(); const el = root.querySelector('#pe-head');
  el.innerHTML = `<div class="pe-top">${S.thumb(x)}<div><h1 tabindex="-1">${esc(x.title)}</h1>${S.pill(x.state)} <small>${esc(x.id)}</small>${S.why(x.state).length ? `<p class="pl-why" style="color:#ffd08a">${esc(S.why(x.state).join('. '))}</p>` : ''}${d.neverShown ? '<p class="sk-def">Never shown yet.</p>' : ''}</div></div>
    ${x.deletedAt ? '' : `<div class="pe-line"><button type="button" class="sk-btn" data-write data-quick="isAvailable" ${saving ? 'disabled' : ''}>${x.isAvailable ? 'Hide' : 'Show'}</button>${x.productType === 'lesson' ? '' : `<button type="button" class="sk-btn" data-write data-quick="soldOut" ${saving ? 'disabled' : ''}>${x.soldOut ? 'Back in stock' : 'Sold out'}</button>`}${x.state.listed ? `<a class="sk-btn" href="${esc(S.storeUrl(x))}" target="_blank" rel="noopener">View on store</a>` : ''}${x.kreatorId ? '' : '<button type="button" class="sk-btn" data-copy-open>Copy this product</button>'}</div>`}
    <div id="pe-note" role="status">${note ? K.notice(note.kind, note.text) : ''}</div>`;
}
function tabs() { root.querySelector('#pe-tabs').innerHTML = Object.entries(TABS).map(([k, t]) => `<a href="${esc(K.hrefFor('product', { tab: k === 'details' ? '' : k }, id))}" data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join(''); }
function body() {
  const el = root.querySelector('#pe-body'); if (!el || !d) return;
  el.innerHTML = { details, media: mediaTab, preview, performance, history: historyTab }[tab]();
}
function bar() {
  const el = root.querySelector('#pe-bar'); if (!el || !d) return;
  const n = Object.keys(edits).filter((k) => k !== 'category').length + (media ? 1 : 0);
  el.hidden = !n && !clash;
  if (el.hidden) { el.innerHTML = ''; return; }
  const rows = Object.keys(edits).filter((k) => k !== 'category').map((k) => `<tr><th scope="row">${NAMES[k]}</th><td>${esc(show(k, p()[k]))}</td><td>${esc(show(k, edits[k]))}</td></tr>`).join('') + (media ? `<tr><th scope="row">Photos</th><td>${plural(p().imgSrc.length, 'photo')}</td><td>${plural(media.photos.length, 'photo')}, new order or choices</td></tr>` : '');
  const price = 'actualPrice' in edits;
  el.innerHTML = `${clash ? `<div class="sk-card" style="width:100%"><h2 tabindex="-1" id="pe-clash">Someone else changed this product</h2><p class="sk-def">Nothing of yours was lost or saved. Choose for each one.</p><div class="sk-table-wrap"><table class="sk-table"><thead><tr><th>What</th><th>When you opened it</th><th>Saved now</th><th>Yours</th><th>Keep</th></tr></thead><tbody>${clash.map((c, i) => `<tr><th scope="row">${esc(NAMES[c.field] || c.field)}</th><td>${esc(show(c.field, c.opened))}</td><td>${esc(show(c.field, c.saved))}</td><td>${esc(c.field in edits ? show(c.field, edits[c.field]) : 'your photos')}</td><td><select class="pl-input" data-clash="${i}"><option value="theirs">Saved now</option><option value="mine">Yours</option></select></td></tr>`).join('')}</tbody></table></div><button type="button" class="sk-btn is-main" data-clash-go>Continue</button></div>` : ''}
    ${review && !clash ? `<div class="sk-card" style="width:100%"><h2 id="pe-review" tabindex="-1">Check before publishing</h2><table class="sk-table"><thead><tr><th>What</th><th>Now</th><th>After</th></tr></thead><tbody>${rows}</tbody></table>${price ? '<p class="sk-def">The new price applies to new orders only. Orders already paid do not change.</p>' : ''}${p().isAvailable ? '<p class="sk-def">Shoppers see this at once.</p>' : ''}</div>` : ''}
    ${clash ? '' : `<span>${plural(n, 'unpublished change')}</span><button type="button" class="sk-btn" data-cancel ${saving ? 'disabled' : ''}>Cancel</button><button type="button" class="sk-btn" data-write data-draft ${saving || uploads ? 'disabled' : ''}>Save draft</button><button type="button" class="sk-btn is-main" data-write data-publish ${saving || uploads ? 'disabled' : ''}>${saving ? 'Saving…' : review ? 'Publish now' : 'Publish changes'}</button>`}`;
}
function all() { head(); tabs(); body(); bar(); }
function reset() { edits = {}; base = {}; media = null; openRev = null; bad = {}; review = false; clash = null; }
function say(kind, text) { note = { kind, text }; head(); K.announce(text); }

async function checkStore(prefix) {
  const mine = id;
  say('info', `${prefix} Checking the store…`);
  try { const v = await S.verify(mine); if (id === mine) say('info', `${prefix} ${v.text}`); } catch (_) { if (id === mine) say('warn', `${prefix} The store could not be checked just now.`); }
}

function failed(e) {
  if (e.product) d.product = e.product;
  if (e.code === 'CONFLICT') {
    d.product = e.data.product || d.product; clash = e.data.conflicts || []; review = false;
    if (!clash.length) { clash = null; openRev = p().revision; say('error', 'Not saved: this product changed meanwhile. Your edits are still here. Check them and publish again.'); }
    all(); root.querySelector('#pe-clash')?.focus(); return;
  }
  (e.data?.fieldErrors || []).forEach((x) => { bad[x.field in NAMES ? x.field : 'photos'] = x.message; });
  const first = Object.keys(bad)[0]; review = false;
  if (first) { tab = ['photos', 'availableSizes', 'availableColors'].includes(first) ? 'media' : 'details'; router.setQuery({ tab: tab === 'details' ? '' : tab }); }
  note = { kind: 'error', text: `Not saved. ${e.message} Your edits are still here.` };
  all(); if (first) root.querySelector(`[data-field="${first}"] .pl-input`)?.focus();
}
async function publish() {
  saving = true; note = null; bar(); head();
  const sent = { ...edits };
  try {
    const now = await S.settle(p(), media ? { ...sent, __photos: 1 } : sent, () => K.call(S.pathOf(id, '/publish'), { method: 'POST', timeout: 30000, body: { fields: sent, _revision: openRev || p().revision, _base: base, media: mediaBody() } }));
    saving = false; d.product = now; d.draft = null; draftVersion = null; reset(); hist = null; rep = null; all();
    await loadUsual(); body(); if (tab === 'history') loadHistory();
    if (tab === 'preview') { /* the frame asks for its product again when it loads */ }
    await checkStore('Published.');
  } catch (e) { saving = false; failed(e); }
}
async function saveDraft() {
  saving = true; bar();
  try {
    const r = await K.call(S.pathOf(id, '/draft'), { method: 'PUT', body: { fields: edits, base, media, revision: openRev || p().revision, draftVersion } });
    draftVersion = r.version; saving = false; bar(); say('info', `Draft saved ${K.clock(r.savedAt)}. Shoppers see no change.`);
  } catch (e) {
    saving = false; bar();
    if (e.code === 'DRAFT_CONFLICT') { draftVersion = e.data.draft.version; say('error', `${e.message} Save again to replace it with yours.`); } else say('error', `Draft not saved. ${e.message} Your edits are still on this page.`);
  }
}
async function quick(k) {
  if (saving) return;
  saving = true; head();
  try { const now = await S.savePatch(p(), { [k]: !p()[k] }); d.product = now; if (now.isAvailable) d.neverShown = false; hist = null; saving = false; head(); await checkStore(`${k === 'isAvailable' ? (now.isAvailable ? 'Shown.' : 'Hidden.') : now.soldOut ? 'Marked sold out.' : 'Back in stock.'}`); } catch (e) { saving = false; if (e.product || e.data?.product) d.product = e.product || e.data.product; say('error', `Not saved. ${e.message}`); }
}

/** A small copy for the grid; the original goes up untouched beside it. */
async function small(file) {
  try {
    const img = await createImageBitmap(file); const k = Math.min(1, 900 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.86));
  } catch (_) { return null; }
}
function choose(at = null) {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: at === null });
  inp.addEventListener('change', () => upload([...inp.files], at)); inp.click();
}
async function upload(files, at) {
  const mine = id; const errs = [];
  uploads += files.length; body(); bar();
  for (const file of files) {
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('is over 15 MB');
      const form = new FormData(); form.append('photo', file, 'photo'); const s = await small(file); if (s) form.append('preview', s, 'preview.webp');
      const r = await K.call(S.pathOf(mine, '/media'), { method: 'POST', body: form, timeout: 120000 });
      if (id !== mine) return;
      touchMedia((m) => {
        if (at === null) { m.photos.push({ url: r.url, preview: r.preview }); return; }
        const old = m.photos[at].url; m.photos[at] = { url: r.url, preview: r.preview };
        m.colors.forEach((c) => Object.keys(VIEWS).forEach((v) => { if (c[v] === old) c[v] = r.url; }));
      });
    } catch (e) { errs.push(`${file.name}: ${e.message}`); } finally { uploads = Math.max(0, uploads - 1); }
  }
  if (id !== mine) return;
  if (errs.length) bad.photos = `Not uploaded. ${errs.join('; ')}`;
  body(); bar();
}

function copyForm() {
  root.querySelector('#pe-copy').innerHTML = `<form class="sk-card"><header><h2>Copy this product</h2></header><div class="pe-field"><label for="pe-cn">Name of the new product</label><input class="pl-input" id="pe-cn" required maxlength="120"></div><fieldset><legend class="pe-label">Bring along</legend>${[['description', 'One line'], ['actualPrice', 'Price'], ['theme', 'Theme'], ['tags', 'Tags'], ['storyCopy', 'Story'], ['fileRows', 'Facts'], ['availableSizes', 'Sizes'], ['photos', 'Photos and colours']].map(([k, t]) => `<label class="pe-check"><input type="checkbox" value="${k}" ${['actualPrice', 'theme', 'availableSizes'].includes(k) ? 'checked' : ''}>${t}</label>`).join('')}</fieldset><p class="sk-def">It starts hidden, with its own history, likes and sales.</p><div id="pe-copy-err"></div><button type="submit" class="sk-btn is-main" data-write>Create the copy</button> <button type="button" class="sk-btn" data-copy-no>Cancel</button></form>`;
  root.querySelector('#pe-cn').focus();
}

async function loadHistory() { const mine = id; try { const r = await K.call(S.pathOf(mine, '/history')); if (id === mine) hist = r; } catch (e) { if (id === mine) hist = { error: `The history is unavailable. ${e.message}` }; } if (tab === 'history') body(); }
async function loadReport() { const mine = id; try { const r = await K.call(`/admin/store/report?${K.apiQuery(f())}`); if (id === mine) rep = r; } catch (e) { if (id === mine) rep = { error: e.message }; } if (tab === 'performance') body(); }
async function loadUsual() { const mine = id; try { const r = await K.call(S.pathOf(mine, '/preview'), { method: 'POST', body: { fields: { storyCopy: '', fileRows: [] } } }); if (id === mine) usual = satireFor(r.product); } catch (_) { usual = null; } }
function enter() { if (tab === 'history' && !hist) loadHistory(); if (tab === 'performance' && !rep) loadReport(); }

function onClick(e) {
  const t = (s) => e.target.closest(s);
  const tb = t('[data-tab]');
  if (tb && !e.metaKey && !e.ctrlKey) { e.preventDefault(); tab = tb.dataset.tab; router.setQuery({ tab: tab === 'details' ? '' : tab }, { push: true }); tabs(); body(); enter(); root.querySelector(`[data-tab="${tab}"]`).focus(); return; }
  if (t('[data-retry]')) { hist = rep = null; if (d?.links === null || !d) load(); else { body(); enter(); } return; }
  if (!d) return;
  const q = t('[data-quick]'); if (q) { quick(q.dataset.quick); return; }
  const u = t('[data-usual]'); if (u) { set(u.dataset.usual, u.dataset.usual === 'fileRows' ? [] : ''); body(); return; }
  if (t('[data-row-in]')) { set('fileRows', [...val('fileRows'), { label: '', value: '' }]); body(); root.querySelector(`[data-row="${val('fileRows').length - 1}"]`)?.focus(); return; }
  if (t('[data-rows-copy]')) { set('fileRows', usual.rows.slice(0, 4).map(([label, value]) => ({ label, value }))); body(); return; }
  const ro = t('[data-row-out]'); if (ro) { set('fileRows', val('fileRows').filter((_, i) => i !== Number(ro.dataset.rowOut))); body(); return; }
  const mv = t('[data-move]'); if (mv) { const i = Number(mv.dataset.move); const j = i + Number(mv.dataset.by); touchMedia((m) => { [m.photos[i], m.photos[j]] = [m.photos[j], m.photos[i]]; }); root.querySelector(`[data-move="${j}"][data-by="${mv.dataset.by}"]`)?.focus(); return; }
  const out = t('[data-photo-out]'); if (out) { touchMedia((m) => { const [gone] = m.photos.splice(Number(out.dataset.photoOut), 1); m.colors.forEach((c) => Object.keys(VIEWS).forEach((v) => { if (c[v] === gone.url) c[v] = null; })); }); return; }
  const rp = t('[data-replace]'); if (rp) { choose(Number(rp.dataset.replace)); return; }
  if (t('[data-add-photo]')) { choose(); return; }
  const ph = t('[data-phone]'); if (ph) { phone = Boolean(ph.dataset.phone); body(); return; }
  if (t('[data-cancel]')) { askYes('Drop these changes?', { body: 'What is saved stays as it is.', ok: 'Drop changes', danger: true }).then((yes) => { if (!yes) return; const had = draftVersion; reset(); draftVersion = null; note = null; if (had) K.call(S.pathOf(id, '/draft'), { method: 'DELETE' }).catch(() => say('warn', 'Your edits are gone from this page, but the saved draft could not be removed.')); all(); }); return; }
  if (t('[data-draft]')) { saveDraft(); return; }
  if (t('[data-publish]')) { if (review) publish(); else { review = true; bar(); root.querySelector('#pe-review').focus(); } return; }
  if (t('[data-clash-go]')) {
    root.querySelectorAll('[data-clash]').forEach((s) => { const c = clash[s.dataset.clash]; const photo = ['imgSrc', 'previewSrc', 'colorOptions', 'photos'].includes(c.field); if (s.value === 'theirs') { if (photo) media = null; else delete edits[c.field]; } });
    base = Object.fromEntries(Object.keys(edits).map((k) => [k, p()[k]])); Object.keys(edits).forEach((k) => { if (same(edits[k], p()[k])) { delete edits[k]; delete base[k]; } });
    openRev = p().revision; clash = null; review = dirty(); note = null; all(); return;
  }
  const rs = t('[data-restore]'); if (rs) { restoring = { id: rs.dataset.restore }; body(); root.querySelector('[data-restore-go]').focus(); return; }
  if (t('[data-restore-no]')) { restoring = null; body(); return; }
  if (t('[data-restore-go]')) { restore(); return; }
  if (t('[data-copy-open]')) { copyForm(); return; }
  if (t('[data-copy-no]')) root.querySelector('#pe-copy').innerHTML = '';
}
async function restore() {
  const fields = [...root.querySelectorAll('[data-back]:checked')].map((x) => x.dataset.back);
  const entry = hist.entries.find((x) => x.id === restoring.id); const want = Object.fromEntries(fields.map((k) => [k, entry.changes[k].from]));
  saving = true; body();
  try { d.product = await S.settle(p(), want, () => K.call(S.pathOf(id, '/restore'), { method: 'POST', body: { entryId: restoring.id, fields, _revision: p().revision } })); restoring = null; saving = false; hist = null; body(); await loadHistory(); await checkStore('Put back.'); } catch (e) {
    saving = false; if (e.data?.product) d.product = e.data.product; restoring.error = `Not put back. ${e.message}`; head(); body();
  }
}

function onInput(e) {
  const k = e.target.dataset?.in;
  if (k) {
    const v = e.target.value;
    if (k === 'actualPrice') set(k, v.trim() === '' ? null : Number.isFinite(Number(v)) ? Number(v) : v);
    else if (k === 'productType') { set(k, v); set('category', d.types.find((t) => t.key === v)?.category || p().category); body(); } else set(k, ['tags', 'availableSizes'].includes(k) ? list(v) : v);
    return;
  }
  if (e.target.dataset?.row) { const rows = structuredClone(val('fileRows')); rows[e.target.dataset.row][e.target.dataset.part] = e.target.value; set('fileRows', rows); return; }
  if (e.target.dataset?.color) { const now = val('availableColors').filter((c) => c.toLowerCase() !== e.target.dataset.color.toLowerCase()); if (e.target.checked) now.push(e.target.dataset.color); const order = p().colorOptions.map((c) => c.name.toLowerCase()); set('availableColors', now.sort((a, b) => order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase()))); return; }
  if (e.target.dataset?.slot) touchMedia((m) => { m.colors[e.target.dataset.slot][e.target.dataset.viewKey] = e.target.value === '' ? null : m.photos[e.target.value].url; });
}

async function load() {
  const mine = ++seq; const want = id;
  try {
    const r = await K.call(S.pathOf(want)); if (mine !== seq) return;
    const first = !d; d = r; err = null;
    if (first && r.draft && !dirty()) {
      const dr = r.draft; edits = { ...dr.fields }; base = { ...dr.base }; media = dr.media || null; openRev = dr.revision; draftVersion = dr.version;
      if (dirty()) note = { kind: 'info', text: `Your draft from ${K.when(dr.updatedAt)}${dr.updatedBy ? ` (${dr.updatedBy})` : ''} is open. Shoppers do not see it.` };
    }
    // After Publish or a refresh, an edit that now matches what is saved is no longer one.
    Object.keys(edits).forEach((k) => { if (same(edits[k], p()[k])) { delete edits[k]; delete base[k]; } });
  } catch (e) { if (mine !== seq) return; err = e.message; }
  if (!d) { root.querySelector('#pe-head').innerHTML = K.notice('error', err === 'Product not found' ? 'No product has this address.' : `This product could not be read. ${err}`, true); return; }
  all(); enter(); await loadUsual(); if (mine === seq && tab === 'details' && !root.querySelector('#pe-body').contains(document.activeElement)) body();
}

const warn = (e) => { if (router.current().view === 'product' && (dirty() || uploads)) { e.preventDefault(); e.returnValue = ''; } };
export async function init(STATE) {
  const same2 = id === STATE.routeParam;
  tab = TABS[STATE.routeQuery.tab] ? STATE.routeQuery.tab : 'details';
  if (!root) {
    root = document.getElementById('product-view');
    S.watchPhotos(root);
    root.addEventListener('click', onClick); root.addEventListener('input', onInput);
    R.wireReport(root, { metric, rerender: body, reload: () => { rep = null; enter(); }, query: (x) => K.apiQuery(f(), { ...x, ...(rep?.version ? { version: rep.version, asOf: rep.asOf } : {}) }) });
    root.addEventListener('submit', async (e) => {
      e.preventDefault(); const form = e.target; const b = form.querySelector('[type=submit]'); if (b.disabled) return; b.disabled = true;
      const copy = [...form.querySelectorAll('input[type=checkbox]:checked')].map((x) => x.value);
      try { const r = await K.call('/admin/products/new', { method: 'POST', body: { title: form.querySelector('#pe-cn').value, productType: p().productType, from: id, copy } }); router.navigate('product', r.id); } catch (x) { b.disabled = false; form.querySelector('#pe-copy-err').innerHTML = K.notice('error', x.message); }
    });
    window.addEventListener('beforeunload', warn);
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.type === 'kaayko-preview-ready' && e.source === root.querySelector('#pe-frame')?.contentWindow) feedPreview(); });
  }
  router.setLeaveGuard({ unsaved: () => { const r = router.current(); return !(r.view === 'product' && r.param === id) && Boolean(dirty() || uploads); }, drop: reset, body: 'Your changes to this product are not published or saved as a draft. They will be lost.' });
  if (!same2 || !dirty()) { reset(); id = STATE.routeParam; d = null; hist = rep = usual = note = restoring = null; draftVersion = null; saving = false; uploads = 0; }
  root.innerHTML = `<div class="sk"><p><a class="sk-link" href="#/products" data-back-link>← Products</a></p><div id="pe-head">${K.skeleton('Reading the product…')}</div><div id="pe-copy"></div><nav class="sk-seg" id="pe-tabs" aria-label="Product" style="margin-bottom:16px"></nav><div id="pe-body"></div><div class="pe-bar" id="pe-bar" hidden></div></div>`;
  if (STATE.previousHash) { const a = root.querySelector('[data-back-link]'); a.href = STATE.previousHash; a.textContent = `← ${STATE.previousName}`; }
  if (d) all();
  await load();
}
export function leave() { /* edits stay in memory until another product is opened */ }
