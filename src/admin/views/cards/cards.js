/**
 * Cards — everything written on the Kaayko cards, front and back.
 *
 *   GET   /admin/cards        every card, hidden ones included, and the word on every back
 *   PATCH /admin/cards/:slug  only the fields that changed
 *   PATCH /admin/cards        the word on every back
 *   GET   /cards              what the site serves; read after a save to say if it arrived
 *
 * The picture is drawn by the module the site and the print sheet use, in the card's own
 * typeface, so words that do not fit are seen here and not on paper.
 */
import { apiFetch } from '../../js/config.js';
import { escapeHtml as esc, showSuccess, showError } from '../../js/utils.js';
import { askYes } from '../../js/ask.js';
import { setLeaveGuard } from '../../js/router.js';
import { front, back, wrap, backWrap, PRINT, SCREEN } from '../../../js/cards/render.js';
import { artUrl } from '../../../js/cards/art.js';

const TYPEFACE = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;1,400&display=swap';
const ART = { kaayko: 'Kaayko', paddlingout: 'Paddling Out', stories: 'Stories', forge: 'Forge', kortex: 'kaay.link', alumni: 'School' };
const FIELDS = [
  { key: 'name', label: 'Name', side: 'both', max: 'NAME' },
  { key: 'hook', label: 'Line under the name', side: 'front', max: 'HOOK' },
  { key: 'line', label: 'Sentence', side: 'back', max: 'LINE' },
  { key: 'fact0', label: 'First fact', side: 'back', max: 'FACT' },
  { key: 'fact1', label: 'Second fact', side: 'back', max: 'FACT' },
  { key: 'fact2', label: 'Third fact', side: 'back', max: 'FACT' },
  { key: 'url', label: 'Address the QR code opens', side: 'link', max: 'URL', type: 'url', hint: 'Cards already printed keep their old code.' },
  { key: 'host', label: 'Address as printed', side: 'link', max: 'HOST', hint: 'On the printed card only. The site leaves it off.' },
  { key: 'art', label: 'Animal', side: 'look' },
  { key: 'accent', label: 'Colour', side: 'look' }
];
const GROUPS = [['both', 'Both sides'], ['front', 'Front'], ['back', 'Back'], ['link', 'Link and QR code'], ['look', 'Look']];
const labelOf = (k) => FIELDS.find((f) => f.key === k)?.label || k;

let cards = [], brand = {}, limits = {}, art = [];
let open = null, edit = {}, bad = {}, busy = false, skin = 'site';
let said = null;                                   // { kind, text } for the open card's save line
let word = null, wordSaid = null;                  // the word on every back, while it is edited

const time = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const el = (s) => document.querySelector(`#cards-view ${s}`);
const flat = (c) => ({ ...c, fact0: c.facts?.[0] || '', fact1: c.facts?.[1] || '', fact2: c.facts?.[2] || '' });
const saved = () => flat(cards.find((c) => c.slug === open) || {});
const changed = () => (open ? Object.keys(edit).filter((k) => String(edit[k]) !== String(saved()[k] ?? '')) : []);
const wordChanged = () => word !== null && word !== (brand.label || '');
/** The open card as it reads with what is typed now. */
const drawn = (c) => { const m = c.slug === open ? { ...flat(c), ...edit } : flat(c); return { ...m, facts: [m.fact0, m.fact1, m.fact2].filter(Boolean) }; };

async function send(path, options) {
  let res;
  try { res = await apiFetch(path, options); } catch (_) { throw Object.assign(new Error('The connection dropped before Kortex heard back.'), { lost: true }); }
  if (!res) throw new Error('You are signed out. Sign in again.');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `The server refused it (${res.status}).`), { problems: body.problems });
  return body;
}

async function load() {
  el('#cv-list').innerHTML = '<p class="cv-empty">Reading the cards…</p>';
  try { const b = await send('/admin/cards'); cards = b.cards; brand = b.brand || {}; limits = b.limits || {}; art = b.art || []; } catch (err) {
    el('#cv-list').innerHTML = `<p class="cv-empty" role="alert">The cards could not be read. ${esc(err.message)}</p>`; return;
  }
  list(); backWord();
}

/* ── the picture ─────────────────────────────────────── */

function qrOf(url) { try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); return q; } catch (_) { return null; } }
function faces(c) {
  const s = skin === 'site' ? SCREEN : PRINT, shown = cards.filter((x) => x.live || x.slug === c.slug), artHref = artUrl(c);
  return [front(c, { qr: qrOf(c.url), artHref, skin: s }), back(c, { ...brand, label: word ?? brand.label }, { index: shown.findIndex((x) => x.slug === c.slug) + 1, total: shown.length, artHref, skin: s })];
}

/** Words that run off, in either version of the card. Measured in the real typeface, not guessed. */
function tooLong(c) {
  const out = [], box = document.createElement('div');
  box.className = 'cv-measure'; document.body.append(box);
  for (const [s, where] of [[SCREEN, 'on the site'], [PRINT, 'in print']]) {
    box.innerHTML = front(c, { skin: s }) + back(c, brand, { skin: s });
    const edge = [s === SCREEN ? 1010 : 980, s.backTextRight || 480], px = [s.type.name.size, s.type.backName.size];
    [...box.querySelectorAll('svg')].forEach((svg, i) => {
      const name = [...svg.querySelectorAll('text')].find((t) => t.textContent === c.name && parseFloat(getComputedStyle(t).fontSize) === px[i]);
      if (name) { const b = name.getBBox(); if (b.x + b.width > edge[i] + 1) out.push(`The name runs off the ${i ? 'back' : 'front'} ${where}.`); }
      if (i) svg.querySelectorAll('text').forEach((t) => { const f = [c.fact0, c.fact1, c.fact2].find((x) => x && t.textContent === x.toUpperCase()); if (f) { const b = t.getBBox(); if (b.x + b.width > edge[1] + 1) out.push(`“${f}” runs into the animal ${where}.`); } });
    });
    if (wrap(c.hook, s.type.hook.wrap, 9).length > 2) out.push(`The line under the name needs a third row ${where}, and its end is cut off.`);
    if (wrap(c.line || c.hook, backWrap(s.type.backLine.size, s.backTextRight || 480), 9).length > 3) out.push(`The sentence needs a fourth row ${where}, and its end is cut off.`);
  }
  box.remove();
  return [...new Set(out)];
}

let measuring = 0;
function picture() {
  const box = el('.cv-faces'); if (!box) return;
  const c = drawn(cards.find((x) => x.slug === open)), [f, b] = faces(c);
  box.innerHTML = `<figure>${f}<figcaption>Front</figcaption></figure><figure>${b}<figcaption>Back</figcaption></figure>`;
  const n = ++measuring;
  Promise.all(['300 86px "Cormorant Garamond"', 'italic 400 40px "Cormorant Garamond"'].map((x) => document.fonts.load(x))).catch(() => {}).then(() => {
    if (n !== measuring || !el('.cv-fit')) return;
    const long = tooLong(c); el('.cv-fit').innerHTML = long.map((t) => `<li>${esc(t)}</li>`).join('');
  });
}

/* ── the page ────────────────────────────────────────── */

function input(f, c) {
  const v = String(c[f.key] ?? ''), id = `cv-${f.key}`, max = limits[f.max];
  let box;
  if (f.key === 'art') box = `<div class="cv-arts" role="radiogroup" aria-label="Animal">${art.map((a) => `<label><input type="radio" name="art" value="${esc(a)}"${a === v ? ' checked' : ''}><img src="${esc(artUrl({ art: a }))}" alt="" loading="lazy" width="56" height="84"><span>${esc(ART[a] || a)}</span></label>`).join('')}</div>`;
  else if (f.key === 'accent') box = `<div class="cv-colour"><input id="${id}" type="color" name="accent" value="${esc(v || '#8A5A2B')}"><output>${esc(v)}</output></div>`;
  else box = `<input id="${id}" name="${f.key}" type="${f.type || 'text'}" value="${esc(v)}" autocomplete="off" maxlength="${max || 300}">`;
  return `<div class="cv-field${bad[f.key] ? ' is-bad' : ''}" data-field="${f.key}"><div class="cv-top">${f.key === 'art' ? '<span>Animal</span>' : `<label for="${id}">${esc(f.label)}</label>`}${max && max < 100 ? `<span data-count>${v.length} of ${max}</span>` : ''}</div>${box}<small class="cv-bad" role="alert">${bad[f.key] ? esc(`This ${bad[f.key]}.`) : ''}</small>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>`;
}

function row(c, i) {
  const on = c.slug === open;
  return `<li class="cv-card${on ? ' is-open' : ''}" data-slug="${esc(c.slug)}">
    <div class="cv-row">
      <span class="cv-spine" style="background:${esc(c.accent)}"></span>
      <div class="cv-words"><strong>${esc(c.name)}</strong><span>${esc(c.hook)}</span></div>
      <button type="button" class="kx-switch" role="switch" data-act="live" aria-checked="${c.live}" aria-label="Show ${esc(c.name)} on the site"><i></i><span>${c.live ? 'Showing' : 'Hidden'}</span></button>
      <div class="cv-move"><button type="button" class="btn btn-secondary" data-act="up" aria-label="Move ${esc(c.name)} up"${i ? '' : ' disabled'}>↑</button><button type="button" class="btn btn-secondary" data-act="down" aria-label="Move ${esc(c.name)} down"${i < cards.length - 1 ? '' : ' disabled'}>↓</button></div>
      <button type="button" class="btn btn-secondary" data-act="open" aria-expanded="${on}">${on ? 'Close' : 'Edit'}</button>
    </div>
    ${on ? editor(c) : ''}
  </li>`;
}

function editor(c) {
  const m = { ...flat(c), ...edit };
  return `<div class="cv-body">
    <form class="cv-form" novalidate>
      ${GROUPS.map(([side, title]) => `<fieldset><legend>${title}</legend>${FIELDS.filter((f) => f.side === side).map((f) => input(f, m)).join('')}</fieldset>`).join('')}
      <div class="kx-save"><p role="status" data-said></p><div><button type="button" class="btn btn-secondary" data-act="drop">Undo changes</button><button type="submit" class="btn btn-primary">Save card</button></div></div>
    </form>
    <div class="cv-preview"><div class="cv-shown"><div class="sk-seg" role="group" aria-label="Which card to show"><button type="button" data-skin="site" aria-pressed="${skin === 'site'}">On the site</button><button type="button" data-skin="print" aria-pressed="${skin === 'print'}">Printed</button></div></div>
      <div class="cv-faces"></div><ul class="cv-fit" role="status"></ul></div>
  </div>`;
}

function list() {
  el('#cv-list').innerHTML = cards.length ? `<ol>${cards.map(row).join('')}</ol>` : '<p class="cv-empty">There are no cards yet.</p>';
  if (open) { picture(); line(); }
}

/** The one place that says whether the card is saved. */
function line() {
  const p = el('.cv-form [data-said]'); if (!p) return;
  const now = changed(), names = now.map(labelOf).join(', ');
  const [kind, text] = said && (said.kind !== 'saved' || !now.length) ? [said.kind, said.text] : now.length ? ['unsaved', `Not saved yet: ${names}.`] : ['', 'No changes.'];
  p.className = kind ? `is-${kind}` : ''; p.textContent = text;
  el('.cv-form [type=submit]').disabled = busy || !now.length;
  el('.cv-form [data-act=drop]').disabled = busy || !now.length;
}

function backWord() {
  el('#cv-word').innerHTML = `<h2>The word on every back</h2><p>The small word at the top of the back of every card.</p>
    <form novalidate><div class="cv-field"><div class="cv-top"><label for="cv-label">Word</label><span data-count></span></div><input id="cv-label" name="label" maxlength="${limits.LABEL || 16}" value="${esc(word ?? brand.label ?? '')}" autocomplete="off"></div>
    <div class="kx-save"><p role="status" data-said></p><div><button type="submit" class="btn btn-primary">Save word</button></div></div></form>`;
  wordLine();
}
function wordLine() {
  const p = el('#cv-word [data-said]'), dirty = wordChanged();
  p.className = wordSaid && !dirty ? `is-${wordSaid.kind}` : wordSaid?.kind === 'bad' ? 'is-bad' : dirty ? 'is-unsaved' : '';
  p.textContent = wordSaid && (!dirty || wordSaid.kind === 'bad') ? wordSaid.text : dirty ? 'Not saved yet.' : 'No changes.';
  el('#cv-word [type=submit]').disabled = busy || !dirty;
  el('#cv-word [data-count]').textContent = `${(word ?? brand.label ?? '').length} of ${limits.LABEL || 16}`;
}

/* ── saving ──────────────────────────────────────────── */

/** Read the site's own copy. true: it has this. false: not yet. null: could not be read. */
async function siteHas(test) {
  for (let i = 0; i < 2; i++) {
    try { const r = await apiFetch(`/cards?fresh=${Date.now()}`, { cache: 'no-store' }); if (r?.ok && test(await r.json())) return true; } catch (_) { return null; }
    await new Promise((d) => setTimeout(d, 1200));
  }
  return false;
}
const arrived = { true: 'kaayko.com now shows it.', false: 'kaayko.com will show it within a minute.', null: 'The site could not be checked just now.' };

async function save() {
  const keys = changed(); if (!keys.length || busy) return;
  const slug = open, names = keys.map(labelOf).join(', '), next = { ...saved(), ...edit }, body = {};
  for (const k of keys) if (!k.startsWith('fact')) body[k] = next[k];
  if (keys.some((k) => k.startsWith('fact'))) {
    body.facts = [next.fact0, next.fact1, next.fact2].map((x) => String(x).trim());
    const gap = body.facts.findIndex((x) => !x);
    if (gap >= 0) { bad = { [`fact${gap}`]: 'cannot be empty: the back holds three facts' }; said = { kind: 'bad', text: 'Not saved. The back needs all three facts.' }; list(); el(`#cv-fact${gap}`).focus(); return; }
  }
  busy = true; bad = {}; said = { kind: 'busy', text: 'Saving…' }; line();
  try {
    const { card } = await send(`/admin/cards/${slug}`, { method: 'PATCH', body: JSON.stringify(body) });
    cards[cards.findIndex((c) => c.slug === slug)] = card; edit = {}; busy = false;
    const text = `Saved at ${time()}: ${names}.`;
    said = { kind: 'saved', text: `${text} ${card.live ? 'Checking the site…' : 'This card is hidden, so the site does not show it.'}` }; list();
    if (!card.live) return;
    const at = await siteHas((b) => b.cards.some((c) => c.slug === slug && Object.keys(body).every((k) => JSON.stringify(c[k]) === JSON.stringify(card[k]))));
    if (open === slug && said?.text.startsWith(text)) { said = { kind: 'saved', text: `${text} ${arrived[at]}` }; line(); }
  } catch (err) {
    busy = false; bad = { ...(err.problems || {}) }; if (bad.facts) bad.fact0 = bad.facts;
    const first = Object.keys(bad)[0];
    said = { kind: 'bad', text: err.lost ? `${err.message} It may or may not be saved. What you typed is still here; press Save again.` : first ? `Not saved. ${labelOf(first === 'facts' ? 'fact0' : first)} ${bad[first]}.` : `Not saved. ${err.message}` };
    list(); if (first) el(`#cv-${first === 'facts' ? 'fact0' : first}`)?.focus();
  }
}

async function saveWord() {
  if (!wordChanged() || busy) return;
  busy = true; wordSaid = null; wordLine();
  try {
    brand = (await send('/admin/cards', { method: 'PATCH', body: JSON.stringify({ label: word }) })).brand; word = null;
    const at = await siteHas((b) => b.brand?.label === brand.label);
    wordSaid = { kind: 'saved', text: `Saved at ${time()}. ${arrived[at]}` };
  } catch (err) { wordSaid = { kind: 'bad', text: `Not saved. ${err.problems?.label ? `The word ${err.problems.label}.` : err.message}` }; }
  busy = false; backWord(); if (open) picture();
}

async function live(c, btn) {
  btn.disabled = true;
  try {
    const { card } = await send(`/admin/cards/${c.slug}`, { method: 'PATCH', body: JSON.stringify({ live: !c.live }) });
    Object.assign(c, card); list();
    const at = await siteHas((b) => b.cards.some((x) => x.slug === c.slug) === card.live);
    showSuccess(card.live ? `${card.name} is showing. ${arrived[at]}` : `${card.name} is hidden. ${at === true ? 'kaayko.com no longer shows it.' : at === false ? 'It leaves kaayko.com within a minute.' : arrived.null}`);
  } catch (err) { showError(`${c.name} was not changed. ${err.message}`); list(); }
  el(`[data-slug="${c.slug}"] [data-act=live]`)?.focus({ preventScroll: true });
}

/** Up or down one place. Every card is numbered 1, 2, 3… as it goes, so two can never share a place. */
async function move(slug, by) {
  if (busy) return; busy = true;
  const i = cards.findIndex((c) => c.slug === slug), next = [...cards]; next.splice(i + by, 0, next.splice(i, 1)[0]);
  const name = next[i + by].name; cards = next; list();
  try {
    for (const [k, c] of cards.entries()) if (c.n !== k + 1) c.n = (await send(`/admin/cards/${c.slug}`, { method: 'PATCH', body: JSON.stringify({ n: k + 1 }) })).card.n;
    showSuccess(`${name} is now card ${i + by + 1} of ${cards.length}. Saved.`);
  } catch (err) { showError(`The new order was not fully saved. ${err.message}`); busy = false; await load(); }
  busy = false; if (open) line();
  el(`[data-slug="${slug}"] [data-act=${by < 0 ? 'up' : 'down'}]:not(:disabled)`)?.focus({ preventScroll: true });
}

/* ── events ──────────────────────────────────────────── */

const reset = () => { edit = {}; bad = {}; said = null; };
async function openCard(slug) {
  if (changed().length && !(await askYes('Close without saving?', { body: `${saved().name} has changes that are not saved: ${changed().map(labelOf).join(', ')}.`, ok: 'Close without saving', danger: true }))) return;
  reset(); open = open === slug ? null : slug; list();
  if (open) el('.is-open')?.scrollIntoView({ block: 'start', behavior: 'instant' });
}

function onClick(e) {
  const view = e.target.closest('[data-skin]');
  if (view) { skin = view.dataset.skin; el('.cv-shown').querySelectorAll('[data-skin]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.skin === skin))); picture(); return; }
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const c = cards.find((x) => x.slug === b.closest('[data-slug]')?.dataset.slug); if (!c) return;
  if (b.dataset.act === 'open') openCard(c.slug);
  if (b.dataset.act === 'live') live(c, b);
  if (b.dataset.act === 'up') move(c.slug, -1);
  if (b.dataset.act === 'down') move(c.slug, 1);
  if (b.dataset.act === 'drop') { reset(); list(); }
}
function onInput(e) {
  const t = e.target;
  if (t.name === 'label') { word = t.value; wordSaid = null; wordLine(); if (open) picture(); return; }
  if (!t.closest('.cv-form') || !t.name) return;
  edit[t.name] = t.name === 'accent' ? t.value.toUpperCase() : t.value; said = null;
  const f = t.closest('[data-field]'), n = f.querySelector('[data-count]'), o = f.querySelector('output');
  if (n) n.textContent = `${t.value.length} of ${t.maxLength}`; if (o) o.textContent = edit.accent;
  if (bad[t.name]) { delete bad[t.name]; f.classList.remove('is-bad'); f.querySelector('.cv-bad').textContent = ''; }
  picture(); line();
}
const onSubmit = (e) => { e.preventDefault(); if (e.target.classList.contains('cv-form')) save(); else saveWord(); };
const unsaved = () => changed().length > 0 || wordChanged();
const warn = (e) => { if (unsaved()) e.preventDefault(); };

export async function init() {
  const root = document.getElementById('cards-view');
  if (!root.dataset.ready) {
    root.dataset.ready = '1';
    root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('submit', onSubmit);
    window.addEventListener('beforeunload', warn);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: TYPEFACE }));
    if (!window.qrcode) await new Promise((done) => document.head.append(Object.assign(document.createElement('script'), { src: '/js/vendor/qrcode-generator.js', onload: done, onerror: done })));
  }
  open = null; word = null; wordSaid = null; busy = false; reset();
  setLeaveGuard({ unsaved, drop: () => { reset(); word = null; }, body: 'This card has changes that are not saved.' });
  root.innerHTML = `<header class="cv-head"><div><h1>Cards</h1><p>The cards on kaayko.com, and the same cards in print.</p></div><a class="btn btn-secondary" href="https://kaayko.com/" target="_blank" rel="noopener">See them on the site</a></header>
    <div id="cv-list"></div><section id="cv-word"></section>`;
  await load();
}
