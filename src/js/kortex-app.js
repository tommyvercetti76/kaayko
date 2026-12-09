/* kaay.link — the page's own script: the maker, the result, My links, one
   link's page, the three examples and the team request form. Shared by
   kaay.link and kaayko.com/kortex (the same file, byte for byte).

   Expects window.KortexViews and the vendored qrcode() to be loaded first.
   The invitation maker and editor live in kaaylink-invite.js, loaded after.

   How the page is laid out (rebuilt 26 Nov 2026, after the owner could not
   find his own features):
   · Two places in one file. The front page (#visitor) and My links (#owner);
     route() shows one of them from the hash. A returning owner lands on
     My links, not on the maker.
   · Making asks for one thing. The options a first-timer may want (night,
     limit, question, phones) are named under the field and each opens only
     its own few fields. Nothing else is asked.
   · One link's page is a list of rows. Each row is one feature, says what
     it is set to, and opens in place with its own Save. No row is nested
     in another and none is called "more" or "settings".
   · An example is a real link's page, read-only, opened on the front page
     with its own session that is never stored: looking at one does not
     sign an owner out. */

/* ── CONFIG ── */
/* A browser set to block site data throws on the first touch of localStorage. Nothing here may die of that. */
function stored(read, otherwise = null) { try { return read(); } catch { return otherwise; } }
const CONFIG = {
  ENVIRONMENT: stored(() => localStorage.getItem('kaayko_environment')) || 'production',
  LOCAL_API: 'http://127.0.0.1:5001/kaaykostore/us-central1/api',
  PROD_API: 'https://api-vwcc5j4qda-uc.a.run.app',
  get API_BASE() { return this.ENVIRONMENT === 'production' ? this.PROD_API : this.LOCAL_API; }
};

/* Where the key card tells people to come back to: the product's own address, whichever host served this page. */
const HOME = 'kaay.link';

/* ── SMALL HELPERS ── */
const $ = (id) => document.getElementById(id);
function setAlert(id, type, msg) { const el = $(id); if (!el) return; el.className = msg ? `alert ${type} show` : 'alert'; el.textContent = msg || ''; }
/* A short message beside the thing it is about. It is also said aloud: the page redraws a link's page after every
   save, and a screen reader does not announce text in a region that has only just been added, so the words are
   repeated in one region that is always there. */
function setStatus(id, msg, tone) {
  const el = $(id); if (!el) return;
  el.hidden = !msg; el.textContent = msg || ''; el.className = 'status' + (tone ? ' ' + tone : '');
  const say = $('sr-say'); if (say && msg) { say.textContent = ''; setTimeout(() => { say.textContent = msg; }, 60); }
}
/* Scripted scrolls glide unless the person has asked their device for less motion. */
const glide = () => (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
function escapeHtml(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function normaliseUrl(v) {
  let s = String(v || '').trim();
  if (!s || /\s/.test(s)) return '';   // a browser will percent-encode a space into a host; nobody means that
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : ''; } catch { return ''; }
}
async function copyText(text, btn) {
  let done = false;
  try { await navigator.clipboard.writeText(text); done = true; } catch {}
  if (!done) { // older or locked-down browsers: select-and-copy through a hidden field
    try { const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(t); t.select(); done = document.execCommand('copy'); t.remove(); } catch {}
  }
  if (btn) { const old = btn.dataset.label || btn.textContent; btn.dataset.label = old; btn.textContent = done ? 'Copied' : 'Press and hold to copy'; setTimeout(() => { btn.textContent = old; }, 1800); }
  return done;
}
function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
function fmtDate(iso) { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
function fmtAgo(iso) {
  if (!iso) return 'never';
  const ms = Date.now() - new Date(iso).getTime(); if (isNaN(ms)) return '—';
  const m = Math.round(ms / 60000); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
function stripScheme(url) { return String(url || '').replace(/^https?:\/\//, ''); }
function plural(n, one, many) { return `${n} ${n === 1 ? one : (many || one + 's')}`; }
function browserTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } }
/* "18:00" as a person says it: 6 pm. */
function clock(hhmm) { const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '')); if (!m) return String(hhmm || ''); const h = Number(m[1]), min = m[2]; const h12 = h % 12 || 12; return `${h12}${min === '00' ? '' : ':' + min} ${h < 12 ? 'am' : 'pm'}`; }
/* The QR image, from the address the API gave. It was once rewritten to www.kaay.link (15 Sep 2026, before the
   apex had a certificate); the pages' Content-Security-Policy allows images from kaay.link only, so on kaay.link
   and on kaayko.com/kortex every link page showed a broken image until 26 Nov 2026. Do not rewrite the host. */
function qrSrc(url) { return String(url || ''); }

/* ── A PLAIN QR (made here, nothing leaves the browser) ── */
function scanTarget(shortUrl) { try { const u = new URL(shortUrl); u.searchParams.set('s', 'qr'); return u.toString(); } catch { return shortUrl; } }
function buildStaticQr(text) { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr; }
function qrCanvas(qr, size, margin) {
  const n = qr.getModuleCount(); const cell = size / (n + margin * 2);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size); ctx.fillStyle = '#000000';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) {
    ctx.fillRect(Math.floor((col + margin) * cell), Math.floor((r + margin) * cell), Math.ceil(cell), Math.ceil(cell));
  }
  return c;
}
function qrSvg(qr) { return qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true }); }

/* ── WHO IS ASKING ──
   The owner's session lives in localStorage. An example's session lives in
   `sample`, in memory only: until 26 Nov 2026 opening a sample overwrote the
   stored session, so an owner who looked at one had to type their key again. */
const GUEST_KEY = 'kortex_guest_session';
let memSession = null;    // the session, kept here only when the browser refuses to store it (blocked site data)
let storageDead = false;
function guestSession() {
  if (storageDead) return memSession && memSession.exp > Date.now() ? memSession : null;
  try { const s = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null'); if (s && s.token && s.exp > Date.now() && !s.demoFocus && s.workspaceId !== SAMPLE_WORKSPACE_ID) return s; } catch {}
  return null;
}
function saveGuestSession(token, workspace) {
  const s = { token, exp: Date.now() + ((CAPS.sessionHours || 12) - 0.5) * 3600e3, workspaceId: workspace && workspace.id };
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(s)); storageDead = false; memSession = null; } catch { storageDead = true; memSession = s; }
}
function clearGuestSession() { memSession = null; try { localStorage.removeItem(GUEST_KEY); } catch {} }
const SAMPLE_WORKSPACE_ID = 'g_demo00';
/* A sample session an earlier version of this page stored is dropped before anything reads it. */
function forgetSampleSession() {
  let raw; try { raw = localStorage.getItem(GUEST_KEY); } catch { storageDead = true; return; }
  try { const s = JSON.parse(raw || 'null'); if (s && (s.demoFocus || s.workspaceId === SAMPLE_WORKSPACE_ID)) clearGuestSession(); } catch {}
}
/* The three examples on the page. The same words typed as a key open them too. */
const DEMO_CODES = { 'KX-DEMO-LAKE': 'kx-lakecard', 'KX-DEMO-SHELF': 'mum-shop-20', 'KX-DEMO-BAITHAK': 'kx-baithak' };
function demoCodeOf(raw) { const k = String(raw || '').trim().toUpperCase().replace(/\s+/g, ''); return DEMO_CODES[k] ? k : null; }
let sample = null;   // { token, code, slotId } while an example is open
let demoToken = null; // the read-only session for the sample links, kept for the visit and never stored

/* The session is gone (expired, or the workspace was switched off): show the key field again, say so, and focus it.
   A key this tab still remembers (made here, perhaps never copied) is put back in the field, not thrown away. */
function sessionEnded() {
  const remembered = rawCode();
  clearGuestSession(); showList();
  renderWorkspace(null);
  setAlert('mg-alert', 'error', 'You were signed out. Enter your key again.');
  if (remembered && remembered.code && !$('mg-code').value) $('mg-code').value = remembered.code;
  if (location.hash !== '#manage') location.hash = '#manage';
  setTimeout(() => $('mg-code').focus(), 300);
}
/* A session that has ended is blamed on the session that was sent, not on whichever is current when the answer
   arrives: an example's 401 must never sign an owner out, nor the reverse. */
function sessionRefused(token) {
  if (sample && token === sample.token) { demoToken = null; closeExample('That timed out. Open it again.'); return; }
  if (demoToken && token === demoToken.token) { demoToken = null; return; }
  const s = guestSession();
  if (!s || s.token === token) sessionEnded();
}
/* `opts.session`: undefined = whoever the page is showing (an open example, else the owner); '' = nobody (a public
   call); a token = exactly that session. */
async function guestApi(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = opts.session !== undefined ? opts.session : (sample ? sample.token : (guestSession() || {}).token);
  if (token) headers['X-Kortex-Guest-Session'] = token;
  let res;
  try {
    res = await fetch(`${CONFIG.API_BASE}/kortex/guest${path}`, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch { return { ok: false, status: 0, data: { error: 'Network problem. Check your connection and try again.' } }; }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.code === 'GUEST_SESSION_REQUIRED' && opts.session !== '') sessionRefused(token);
  return { ok: res.ok, status: res.status, data };
}
/* The owner's own session, whatever example may be open on the page: the key, its email, a new link. */
const ownerApi = (path, opts = {}) => guestApi(path, { ...opts, session: (guestSession() || {}).token || '' });
/* Fetch a file (CSV) with the session in use and hand it to the browser. */
async function guestDownload(path, filename, btn) {
  const token = sample ? sample.token : (guestSession() || {}).token;
  if (!token) { location.hash = '#manage'; return; }
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Preparing…'; }
  try {
    const res = await fetch(`${CONFIG.API_BASE}/kortex/guest${path}`, { headers: { 'X-Kortex-Guest-Session': token } });
    if (res.status === 401) { sessionRefused(token); throw new Error('Signed out. Enter your key again.'); }
    if (!res.ok) throw new Error(res.status === 429 ? 'Too many downloads for now. Try again in a while.' : 'Could not prepare the file.');
    download(filename, await res.blob());
    if (btn) btn.textContent = 'Downloaded';
  } catch (e) {
    if (btn) btn.textContent = e.message;
  } finally {
    setTimeout(() => { if (btn) { btn.disabled = false; btn.textContent = old; } }, 2200);
  }
}
const FRIENDLY = {
  DESTINATION_BLOCKED: 'That address was refused by our safety check.',
  RATE_LIMIT_UNAVAILABLE: 'We are briefly unable to take new links. Try again in a minute.',
  get PLAN_LIMIT_EXCEEDED() { return `Your key already holds ${CAPS.linkLimit} links, the most a free key can.`; },
  INVALID_ACCESS_CODE: 'That key is not valid. It has 22 letters and numbers after KX.',
  ACCESS_CODE_LOCKED: 'Too many attempts. Try again in about an hour.',
  GUEST_NOT_CONFIGURED: 'Free links are not available right now.',
  GUEST_SESSION_REQUIRED: 'Enter your key to continue.',
  READ_ONLY_DEMO: 'This is an example, so it cannot be changed. On your own link this would save.'
};
function friendly(data, fallback) { return (data && (FRIENDLY[data.code] || data.error)) || fallback; }

/* ── WHAT THE SERVER CAN DO RIGHT NOW ──
   Email delivery is optional infrastructure. The page asks before it
   promises anything, so nobody is offered something that would silently
   do nothing. The numbers come from the same config the limits use. */
const CAPS = { email: false, lifetimeDays: 365, linkLimit: 25, analyticsDays: 7, sessionHours: 12 };
function applyCaps() {
  const on = !!CAPS.email;
  ['ws-email', 'ws-email-help', 'mg-lost'].forEach(id => { $(id).hidden = !on; });
  $('mg-lost-off').hidden = on;
  if (!on) { $('recover-form').hidden = true; $('ws-email-form').hidden = true; }
}
async function loadCaps() {
  const { ok, data } = await guestApi('/capabilities', { session: '' });
  if (ok && data) { CAPS.email = !!data.email; ['lifetimeDays', 'linkLimit', 'analyticsDays', 'sessionHours'].forEach(k => { if (data[k]) CAPS[k] = data[k]; }); }
  applyCaps();
}

/* ── THE KEY, WHILE THIS TAB LIVES ──
   The server keeps only a hash, so the key can never be shown again by
   asking for it. This tab remembers it (sessionStorage: gone when the tab
   closes, never shared with other tabs or sites) so a reload or a trip to
   My links does not lose it before it has been saved. */
const CODE_KEY = 'kortex_guest_code';
let codeSaved = true;     // false from the moment a key is shown until the person copies it, saves it or says they have it
function rawCode() { try { return JSON.parse(sessionStorage.getItem(CODE_KEY) || 'null'); } catch { return null; } }
function rememberCode(code, workspaceId, saved = false) { try { sessionStorage.setItem(CODE_KEY, JSON.stringify({ code, workspaceId, saved })); } catch {} }
function knownCode() { const c = rawCode(), s = guestSession(); return c && c.code && s && c.workspaceId === s.workspaceId ? c.code : null; }
function forgetCode() { try { sessionStorage.removeItem(CODE_KEY); } catch {} }
/* A key has just been shown (the first link, a new key, a key by email). Whether it has been kept is remembered with
   it, so a reload neither hides the card nor stops the tab from asking before it closes. */
function keyShown(code, workspaceId) { rememberCode(code, workspaceId, false); codeSaved = false; resultButtons(); }
function markCodeSaved() {
  codeSaved = true; $('rs-confirm').hidden = true;
  const c = rawCode(); if (c && c.code && c.saved === false) rememberCode(c.code, c.workspaceId, true);
  resultButtons();
}
/* Copying or starting a download stops the tab from nagging, but neither proves the key is somewhere safe: the
   clipboard forgets and a download can be lost. So the page says what happened, not "saved". */
const KEPT_NOTE = { copy: 'Copied. Paste it somewhere you keep things: the clipboard forgets.', card: 'Download started. Keep the picture private, away from the QR.', fail: 'The picture could not be made. Copy the key instead.' };
/* One filled button at a time on the result: keeping the key while it is unkept, then the way on. */
function resultButtons() { const b = $('rs-open'); if (b) b.classList.toggle('second', !codeSaved); }
window.addEventListener('beforeunload', (e) => { if (!codeSaved) { e.preventDefault(); e.returnValue = ''; } });

/* The key as a picture to keep: the key, what it opens, until when, and
   where to use it. Separate from the QR download, so the secret never ends
   up on the poster. */
async function keyCard(code, link, ws) {
  if (!code) return false;
  try { if (document.fonts && document.fonts.load) await Promise.all([document.fonts.load('600 32px "Cormorant Garamond"'), document.fonts.load('500 32px "Cormorant Garamond"'), document.fonts.load('40px "Bebas Neue"')]); } catch {}
  const W = 1200, H = 760, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), serif = '"Cormorant Garamond", Georgia, serif';
  x.fillStyle = '#0a1130'; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(205,171,107,0.7)'; x.lineWidth = 2; x.strokeRect(40, 40, W - 80, H - 80);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#ede8df'; x.font = '44px "Bebas Neue", Impact, sans-serif'; x.fillText('KAAY.LINK   ·   YOUR KEY', W / 2, 120);
  x.fillStyle = '#ffffff'; x.font = '600 58px ui-monospace, Menlo, Consolas, monospace'; x.fillText(code, W / 2, 250);
  x.fillStyle = 'rgba(237,232,223,0.88)'; x.font = `500 34px ${serif}`;
  const title = link && link.title ? String(link.title).slice(0, 40) : '';
  x.fillText(link ? stripScheme(link.shortUrl) + (title ? '   ·   ' + title : '') : 'Opens every link you made with it', W / 2, 350);
  x.fillText(`To use it: ${HOME}, then My links.`, W / 2, 410);
  if (ws && ws.expiresAt) x.fillText(`Live until ${fmtDate(ws.expiresAt)}; each use renews it.`, W / 2, 470);
  x.fillStyle = '#e6cd92'; x.font = `600 32px ${serif}`;
  x.fillText('Private. Whoever holds this key can change where your QR goes.', W / 2, 570);
  x.fillStyle = 'rgba(237,232,223,0.6)'; x.font = `500 26px ${serif}`;
  x.fillText('Saved ' + new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), W / 2, 665);
  return new Promise(done => { try { c.toBlob(b => { if (!b) return done(false); download(`kaaylink-key-${String(code).split('-')[1] || 'card'}.png`, b); done(true); }, 'image/png'); } catch { done(false); } });
}

/* ══════════════════════════════════════════════════════════════════════
   PLACES: the front page, or My links
   ══════════════════════════════════════════════════════════════════════ */
let pendingOpen = null;   // a link to open as soon as My links has loaded
let pendingRow = null;    // and the row to open on it
let wsStale = true;       // My links must be read again (first visit, or an example replaced its data)
function route() {
  const h = (location.hash || '').replace(/^#/, '');
  const owner = h === 'manage';
  $('visitor').hidden = owner; $('owner').hidden = !owner;
  document.querySelectorAll('.top-nav a').forEach(a => {
    const n = a.dataset.nav;
    const here = owner ? n === 'manage' : (n === h || (n === 'features' && (h === 'how' || h === 'examples' || h === 'cases')) || (n === 'pricing' && h === 'connect'));
    if (here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  // The skip link goes to the main thing of the place you are in.
  const skip = $('skip'); if (skip) { skip.setAttribute('href', owner ? '#manage' : '#mk-url'); skip.textContent = owner ? 'Skip to my links' : 'Skip to the maker'; }
  if (owner) {
    closeExample();   // an open example, or one still on its way (it stops at its next step)
    if (guestSession()) { if (wsStale || $('workspace').hidden) openWorkspaceFromSession(); else if (pendingOpen) { const c = pendingOpen, r = pendingRow; pendingOpen = null; pendingRow = null; openDetail(c).then(() => { if (r && $('detail').querySelector(`.row[data-row="${r}"]`)) openRow(r); }); } }
    else { renderWorkspace(null); }
    window.scrollTo(0, 0);
    return;
  }
  if (h === 'invite') { if (leaveResult()) setKind('invite'); }
  const target = h && h !== 'invite' && h !== 'make' ? document.getElementById(h) : null;
  if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
/* The same place asked for again (the hash does not change, so nothing fires): still go there. */
document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', () => { if (a.getAttribute('href') === location.hash) setTimeout(route, 0); }));

/* ══════════════════════════════════════════════════════════════════════
   MAKE
   ══════════════════════════════════════════════════════════════════════ */
let kind = 'link';        // 'link' (a QR or link you can change) | 'invite' | 'plain' (the address itself as a QR)
let mode = 'dynamic';
let lastResult = null;
/* The headline says what the chosen tab makes: it used to promise "a QR you can change" over Plain QR, which cannot be. */
const KIND_HEADS = {
  link: 'A QR code you can change after it’s printed.',
  invite: 'An invitation with a guest list.',
  plain: 'A plain QR code. It never changes.'
};
const KIND_NOTES = {
  link: '',
  invite: 'Guests answer In or Out. Only you can open the list.',
  plain: 'The address itself as a QR. Its scans are not counted.'
};
/* On a touch screen, putting the cursor in a field raises the keyboard over the form the visitor has not yet read. */
const TOUCH = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
const makeLabel = () => (kind === 'plain' ? 'Make a plain QR' : 'Make my QR');
/* The make button sits beside the address until the QR exists; after that every change saves itself. */
function placeMakeButton() {
  [$('mk-submit'), $('mk-submit-2')].forEach(b => { if (!b.disabled) b.textContent = makeLabel(); });
  if (typeof paintOpts === 'function') paintOpts();
}
/* Bring a visitor to the maker from elsewhere on the page: the address field in view, under the bar, with the cursor in it. */
function goToMaker(opts = []) {
  if (location.hash && location.hash !== '#make') { try { history.replaceState(null, '', '#make'); } catch (_) {} route(); }
  if (kind !== 'link') setKind('link');
  opts.forEach(k => { if ($(`mk-opt-${k}`) && $(`mk-opt-${k}`).hidden) setOpt(k, true); });
  $('maker').scrollIntoView({ behavior: glide(), block: 'start' });
  const f = $('mk-url'); if (f) f.focus({ preventScroll: true });
}
function setKind(next) {
  kind = next; mode = next === 'plain' ? 'static' : 'dynamic';
  // No tabs: Plain QR is a pill beside the four options, an invitation is the link under the field.
  const pb = $('mk-plain'); pb.classList.toggle('is-on', next === 'plain'); pb.setAttribute('aria-pressed', String(next === 'plain')); pb.querySelector('.chip-val').textContent = next === 'plain' ? 'never changes, scans not counted' : '';
  if (next === 'plain') OPTS.forEach(k => { if (optOpen(k)) setOpt(k, optOn(k), { open: false }); });
  $('mode-note').textContent = next === 'invite' ? KIND_NOTES.invite : ''; $('after-line').hidden = next === 'invite'; const hh = $('hero-h'); if (hh) hh.textContent = KIND_HEADS[next];
  $('make-form').hidden = next === 'invite'; $('invite-form').hidden = next !== 'invite';
  placeMakeButton();
  $('mk-foot').hidden = next === 'plain';
  setAlert('mk-alert');
  if (next !== 'invite' && typeof liveQueue === 'function') liveQueue(true);   // an address already typed is drawn for the new tab
}
/* Leaving the result for the maker again. False if the key has not been kept yet: the page says so instead. */
function leaveResult() {
  if (!$('result').classList.contains('show')) return true;
  if (!codeSaved) { $('rs-confirm').hidden = false; $('rs-confirm').scrollIntoView({ behavior: glide(), block: 'nearest' }); return false; }
  closeResult(); return true;
}
function closeResult() { if ($('maker').classList.contains('is-live')) { $('mk-url').value = ''; } liveReset(); $('maker').classList.remove('is-live'); $('result').classList.remove('show'); $('mode-note').hidden = false; setKind(kind); }
$('to-invite').addEventListener('click', () => { if (leaveResult()) { setKind('invite'); if (!TOUCH) $('iv-title').focus({ preventScroll: true }); } });
$('to-link').addEventListener('click', () => { setKind('link'); if (!TOUCH) $('mk-url').focus({ preventScroll: true }); });
$('mk-plain').addEventListener('click', () => { setKind(kind === 'plain' ? 'link' : 'plain'); });

/* The four options. Two separate facts about each: ON (it holds a setting that is sent) and OPEN (its fields are
   showing). A pill opens in place into its fields; Done shrinks it back, and a pill that holds something stays filled
   and says what it holds. Turn off empties it. */
const OPTS = ['night', 'limit', 'ask', 'phones'];
const chipOf = (k) => document.querySelector(`#mk-opts .chip[data-opt="${k}"]`);
const optOpen = (k) => !$(`mk-opt-${k}`).hidden;
const optOn = (k) => chipOf(k).dataset.set === '1';
function setOpt(k, on, { open = on } = {}) {
  const box = $(`mk-opt-${k}`), chip = chipOf(k);
  if (on) chip.dataset.set = '1'; else delete chip.dataset.set;
  box.hidden = !open; chip.hidden = open; chip.setAttribute('aria-expanded', String(open));
  paintOpts();
}
/* What each option holds right now, read from its fields without complaining: { ok, text, why }. */
const shortTime = (v) => { const m = /^(\d\d):(\d\d)$/.exec(v || ''); if (!m) return v || ''; const h = Number(m[1]); return `${h % 12 || 12}${m[2] === '00' ? '' : ':' + m[2]} ${h < 12 ? 'AM' : 'PM'}`; };
function readOpts() {
  const out = { schedule: null, limits: null, expiresAt: null, ask: null, iosDestination: '', androidDestination: '', is: {} };
  const n = nightFromFields('mk');
  if (!n.error && n.value) { out.is.night = { ok: true, text: `${shortTime($('mk-night-start').value || '18:00')} to ${shortTime($('mk-night-end').value || '06:00')}` }; if (optOn('night')) out.schedule = n.value; }
  else out.is.night = { ok: false, why: n.error || 'Add the night address to switch this on.' };
  const l = limitFromFields('mk');
  if (!l.error && l.any) { out.is.limit = { ok: true, text: [l.limits && l.limits.maxClicks ? `after ${l.limits.maxClicks} scans` : '', l.expiresAt ? `on ${fmtDate(l.expiresAt)}` : ''].filter(Boolean).join(' or ') }; if (optOn('limit')) { out.limits = l.limits; out.expiresAt = l.expiresAt; } }
  else out.is.limit = { ok: false, why: l.error || 'Give a number of scans or a day to switch this on.' };
  const a = askFromFields('mk');
  if (!a.error) { out.is.ask = { ok: true, text: a.value.question }; if (optOn('ask')) out.ask = a.value; }
  else out.is.ask = { ok: false, why: a.error };
  const iRaw = $('mk-ios').value.trim(), aRaw = $('mk-android').value.trim(), i = iRaw ? normaliseUrl(iRaw) : '', an = aRaw ? normaliseUrl(aRaw) : '';
  if ((iRaw && !i) || (aRaw && !an)) out.is.phones = { ok: false, why: 'Enter full web addresses for the phones, or leave one empty.' };
  else if (!i && !an) out.is.phones = { ok: false, why: 'Add an address for iPhones or for Android phones to switch this on.' };
  else { out.is.phones = { ok: true, text: i && an ? 'each to its own store' : (i ? 'iPhones only' : 'Android only') }; if (optOn('phones')) { out.iosDestination = i; out.androidDestination = an; } }
  return out;
}
/* A full web address: a name, a dot and an ending of two letters or more. "exa" is not one yet. */
function urlNow() { const u = normaliseUrl($('mk-url').value); if (!u) return ''; try { const h = new URL(u).hostname; return /^[^.]+(\.[^.]+)*\.[a-z¡-￿]{2,}$/i.test(h) || /^\d+\.\d+\.\d+\.\d+$/.test(h) ? u : ''; } catch { return ''; } }
function paintOpts() {
  const o = readOpts(), box = $('mk-opts');
  let any = false;
  OPTS.forEach(k => {
    const chip = chipOf(k), on = optOn(k) && o.is[k].ok, note = document.querySelector(`[data-opt-note="${k}"]`);
    any = any || optOn(k) || optOpen(k);
    chip.classList.toggle('is-on', on);
    chip.querySelector('.chip-val').textContent = on ? o.is[k].text : '';
    chip.setAttribute('aria-label', `${chip.querySelector('.chip-name').textContent}: ${on ? 'on, ' + o.is[k].text : 'off'}`);
    if (note) { const show = optOpen(k) && !o.is[k].ok; note.hidden = !show; note.textContent = show ? o.is[k].why : ''; }
  });
  // The options come into view with the first full address, and stay once one is in use.
  box.classList.toggle('is-plain', kind === 'plain');
  box.classList.toggle('has-opt', kind !== 'invite' && (any || !!urlNow() || $('maker').classList.contains('is-live')));
  return o;
}
OPTS.forEach(k => chipOf(k).after($(`mk-opt-${k}`)));   // each panel opens where its pill is
document.querySelectorAll('#mk-opts .chip[data-opt]').forEach(chip => chip.addEventListener('click', () => {
  const k = chip.dataset.opt; if (kind === 'plain') setKind('link');   // an option needs a QR that can change
  setOpt(k, true);
  const f = $(`mk-opt-${k}`).querySelector('input'); if (f && !TOUCH) f.focus({ preventScroll: true });
  $(`mk-opt-${k}`).scrollIntoView({ block: 'nearest', behavior: glide() });
  keepLive();
}));
document.querySelectorAll('#mk-opts [data-opt-done]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.optDone; setOpt(k, readOpts().is[k].ok, { open: false }); chipOf(k).focus({ preventScroll: true }); liveQueue(true); }));
document.querySelectorAll('#mk-opts [data-opt-off]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.optOff; setOpt(k, false); chipOf(k).focus({ preventScroll: true }); liveQueue(true); }));
document.querySelectorAll('#mk-opts .opt input, #mk-opts .opt select').forEach(f => ['input', 'change'].forEach(ev => f.addEventListener(ev, () => { paintOpts(); liveQueue(false); })));

/* ── the live card. The link is made the first time the address is a full one, and every change after that (a longer
   address, an option) is saved to that same link: the QR's pattern never changes, the line under it does. A plain QR
   is the address itself, so it is redrawn as it is typed and nothing is stored.
   A link made this way is a DRAFT on the server until its maker copies it, downloads it, adds an option or stays
   with it for 20 seconds; a draft nobody kept and nobody scanned is removed after a day. ── */
let live = null, liveTimer = 0, liveBusy = false, liveAgain = false, liveSent = '', keepTimer = 0, stateTimer = 0;
function liveReset() { live = null; liveSent = ''; liveAgain = false; clearTimeout(liveTimer); clearTimeout(keepTimer); }
function liveQueue(now) { clearTimeout(liveTimer); liveTimer = setTimeout(liveSync, now ? 0 : 750); }
function liveState(text, busy) { const el = $('lv-state'); if (!el) return; clearTimeout(stateTimer); el.textContent = text || ''; el.classList.toggle('busy', !!busy); if (text && !busy) stateTimer = setTimeout(() => { el.textContent = ''; }, 2200); }
function lvPaint() {
  const dyn = !!(lastResult && lastResult.kind === 'dynamic' && $('maker').classList.contains('is-live'));
  $('lv-line').hidden = !dyn; if (!dyn) return;
  const link = lastResult.link, bits = [`Goes to ${stripScheme(destOf(link))}`];
  const n = nightValue(link); if (n.on) bits.push(`at night ${n.text}`);
  const l = limitValue(link); if (l.on) bits.push(l.text.replace(/^S/, 's'));
  if (link.ask && !link.invite) bits.push(`asks “${link.ask.question}”`);
  const ph = phonesValue(link); if (ph.on) bits.push(ph.text.replace(/^[A-Z]/, c => c.toLowerCase()));
  $('lv-sum').textContent = bits.join(' · ');
}
async function keepLive() {
  clearTimeout(keepTimer);
  if (!live || !live.draft) return;
  live.draft = false;
  const { ok } = await guestApi(`/links/${encodeURIComponent(live.code)}`, { method: 'PATCH', body: { keep: true } });
  if (!ok && live) live.draft = true;
}
async function liveSync() {
  if (kind === 'invite') return;
  const o = paintOpts(), url = urlNow();
  if (mode === 'static') {
    if (!url) { if ($('maker').classList.contains('is-live')) { $('maker').classList.remove('is-live'); $('result').classList.remove('show'); } return; }
    let qr; try { qr = buildStaticQr(url); } catch { setAlert('mk-alert', 'error', 'That address is too long for a plain QR. Shorten it, or make a QR you can change.'); return; }
    setAlert('mk-alert'); showResult({ kind: 'static', text: url, qr }, { live: true }); return;
  }
  if (!url) return;
  if (liveBusy) { liveAgain = true; return; }
  const body = { destination: url, schedule: o.schedule, limits: o.limits, expiresAt: o.expiresAt, ask: o.ask, iosDestination: o.iosDestination, androidDestination: o.androidDestination };
  const sig = JSON.stringify(body);
  if (live && live.r && lastResult !== live.r) showResult(live.r, { live: true });   // back from Plain QR: the link made earlier is still there
  if (live && sig === liveSent) return;
  const anyOpt = !!(o.schedule || o.limits || o.expiresAt || o.ask || o.iosDestination || o.androidDestination);
  liveBusy = true; liveState('Saving…', true);
  let res;
  if (!live) {
    const first = { destination: url, website: $('mk-website').value || undefined, draft: !anyOpt };
    ['schedule', 'limits', 'expiresAt', 'ask', 'iosDestination', 'androidDestination'].forEach(f => { if (body[f]) first[f] = body[f]; });
    const btn = $('mk-submit'); btn.disabled = true; btn.textContent = 'Making…';
    const zeb = document.querySelector('.zeb'); if (zeb) zeb.classList.add('is-scan');   // the zebra is scanned while the link is made and checked
    res = await ownerApi('/links', { method: 'POST', body: first });
    btn.disabled = false; btn.textContent = makeLabel(); if (zeb) zeb.classList.remove('is-scan');
    if (res.ok) {
      // The key is put on screen whatever the browser does with storage: the link already exists on the server.
      saveGuestSession(res.data.session, res.data.workspace);
      live = { code: res.data.link.code, draft: res.data.link.draft === true };
      live.r = { kind: 'dynamic', link: res.data.link, qrPng: res.data.qr.png, accessCode: res.data.accessCode, emailDelivery: res.data.emailDelivery, workspace: res.data.workspace };
      showResult(live.r, { live: true });
      clearTimeout(keepTimer); keepTimer = setTimeout(keepLive, 20000);   // still here after 20 seconds: it is theirs
    }
  } else {
    const before = liveSent ? JSON.parse(liveSent) : {}, patch = {};
    Object.keys(body).forEach(f => { if (JSON.stringify(body[f]) !== JSON.stringify(before[f])) patch[f] = body[f]; });
    if (anyOpt && live.draft) { patch.keep = true; live.draft = false; }
    res = await guestApi(`/links/${encodeURIComponent(live.code)}`, { method: 'PATCH', body: patch });
    if (res.ok && live.r) { live.r.link = res.data.link; wsStale = true; }
  }
  liveBusy = false;
  if (!res.ok) {
    const why = res.data && res.data.reasons && res.data.reasons.length ? ' ' + res.data.reasons.map(r => r.detail).join(' ') : '';
    setAlert('mk-alert', 'error', friendly(res.data || {}, live ? 'That change could not be saved. The QR still goes where it did.' : 'Could not make the link. Please try again.') + why);
    liveState('');
  } else { setAlert('mk-alert'); liveSent = sig; lvPaint(); paintOpts(); liveState('Saved'); }
  if (liveAgain) { liveAgain = false; liveSync(); }
}
$('mk-url').addEventListener('input', () => { setAlert('mk-alert'); paintOpts(); liveQueue(false); });
$('mk-url').addEventListener('paste', () => setTimeout(() => liveQueue(true), 0));
$('mk-tz-say').textContent = browserTz();

/* A field whose browser could not read what was typed as a number reports '' as its value: "1,000" in a number
   field would be saved as "no limit". Ask the field itself. */
const badNumber = (id) => { const el = $(id); return !!(el && el.validity && el.validity.badInput); };
/* One question at the scan, read from the maker (mk) or a link's row (dt). { value } or { error }. */
function askFromFields(prefix) {
  const question = $(`${prefix}-ask-q`).value.trim();
  const options = ['o1', 'o2', 'o3'].map(k => $(`${prefix}-ask-${k}`).value.trim()).filter(Boolean);
  if (!question) return { error: 'Write the question people will see.' };
  if (options.length < 2) return { error: 'Give at least two answers.' };
  if (new Set(options.map(o => o.toLowerCase())).size !== options.length) return { error: 'The answers must be different from each other.' };
  return { value: { question, options, guests: $(`${prefix}-ask-guests`).checked } };
}
/* A time zone the browser knows (Asia/Kolkata), or nothing. */
function knownZone(name) { try { new Intl.DateTimeFormat('en', { timeZone: name }); return true; } catch { return false; } }
/* A night address, read the same way. { value } (a schedule, or null for none) or { error }. */
function nightFromFields(prefix) {
  const raw = $(`${prefix}-night-url`).value.trim();
  if (!raw) return { value: null };
  const url = normaliseUrl(raw);
  if (!url) return { error: 'Enter a full web address for the night.' };
  const tzField = $(`${prefix}-tz`);
  const timezone = (tzField && tzField.value.trim()) || browserTz();
  if (!knownZone(timezone)) return { error: 'That time zone is not one we know. Pick one from the list, like Asia/Kolkata or America/Chicago.', focus: `${prefix}-tz` };
  return { value: { timezone, windows: [{ label: 'night', start: $(`${prefix}-night-start`).value || '18:00', end: $(`${prefix}-night-end`).value || '06:00', url }] } };
}
/* A limit. { limits, expiresAt } (each null for none) or { error }. `sameDay`: the end day is the one already stored. */
function limitFromFields(prefix) {
  if (badNumber(`${prefix}-max`)) return { error: 'The number of scans must be a whole number, with no commas or spaces.' };
  const dayEl = $(`${prefix}-expires`);
  const max = $(`${prefix}-max`).value.trim(), fallbackRaw = $(`${prefix}-fallback`).value.trim(), day = dayEl.value;
  const fallbackUrl = fallbackRaw ? normaliseUrl(fallbackRaw) : null;
  if (fallbackRaw && !fallbackUrl) return { error: 'Enter a full web address to send people to afterwards, or leave it empty.' };
  if (max && !/^\d+$/.test(max)) return { error: 'The number of scans must be a whole number.' };
  if (max && Number(max) < 1) return { error: 'The number of scans must be 1 or more.' };
  const expiresAt = day ? expiryFromDateInput(day) : null;
  if (day && !expiresAt) return { error: 'That day is not a valid date.' };
  // A day that has passed is refused only when it was typed now. A link that has already ended keeps its day while
  // its owner gives it somewhere to send people, or changes its limit.
  const sameDay = !!day && day === dayEl.defaultValue;
  if (expiresAt && !sameDay && new Date(expiresAt) < new Date()) return { error: 'That day has already passed.' };
  return { limits: (max || fallbackUrl) ? { maxClicks: max ? Number(max) : undefined, fallbackUrl: fallbackUrl || undefined } : null, expiresAt, sameDay, any: !!(max || expiresAt) };
}

/* What people answered: one row per answer, with headed columns so "7" and "19" each say what they count. */
function answersHtml(t) {
  if (!t) return '';
  const rows = t.options.map(o => `<tr><td>${escapeHtml(o.label)}</td><td class="n">${o.count}</td>${t.guestsAsked ? `<td class="n">${o.guests}</td>` : ''}</tr>`).join('');
  const line = t.answered
    ? `${plural(t.answered, 'reply', 'replies')}${t.guestsAsked ? `, ${plural(t.guests, 'person', 'people')} in all` : ''}${t.changed ? `; ${t.changed} changed their mind` : ''}.`
    : 'Nobody has answered yet.';
  return `<div class="answers"><h4>${escapeHtml(t.question)}</h4><table class="ans"><thead><tr><th>Answer</th><th class="n">Replies</th>${t.guestsAsked ? '<th class="n">People</th>' : ''}</tr></thead><tbody>${rows}</tbody></table><p class="note" style="margin-top:8px">${escapeHtml(line)}</p></div>`;
}
/* The same, as one line. Where the question also asks how many are coming it counts people, as the list the host
   opens does ("2 in"), and says how many replies that was. */
function answersLine(t) {
  if (!t || !t.answered) return 'Nobody has answered yet';
  return t.options.map(o => `${t.guestsAsked ? o.guests : o.count} ${o.label.toLowerCase()}`).join(', ') + (t.guestsAsked ? ` · ${plural(t.answered, 'reply', 'replies')}` : '');
}
/* A calendar day that was saved as a day (campaign start and end): the API keeps it as midnight UTC. Read through the
   viewer's clock it became the day before anywhere west of Greenwich, and every Save moved it back another day. */
function dayInputValue(iso) { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(iso || '')); return m ? m[1] : ''; }
function dateInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso); if (isNaN(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/* A date picked in a form means "through the end of that day, where I am". */
function expiryFromDateInput(value) {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 23, 59, 59).toISOString();
}
function utmFromFields(prefix) {
  const get = id => ($(id) ? $(id).value.trim() : '');
  const out = {};
  if (get(`${prefix}-utm-source`)) out.utm_source = get(`${prefix}-utm-source`);
  if (get(`${prefix}-utm-medium`)) out.utm_medium = get(`${prefix}-utm-medium`);
  if (get(`${prefix}-utm-campaign`)) out.utm_campaign = get(`${prefix}-utm-campaign`);
  return out;
}
/* Where the code is printed: a short list, so places can be compared, and a few words of the owner's own. */
const PLACEMENTS = [['poster', 'Poster'], ['flyer', 'Flyer'], ['menu', 'Menu'], ['table_tent', 'Table tent'], ['packaging', 'Packaging'], ['badge', 'Badge'], ['business_card', 'Business card'], ['window', 'Shop window'], ['screen', 'Screen'], ['vehicle', 'Vehicle'], ['other', 'Somewhere else']];
const PERSONAL_LOOKING = /@|https?:\/\/|www\.|\d{6,}/;
function placementOptions(selectedKey) {
  return '<option value="">Not said</option>' + PLACEMENTS.map(([key, name]) => `<option value="${key}"${key === selectedKey ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('');
}
function placementSelection(link) {
  const raw = String(link.placement || '').trim();
  if (!raw) return { key: '', label: '' };
  const known = PLACEMENTS.find(([key, name]) => key === raw || name.toLowerCase() === raw.toLowerCase());
  return known ? { key: known[0], label: link.placementLabel || '' } : { key: 'other', label: link.placementLabel || raw };
}
function placementName(link) { const p = placementSelection(link); if (!p.key) return ''; const n = (PLACEMENTS.find(([k]) => k === p.key) || [])[1] || ''; return p.label ? `${n}, ${p.label}` : n; }

function showResult(r, { live: isLive = false } = {}) {
  lastResult = r;
  $('maker').classList.toggle('is-live', isLive);
  if (!isLive) { $('make-form').hidden = true; $('invite-form').hidden = true; $('mode-note').hidden = true; }
  $('result').classList.add('show');
  const frame = $('qr-frame'); frame.innerHTML = '';
  $('rs-host').hidden = true; $('rs-confirm').hidden = true; setStatus('rs-status', '');
  const isStatic = r.kind === 'static';
  $('rs-title').textContent = isStatic ? 'Your QR' : (r.link.invite ? 'Your invitation is live' : (r.link.status === 'held' ? 'Your QR is being checked' : 'Your QR is live'));
  $('rs-static-note').hidden = !isStatic;
  $('rs-make-dynamic').hidden = !isStatic;
  $('rs-open').hidden = isStatic;
  $('rs-copy-url').textContent = !isStatic && r.link.invite ? 'Copy link for guests' : 'Copy link'; delete $('rs-copy-url').dataset.label;
  if (isStatic) {
    frame.appendChild(qrCanvas(r.qr, 480, 2));
    $('rs-url').textContent = r.text;
    ['rs-set', 'rs-code-card', 'rs-expiry'].forEach(id => { $(id).hidden = true; });
  } else {
    const img = document.createElement('img'); img.alt = 'QR code for ' + stripScheme(r.link.shortUrl); img.src = r.qrPng; frame.appendChild(img);
    $('rs-url').textContent = stripScheme(r.link.shortUrl);
    // What was added, under the names those rows carry on the link's own page.
    const set = [];
    const night = nightValue(r.link); if (night.on) set.push(`At night: ${night.text}`);
    const lim = limitValue(r.link); if (lim.on) set.push(`Stops on its own: ${lim.text.replace(/^Stops /, '')}`);
    if (r.link.ask && !r.link.invite) set.push(`A question first: “${r.link.ask.question}”`);
    const ph = phonesValue(r.link); if (ph.on) set.push(ph.text);
    $('rs-set').hidden = !set.length; $('rs-set').innerHTML = set.map(t => `<li>${escapeHtml(t)}</li>`).join('');
    const newWorkspace = !!r.accessCode;
    if (newWorkspace) keyShown(r.accessCode, r.workspace && r.workspace.id);
    const code = r.accessCode || knownCode();
    $('rs-code-card').hidden = !code || !newWorkspace;   // a key already kept is not shown again: nothing new to keep
    if (code) {
      $('rs-code').textContent = code;
      $('rs-code-label').textContent = newWorkspace ? 'Keep your key' : 'Your key';
      $('rs-code-note').innerHTML = newWorkspace
        ? 'This key opens your link later, to change it and to see its scans. It is shown <strong>once</strong>: copy it now or email it to yourself, and keep it away from the printed QR.'
        : 'The same key as before: this link was added to the ones it already opens. Nothing new to keep.';
    }
    // One line of housekeeping, not two paragraphs at the moment of success.
    const exp = r.workspace && r.workspace.expiresAt;
    const span = CAPS.lifetimeDays >= 365 ? 'a year' : CAPS.lifetimeDays + ' days';
    const bits = [];
    if (!newWorkspace && r.workspace) bits.push(`Added to your key: ${r.workspace.links} of the ${r.workspace.linkLimit} links it can hold`);
    if (exp) bits.push(newWorkspace ? `Live until ${fmtDate(exp)}; each time you open it with your key, that becomes ${span} from then` : `live until ${fmtDate(exp)}`);
    $('rs-expiry').hidden = !bits.length; $('rs-expiry').textContent = bits.length ? bits.join(' · ') + '.' : '';
    wsStale = true;
  }
  resultButtons(); lvPaint(); paintOpts();
  // Beside the QR on the live card there is room for one word each; the address they act on is right above them.
  [['rs-copy-url', 'Copy', 'Copy link'], ['rs-dl-png', 'Download', 'Download QR']].forEach(([id, short, full]) => { const b = $(id); if (isLive) { delete b.dataset.label; b.textContent = short; b.setAttribute('aria-label', full); } else { b.removeAttribute('aria-label'); if (id === 'rs-dl-png') b.textContent = full; } });
  $('rs-steps').hidden = $('rs-code-card').hidden; $('rs-email-btn').hidden = $('rs-code-card').hidden || !CAPS.email; $('rs-email-form').hidden = true;
  if (isLive) return;   // the form is still there and still has the cursor
  $('maker').scrollIntoView({ behavior: glide(), block: 'start' });
  // The form that had the focus is gone: the result takes it, so a keyboard or a screen reader is not left on nothing.
  $('rs-title').focus({ preventScroll: true });
}
function resetMaker() {
  closeResult();
  $('mk-url').value = '';
  OPTS.forEach(k => setOpt(k, false));
  ['mk-night-url', 'mk-max', 'mk-expires', 'mk-fallback', 'mk-ios', 'mk-android', 'mk-ask-q', 'mk-ask-o3'].forEach(id => { $(id).value = ''; });
  $('mk-ask-o1').value = 'Yes'; $('mk-ask-o2').value = 'No'; $('mk-ask-guests').checked = false;
  if (kind !== 'invite') $('mk-url').focus({ preventScroll: true });
}

$('make-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!urlNow()) { setAlert('mk-alert', 'error', 'Enter a full web address, like https://your-site.com/menu'); $('mk-url').focus(); return; }
  liveQueue(true);
});

$('rs-copy-url').addEventListener('click', () => { keepLive(); copyText(lastResult.kind === 'static' ? lastResult.text : lastResult.link.shortUrl, $('rs-copy-url')); });
$('rs-dl-png').addEventListener('click', async () => {
  if (!lastResult) return;
  keepLive();
  if (lastResult.kind === 'static') { qrCanvas(lastResult.qr, 1024, 2).toBlob(b => download('kaaylink-qr.png', b), 'image/png'); return; }
  const b64 = String(lastResult.qrPng).split(',')[1] || '';
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  download(`kaaylink-${lastResult.link.code}.png`, new Blob([bytes], { type: 'image/png' }));
});
$('qr-frame').addEventListener('contextmenu', () => keepLive());   // a long press to save the picture
/* Email it to me: the server makes a fresh key and sends it; the one on screen changes to match. */
$('rs-email-btn').addEventListener('click', () => { const f = $('rs-email-form'); f.hidden = !f.hidden; $('rs-email-btn').setAttribute('aria-expanded', String(!f.hidden)); if (!f.hidden) $('rs-email-input').focus({ preventScroll: true }); });
$('rs-email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const address = $('rs-email-input').value.trim(); if (!address) return $('rs-email-input').focus();
  keepLive(); $('rs-email-send').disabled = true;
  const { ok, data } = await ownerApi('/email', { method: 'POST', body: { email: address } });
  $('rs-email-send').disabled = false;
  if (!ok) { setStatus('rs-status', friendly(data, 'Could not send.'), 'err'); return; }
  saveGuestSession(data.session, data.workspace); keyShown(data.accessCode, (data.workspace || {}).id);
  if (lastResult && lastResult.accessCode) lastResult.accessCode = data.accessCode;
  $('rs-code').textContent = data.accessCode; $('rs-email-form').hidden = true; $('rs-email-btn').setAttribute('aria-expanded', 'false');
  const sent = data.emailDelivery === 'sent';
  if (sent) markCodeSaved();
  setStatus('rs-status', sent ? `Sent to ${address}. The key above is the new one; it is the one in the email.` : `The email to ${address} could not be sent yet. The key above is the new one: copy it now.`, sent ? 'ok' : 'err');
});
$('rs-copy-code').addEventListener('click', async () => { keepLive(); if (await copyText($('rs-code').textContent, $('rs-copy-code'))) { markCodeSaved(); setStatus('rs-status', KEPT_NOTE.copy, 'ok'); } });
$('rs-confirm-copy').addEventListener('click', async () => { if (await copyText($('rs-code').textContent, $('rs-confirm-copy'))) { markCodeSaved(); setStatus('rs-status', KEPT_NOTE.copy, 'ok'); } });
/* What the visitor was doing when the key warning stopped them; "I have it, continue" goes on with it. */
let afterKeyKept = null;
function warnKey(then) { afterKeyKept = then || null; $('rs-confirm').hidden = false; $('rs-confirm').scrollIntoView({ behavior: glide(), block: 'nearest' }); }
$('rs-confirm-go').addEventListener('click', () => { markCodeSaved(); const go = afterKeyKept; afterKeyKept = null; if (go) go(); });
$('rs-another').addEventListener('click', () => {
  // Not letting anyone walk away from a key they have not kept.
  if (!codeSaved) { warnKey(() => $('rs-another').click()); return; }
  resetMaker(); $('make').scrollIntoView({ behavior: glide() });
});
$('rs-make-dynamic').addEventListener('click', () => {
  const url = lastResult && lastResult.kind === 'static' ? lastResult.text : '';
  closeResult(); setKind('link'); $('mk-url').value = url; $('mk-url').focus(); liveQueue(true);
});
/* From the result to the new link's own page, at a named row if one was asked for. */
function openMadeLink(row) {
  keepLive();
  if (!codeSaved) { warnKey(() => openMadeLink(row)); return; }
  pendingOpen = lastResult && lastResult.link ? lastResult.link.code : null; pendingRow = row || null; wsStale = true;
  if (location.hash === '#manage') route(); else location.hash = '#manage';
}
$('rs-open').addEventListener('click', () => openMadeLink(null));
/* A button that shows and hides a small form says which, for a screen reader. */
function toggleForm(btnId, formId, focusId) {
  const form = $(formId); form.hidden = !form.hidden;
  $(btnId).setAttribute('aria-expanded', String(!form.hidden));
  if (!form.hidden) $(focusId).focus();
}

/* ══════════════════════════════════════════════════════════════════════
   MY LINKS
   ══════════════════════════════════════════════════════════════════════ */
let wsLinks = [];
let wsMeta = null;
let openCode = null;
let arriving = true;      // true until My links has been shown once in this visit (and again after signing out)

$('mg-lost').addEventListener('click', () => toggleForm('mg-lost', 'recover-form', 'rc-email'));
const keyShape = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
$('code-form').addEventListener('submit', async (e) => {
  e.preventDefault(); setAlert('mg-alert');
  const code = $('mg-code').value.trim(); if (!code) return;
  const example = demoCodeOf(code);
  if (example) { $('mg-code').value = ''; location.hash = '#examples'; openExample(example); return; }
  const btn = $('mg-submit'); btn.disabled = true; btn.textContent = 'Checking…';
  const { ok, data } = await guestApi('/session', { method: 'POST', body: { accessCode: code }, session: '' });
  btn.disabled = false; btn.textContent = 'Open';
  if (!ok) { setAlert('mg-alert', 'error', friendly(data, 'Could not open your links.')); return; }
  saveGuestSession(data.session, data.workspace);
  // A key this tab remembered from earlier is shown as "Your key" only if it is the one that just worked: a key
  // replaced by email or on another device must not be offered as if it were still good.
  const kept = rawCode(); if (kept && keyShape(kept.code) !== keyShape(code)) { forgetCode(); codeSaved = true; }
  $('mg-code').value = '';
  await openWorkspaceFromSession(data.revivedLinks);
});
$('recover-form').addEventListener('submit', async (e) => {
  e.preventDefault(); setAlert('rc-alert');
  const address = $('rc-email').value.trim(); if (!address) return;
  const rbtn = e.submitter || $('recover-form').querySelector('button[type="submit"]'); if (rbtn) rbtn.disabled = true;
  const { ok, data } = await guestApi('/recover', { method: 'POST', body: { email: address }, session: '' });
  if (rbtn) rbtn.disabled = false;
  if (!ok) { setAlert('rc-alert', 'error', friendly(data, 'We could not reach kaay.link, so no key was sent. Your current key still works.')); return; }
  if (data.emailConfigured === false) { setAlert('rc-alert', 'error', 'Email is not working right now, so no key was sent. Your current key still works. Try again later.'); return; }
  setAlert('rc-alert', 'success', 'If that address is attached to a key, a new key is on its way. Your old key keeps working until you use the new one.');
});

/* Read the owner's links again without touching what is on screen. */
async function readLinks() {
  const { ok, status, data } = await guestApi('/workspace');
  if (!ok) return { ok, status, data };
  wsLinks = data.links; wsMeta = data.workspace; wsStale = false;
  return { ok, data };
}
async function openWorkspaceFromSession(revived) {
  if (!guestSession() || sample) return false;
  const r = await readLinks();
  if (!r.ok) {
    if (r.status === 401 || (r.data && r.data.code === 'WORKSPACE_DISABLED')) { sessionEnded(); }
    else { renderWorkspace(null); setAlert('mg-alert', 'error', friendly(r.data, 'Could not reach your links right now. Try again in a moment.')); }
    return false;
  }
  if (r.data.readOnly) { clearGuestSession(); renderWorkspace(null); return false; }
  renderWorkspace(wsMeta, revived);
  // A link asked for by name (from the result panel, or the one this tab had open before a reload) opens. So does
  // the only link there is, once, on arriving: someone with one QR came for that QR. After that the list is the
  // list (deleting a link must not open another). While a key is on screen that has not been kept, nothing opens
  // by itself: a link's page would cover the only copy of it.
  const fromHistory = arriving && codeSaved && history.state && history.state.link ? history.state.link : null;
  const want = pendingOpen || fromHistory || (arriving && codeSaved && !openCode && wsLinks.length === 1 ? wsLinks[0].code : null); pendingOpen = null; arriving = false;
  if (want && wsLinks.some(l => l.code === want)) await openDetail(want);
  else if (openCode && wsLinks.some(l => l.code === openCode)) await openDetail(openCode);
  else if (history.state && history.state.link) { try { history.replaceState(null, '', '#manage'); } catch {} }   // a link that is gone
  if (pendingRow) { const r = pendingRow; pendingRow = null; if ($('detail').querySelector(`.row[data-row="${r}"]`)) openRow(r); }
  return true;
}
function stateChip(l) {
  if (l.status === 'blocked') return '<span class="st off">Blocked</span>';
  if (l.status === 'held') return '<span class="st wait">Being checked</span>';
  if (!l.enabled) return '<span class="st off">Paused</span>';
  return '<span class="st">Live</span>';
}
function showList() { openCode = null; const d = $('detail'); if (d) { d.hidden = true; delete d.dataset.code; } const c = $('ws-chrome'); if (c) c.hidden = false; }
/* "All my links", pressed on a link's page. Opening that page added a step to the browser's history, so going back
   to the list is the browser's Back; the phone's own Back button does the same and no longer leaves the site. */
function backToList() { if (history.state && history.state.link) history.back(); else showList(); }
window.addEventListener('popstate', (e) => {
  if (location.hash !== '#manage' || sample || $('workspace').hidden) return;
  const code = e.state && e.state.link;
  if (code) { if (openCode !== code && wsLinks.some(l => l.code === code)) openDetail(code); }
  else if (openCode) { showList(); window.scrollTo(0, 0); }
});
function renderWorkspace(ws, revived) {
  $('manage-enter').hidden = !!ws; $('workspace').hidden = !ws;
  if (!ws) { showList(); arriving = true; return; }
  $('ws-meta').innerHTML = `<b>${ws.links}</b> of the ${ws.linkLimit} links a free key can hold${revived ? ` · <b>${plural(revived, 'link')} brought back to life</b>` : ''}`;
  const span = ws.lifetimeDays >= 360 ? 'a year' : `${Math.round(ws.lifetimeDays / 30)} months`;
  $('ws-lifetime').textContent = `Your links are live until ${fmtDate(ws.expiresAt)}; each time you open them with your key, that becomes ${span} from then. `
    + (ws.hasEmail ? `A new key can be emailed to ${ws.email}.` : 'No email is attached, so a lost key cannot be replaced.');
  $('ws-email').textContent = ws.hasEmail ? 'Email me a new key' : 'Attach my email';
  $('ws-email-help').textContent = (ws.hasEmail ? 'Makes a new key and emails it.' : 'Attaching an email makes a new key and emails it.') + ' The key you hold now stops working; the new one is also shown here. After that, a lost key can be replaced by email.';
  const kc = knownCode();
  if (kc && $('ws-code-card').hidden) showWsCode(kc, 'Your key', codeSaved ? 'Still in this tab until you close it.' : 'Not kept yet, and it is in this tab only. Copy it or save it as a picture: it cannot be shown again.', false);
  if (!kc) $('ws-code-card').hidden = true;
  const list = $('links-list'); list.innerHTML = '';
  if (!wsLinks.length) list.innerHTML = '<p class="note">No links yet. Press Make another to make the first.</p>';
  wsLinks.forEach(l => {
    const row = document.createElement('button'); row.type = 'button'; row.className = 'link-row'; row.dataset.code = l.code;
    const dest = l.invite ? 'an invitation' : '→ ' + stripScheme((l.destinations && (l.destinations.web || l.destinations.ios || l.destinations.android)) || '');
    row.innerHTML = `<span><span class="link-title">${escapeHtml((l.invite && l.invite.title) || l.title || stripScheme(l.shortUrl))}${stateChip(l)}</span><span class="link-sub">${escapeHtml(stripScheme(l.shortUrl))} ${l.invite ? '· ' : ''}${escapeHtml(dest)}</span></span><span class="link-count">${l.clickCount}<small>${l.clickCount === 1 ? 'scan' : 'scans'}</small></span>`;
    row.addEventListener('click', () => openDetail(l.code));
    list.appendChild(row);
  });
  if (wsLinks.length > 1) loadOverview(ws); else $('ws-overview').hidden = true;
  if (openCode && !wsLinks.some(l => l.code === openCode)) showList();
}

/* ══════════════════════════════════════════════════════════════════════
   ONE LINK'S PAGE
   Every feature is a row: its name, what it is set to, and one word that
   says what pressing it does. A row opens in place with its own Save.
   ══════════════════════════════════════════════════════════════════════ */
const { ptOf, ptOfLost, tallyOf, viewsHtml, mountViews, renderInsights, renderActionCenter, renderWorkspaceQueue } = window.KortexViews;
if (window.KortexViews.setPlain) window.KortexViews.setPlain(true);   // this page speaks plainly

/* One of the last few scans, in a word a phone owner would use. */
const scanDevice = (s) => /ios|iphone|ipad/i.test(s.os || '') ? (s.deviceType === 'tablet' ? 'iPad' : 'iPhone') : /android/i.test(s.os || '') ? 'Android' : s.deviceType === 'desktop' ? 'computer' : (s.deviceType || 'unknown device');
const destOf = (link) => (link.destinations && link.destinations.web) || '';
const nightWindowOf = (schedule) => (schedule && schedule.windows && (schedule.windows.find(w => w.label === 'night') || schedule.windows[0])) || null;
function nightValue(link) {
  const w = nightWindowOf(link.schedule);
  return w ? { on: true, text: `${clock(w.start)} to ${clock(w.end)} → ${stripScheme(w.url)}` } : { on: false, text: 'Off: the same address day and night' };
}
function limitValue(link) {
  const parts = [];
  if (link.limits && link.limits.maxClicks) parts.push(`after ${plural(link.limits.maxClicks, 'scan')}`);
  if (link.expiresAt && !link.invite) parts.push(`on ${fmtDate(link.expiresAt)}`);
  if (!parts.length) return { on: false, text: 'Off: it never stops' };
  const then = link.limits && link.limits.fallbackUrl ? `, then sends people to ${stripScheme(link.limits.fallbackUrl)}` : ', then shows a plain page saying it has ended';
  return { on: true, text: `Stops ${parts.join(' and ')}${then}` };
}
function askValue(link, answers) {
  if (!link.ask) return { on: false, text: 'Off: a scan goes straight to the page' };
  return { on: true, text: `“${link.ask.question}” · ${answers && answers.answered ? plural(answers.answered, 'answer') : 'no answers yet'}` };
}
function phonesValue(link) {
  const d = link.destinations || {}, parts = [];
  if (d.ios) parts.push(`iPhone → ${stripScheme(d.ios)}`);
  if (d.android) parts.push(`Android → ${stripScheme(d.android)}`);
  return parts.length ? { on: true, text: parts.join(' · ') } : { on: false, text: 'Off: every phone goes to the same address' };
}
function shareValue(link) {
  return link.shared ? { on: true, text: `Shared, read-only, ${link.shareExpiresAt ? `until ${fmtDate(link.shareExpiresAt)}` : 'with no end date'}` } : { on: false, text: 'Off: only you can see them' };
}
function campaignValue(link) {
  const bits = [];
  const place = placementName(link); if (place) bits.push(place);
  const utm = link.utm || {}; const tags = [utm.utm_source, utm.utm_medium, utm.utm_campaign].filter(Boolean); if (tags.length) bits.push(`tags ${tags.join(', ')}`);
  if (link.economics && link.economics.printCost != null) bits.push(`print cost ${link.economics.printCost}${link.economics.currency ? ' ' + link.economics.currency : ''}`);
  if (link.campaignWindow && (link.campaignWindow.startAt || link.campaignWindow.endAt)) bits.push(`${dayInputValue(link.campaignWindow.startAt) || '…'} to ${dayInputValue(link.campaignWindow.endAt) || '…'}`);
  return bits.length ? { on: true, text: bits.join(' · ') } : { on: false, text: 'Not said. Where it is printed, tags for your own analytics, what the print cost' };
}

const field = (id, label, attrs, value) => `<div class="field"><label class="field-label" for="${id}">${label}</label><input class="field-input" id="${id}" ${attrs} value="${escapeHtml(value == null ? '' : value)}"></div>`;
const rowStatus = (id) => `<p class="status" id="dt-status-${id}" hidden></p>`;
const helpUnder = (text) => `<p class="field-help" style="margin:-10px 0 14px">${text}</p>`;
/* Every time zone the browser knows, offered as you type (made once, for whichever row asks first). */
function zoneList() {
  if ($('tz-list')) return;
  let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch {}
  const dl = document.createElement('datalist'); dl.id = 'tz-list';
  dl.innerHTML = zones.map(z => `<option value="${escapeHtml(z)}"></option>`).join('');
  document.body.appendChild(dl);
}

/* The rows. `for`: 'link' (not on an invitation), 'invite' (only on one), or both when absent. `group` gathers a
   link's rows under two small headings, so the three used every week come first.
   value(c) → { on, text }; body(c) → the row's fields; bindDetail wires them after the page is drawn.
   A row's name is that feature's one name everywhere: on the maker's add-ons, in the front page's list, here. */
const GROUPS = { rules: 'Rules for a scan', records: 'Sharing and records' };
const ROWS = [
  { id: 'guests', for: 'invite', name: 'Guests', go: 'See',
    value: (c) => ({ on: !!(c.data.answers && c.data.answers.answered), text: answersLine(c.data.answers) }),
    body: (c) => `${answersHtml(c.data.answers)}<p class="hint">The guest list has every name. From it you let people in, take them off, close the answers, and download the list. It opens in a new tab.</p><div class="btn-row" style="margin-top:12px"><button type="button" class="btn small" data-host>Open the guest list</button></div>${rowStatus('guests')}` },
  { id: 'invite', for: 'invite', name: 'The invitation', go: 'Change',
    value: (c) => ({ on: true, text: window.KaayInvite ? window.KaayInvite.summary(c.link) : (c.link.invite && c.link.invite.title) || '' }),
    body: (c) => (window.KaayInvite ? window.KaayInvite.editorHtml(c.link) : '<p class="note">The invitation cannot be changed from this page right now.</p>') + rowStatus('invite') },
  { id: 'goes', for: 'link', name: 'Goes to', go: 'Change',
    value: (c) => ({ on: true, text: stripScheme(destOf(c.link)) }),
    body: (c) => `<div class="lp-goes">${field('dt-url', 'Goes to', 'type="url" inputmode="url"' + (c.readOnly ? ' readonly' : ''), destOf(c.link))}<button type="button" class="btn small" data-save="goes">Save</button></div><p class="hint" style="margin-top:6px">Every scan goes here from the moment you save. The QR does not change.</p>${rowStatus('goes')}` },
  { id: 'scans', name: 'Scans', go: 'See',
    value: (c) => { const n = (c.a.points || []).length, life = c.data.lifetime.clicks; return { on: life > 0, text: life ? `${n} in the last ${c.days} days${life > n ? ` · ${life} in all` : ''} · last scan ${fmtAgo(c.data.lifetime.lastClickedAt)}` : 'None yet. Scan it once with your own phone to try it' }; },
    body: (c) => `<div id="dt-scans"></div>
      ${(c.a.recentScans || []).length ? `<div class="mini-list"><h4>The last few</h4><ul>${c.a.recentScans.slice(0, 5).map(s => `<li><span>${fmtAgo(s.at)} · ${escapeHtml(scanDevice(s))}</span><b>${escapeHtml(window.KortexViews.placeName(s.country))}</b></li>`).join('')}</ul></div>` : ''}
      <p class="hint" style="margin:12px 0">Each scan is kept for ${c.days} days; the total is kept for good. The CSV has every scan, one per line.</p>
      <div class="btn-row"><button type="button" class="btn second small" id="dt-csv">Download as CSV</button></div>${rowStatus('scans')}` },
  { id: 'qr', name: 'QR code', go: 'Open',
    value: () => ({ on: true, text: 'PNG or SVG, in your own colours' }),
    body: (c) => c.live ? `<div class="qr-frame"><img alt="QR code for ${escapeHtml(stripScheme(c.link.shortUrl))}" id="dt-qr-img" src="${escapeHtml(qrSrc(c.link.qrUrl))}"></div>
      <div class="field-row"><div class="field"><label class="field-label" for="dt-ink">QR colour</label><input class="field-input" id="dt-ink" type="color" value="#000000"></div><div class="field"><label class="field-label" for="dt-paper">Background</label><input class="field-input" id="dt-paper" type="color" value="#ffffff"></div></div>
      <p class="hint" id="dt-colour-note" style="margin:-6px 0 14px">Keep the QR dark and the background light, or phones struggle.</p>
      <div class="btn-row"><a class="btn small" id="dt-png" href="${escapeHtml(qrSrc(c.link.qrUrl))}?size=1024" target="_blank" rel="noopener">Open the PNG</a><a class="btn second small" id="dt-svg" href="${escapeHtml(qrSrc(c.link.qrUrl).replace(/\.png$/, '.svg'))}" target="_blank" rel="noopener">Open the SVG</a></div>
      <p class="hint" style="margin-top:10px">Both open at print size, in the colours chosen here. An SVG stays sharp at any size, for a printer or a sign maker.</p>`
      : '<p class="note">The QR picture is here once the link is live.</p>' },
  { id: 'night', for: 'link', group: 'rules', name: 'At night', go: 'Change',
    value: (c) => nightValue(c.link),
    body: (c) => { const w = nightWindowOf(c.link.schedule), tz = (c.link.schedule && c.link.schedule.timezone) || browserTz(); return `<p class="hint">Between these hours a scan goes to the night address instead.</p>${field('dt-night-url', 'Night address', 'type="url" inputmode="url" placeholder="https://your-site.com/closed"', w ? w.url : '')}
      <div class="field-row">${field('dt-night-start', 'Night starts', 'type="time"', w ? w.start : '18:00')}${field('dt-night-end', 'Night ends', 'type="time"', w ? w.end : '06:00')}</div>
      ${field('dt-tz', 'Time zone', 'list="tz-list" spellcheck="false" autocapitalize="off" autocomplete="off"', tz)}${helpUnder('The hours follow this clock. Type a city to change it.')}
      <div class="btn-row"><button type="button" class="btn small" data-save="night">Save</button>${w ? '<button type="button" class="btn second small" data-clear="night">Turn it off</button>' : ''}</div>${rowStatus('night')}`; } },
  { id: 'limit', for: 'link', group: 'rules', name: 'Stops on its own', go: 'Change',
    value: (c) => limitValue(c.link),
    body: (c) => `<p class="hint">After a number of scans, or at the end of a day. Either, both or neither.</p><div class="field-row stack">${field('dt-max', 'Stop after', 'type="number" min="1" step="1" inputmode="numeric" placeholder="No limit"', c.link.limits && c.link.limits.maxClicks ? c.link.limits.maxClicks : '')}${field('dt-expires', 'Or end on', 'type="date"', dateInputValue(c.link.expiresAt))}</div>
      ${field('dt-fallback', 'Then send to', 'type="url" inputmode="url" placeholder="Empty for a plain page"', (c.link.limits && c.link.limits.fallbackUrl) || '')}
      <div class="btn-row"><button type="button" class="btn small" data-save="limit">Save</button>${limitValue(c.link).on ? '<button type="button" class="btn second small" data-clear="limit">Remove the limit</button>' : ''}</div>${rowStatus('limit')}` },
  { id: 'ask', for: 'link', group: 'rules', name: 'A question first', go: 'Change',
    value: (c) => askValue(c.link, c.data.answers),
    body: (c) => { const a = c.link.ask; return `${a ? answersHtml(c.data.answers) : ''}<p class="hint">Asked before the page opens; people can skip it. The answers are listed for you.</p>
      ${field('dt-ask-q', 'The question', 'maxlength="120" placeholder="Are you coming?"', a ? a.question : '')}
      <div class="field-row">${field('dt-ask-o1', 'Answer one', 'maxlength="24"', a && a.options[0] ? a.options[0].label : 'Yes')}${field('dt-ask-o2', 'Answer two', 'maxlength="24"', a && a.options[1] ? a.options[1].label : 'No')}</div>
      ${field('dt-ask-o3', 'Answer three', 'maxlength="24" placeholder="Optional"', a && a.options[2] ? a.options[2].label : '')}
      <label class="check" style="margin:-6px 0 12px"><input type="checkbox" id="dt-ask-guests"${a && a.guests !== false ? ' checked' : ''}> Also ask how many are coming</label>
      <div class="btn-row"><button type="button" class="btn small" data-save="ask">${a ? 'Save' : 'Start asking'}</button>${a ? '<button type="button" class="btn second small" data-host>Open the answers</button><button type="button" class="btn danger small" data-clear="ask">Stop asking</button>' : ''}</div>
      ${a ? '<p class="hint" style="margin-top:10px">Stopping deletes the answers collected so far.</p>' : ''}${rowStatus('ask')}`; } },
  { id: 'phones', for: 'link', group: 'rules', name: 'iPhone and Android', go: 'Change',
    value: (c) => phonesValue(c.link),
    body: (c) => `<p class="hint">For an app: send each phone to its own store. Leave one empty and that phone goes to the main address.</p>${field('dt-ios', 'iPhones go to', 'type="url" inputmode="url" placeholder="The main address"', (c.link.destinations && c.link.destinations.ios) || '')}${field('dt-android', 'Android goes to', 'type="url" inputmode="url" placeholder="The main address"', (c.link.destinations && c.link.destinations.android) || '')}
      <div class="btn-row"><button type="button" class="btn small" data-save="phones">Save</button></div>${rowStatus('phones')}` },
  { id: 'test', for: 'link', group: 'rules', name: 'Test a scan', go: 'Try',
    value: () => ({ on: false, text: 'See where a phone would land at any hour, before you print' }),
    body: () => `<div class="field-row stack"><div class="field"><label class="field-label" for="dt-sim-platform">Phone</label><select class="field-select" id="dt-sim-platform"><option value="ios">iPhone</option><option value="android">Android</option><option value="web">Computer</option></select></div>
      <div class="field"><label class="field-label" for="dt-sim-at">Day and time</label><input class="field-input" id="dt-sim-at" type="datetime-local" value="${escapeHtml(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16))}"></div></div>
      <div class="btn-row"><button type="button" class="btn small" id="dt-sim-go">Show where it goes</button></div><div id="dt-sim-out" class="sim-out" aria-live="polite"></div>` },
  { id: 'share', group: 'records', name: 'Show someone the numbers', go: 'Open',
    value: (c) => shareValue(c.link),
    body: (c) => `<p class="hint">A read-only page of this link's scans at a private address. Whoever has the address can read it; nothing else.</p>
      ${c.reveal ? `<div class="share-box"><div class="short-line"><span class="short-url">${escapeHtml(c.reveal.shareUrl)}</span><button type="button" class="link" id="dt-share-copy">Copy</button></div><p class="note" style="margin-top:6px">Shown once${c.reveal.expiresAt ? `; it works until ${fmtDate(c.reveal.expiresAt)}` : ''}.</p></div>` : (c.link.shared ? `<p class="note">It is shared ${c.link.shareExpiresAt ? `until ${fmtDate(c.link.shareExpiresAt)}` : 'with no end date'}. The address was shown once; a new one replaces it.</p>` : '')}
      <div class="btn-row" style="margin-top:12px">${c.link.shared ? '<button type="button" class="btn small" id="dt-share-rotate">Make a new address</button><button type="button" class="btn second small" id="dt-share">Stop sharing</button>' : '<button type="button" class="btn small" id="dt-share">Make the address</button>'}</div>${rowStatus('share')}` },
  { id: 'name', for: 'link', group: 'records', name: 'Its name', go: 'Change',
    value: (c) => ({ on: !!c.link.title, text: c.link.title || 'No name. A name helps when you have several' }),
    body: (c) => `${field('dt-title', 'Name', 'maxlength="120" placeholder="Menu, front window"', c.link.title || '')}${helpUnder('Only you see it.')}<div class="btn-row"><button type="button" class="btn small" data-save="name">Save</button></div>${rowStatus('name')}` },
  { id: 'campaign', for: 'link', group: 'records', name: 'For a campaign', go: 'Change',
    value: (c) => campaignValue(c.link),
    body: (c) => { const p = placementSelection(c.link); return `<p class="hint">All optional. Say where it is printed to compare places; add tags if you read your own analytics; add costs and dates to see whether the print paid for itself.</p>
      <div class="field-row"><div class="field"><label class="field-label" for="dt-placement">Printed on</label><select class="field-select" id="dt-placement">${placementOptions(p.key)}</select></div><div class="field" id="dt-placement-label-field"${p.key ? '' : ' hidden'}><label class="field-label" for="dt-placement-label">Which one</label><input class="field-input" id="dt-placement-label" maxlength="40" placeholder="Front window" value="${escapeHtml(p.label)}"></div></div>
      <div class="field-row">${field('dt-utm-source', 'Source tag', 'maxlength="100" placeholder="poster"', (c.link.utm && c.link.utm.utm_source) || '')}${field('dt-utm-medium', 'Medium tag', 'maxlength="100" placeholder="qr"', (c.link.utm && c.link.utm.utm_medium) || '')}</div>
      ${field('dt-utm-campaign', 'Campaign tag', 'maxlength="100" placeholder="spring-fair"', (c.link.utm && c.link.utm.utm_campaign) || '')}
      <div class="field-row">${field('dt-print-cost', 'Print cost', 'type="number" min="0" step="0.01" inputmode="decimal"', c.link.economics && c.link.economics.printCost != null ? c.link.economics.printCost : '')}${field('dt-value', 'One visit&rsquo;s worth', 'type="number" min="0" step="0.01" inputmode="decimal"', c.link.economics && c.link.economics.valuePerVisit != null ? c.link.economics.valuePerVisit : '')}</div>
      ${field('dt-currency', 'Currency', 'maxlength="3" spellcheck="false" placeholder="USD"', (c.link.economics && c.link.economics.currency) || '')}
      <div class="field-row stack">${field('dt-camp-start', 'Campaign starts', 'type="date"', dayInputValue(c.link.campaignWindow && c.link.campaignWindow.startAt))}${field('dt-camp-end', 'Campaign ends', 'type="date"', dayInputValue(c.link.campaignWindow && c.link.campaignWindow.endAt))}</div>
      <div class="btn-row"><button type="button" class="btn small" data-save="campaign">Save</button></div>${rowStatus('campaign')}`; } },
];

/* ── a finding may offer a fix: it opens the right row with the fix typed in ── */
let pendingAction = null;
const PREFILL_FIELDS = {
  'limits.maxClicks': 'dt-max', 'limits.fallbackUrl': 'dt-fallback', expiresAt: 'dt-expires',
  iosDestination: 'dt-ios', androidDestination: 'dt-android', placement: 'dt-placement', enabled: 'dt-toggle',
  'utm.utm_source': 'dt-utm-source', 'utm.utm_medium': 'dt-utm-medium', 'utm.utm_campaign': 'dt-utm-campaign'
};
function prefillEntries(prefill) {
  const out = [];
  const walk = (value, path) => {
    if (value && typeof value === 'object' && path !== 'schedule') { Object.entries(value).forEach(([k, v]) => walk(v, path ? `${path}.${k}` : k)); return; }
    Object.entries(PREFILL_FIELDS).filter(([p]) => p === path || p.startsWith(`${path}.`)).forEach(([, id]) => out.push([id, value ?? '']));
  };
  walk(prefill || {}, '');
  return out;
}
function applyPrefill(prefill) {
  const lit = prefillEntries(prefill).map(([id, value]) => {
    const el = $(id);
    if (el && el.tagName !== 'BUTTON') { el.value = id === 'dt-expires' ? dateInputValue(value) : String(value); el.dispatchEvent(new Event('change')); }
    return el;
  }).filter(Boolean);
  if (prefill && prefill.schedule !== undefined) {
    const w = nightWindowOf(prefill.schedule);
    $('dt-night-url').value = w ? w.url : ''; $('dt-night-start').value = w ? w.start : '18:00'; $('dt-night-end').value = w ? w.end : '06:00'; $('dt-tz').value = (prefill.schedule && prefill.schedule.timezone) || browserTz();
    lit.push($('dt-night-url'));
  }
  if (!lit.length) return null;
  lit.forEach(el => el.classList.add('prefill-hl'));
  const row = lit[0].closest('.row');
  if (row) openRow(row.dataset.row); else lit[0].scrollIntoView({ behavior: glide(), block: 'center' });
  setTimeout(() => lit[0].focus({ preventScroll: true }), 300);
  return row ? row.dataset.row : null;
}
function actOnFinding(code, finding, { dismissed } = {}) {
  if (!finding) return;
  const action = finding.action;
  // A finding that carries no action can still be dismissed, by its own key.
  if (dismissed) { dismissFinding(code, action ? { type: action.type } : { key: finding.key }, dismissed); return; }
  if (!action) return;
  if (action.type === 'REQUEST_REVIEW') { location.href = `https://kaayko.com/kortex/appeal?code=${encodeURIComponent(code)}`; return; }
  const prefill = action.prefill || {};
  const viaToggle = prefill.enabled !== undefined;
  const rowId = applyPrefill(prefill);
  // The fix is remembered with the row it was typed into: saving some other row is not "the fix applied".
  pendingAction = rowId || viaToggle ? { code, type: action.type, viaToggle, row: rowId } : null;
  if (rowId) setStatus(`dt-status-${rowId}`, `${action.label}: typed in for you. Save it and the next week will say whether it helped.`, '');
}
async function dismissFinding(code, what, dismissed) {
  const { ok, data } = await guestApi(`/links/${encodeURIComponent(code)}/actions`, { method: 'POST', body: { ...what, applied: false, dismissed } });
  if (!ok) { setStatus('dt-status-scans', friendly(data, 'Could not record that.'), 'err'); return; }
  await openDetail(code);
}
/* After a change lands: the pending fix, if it was the one just applied, is noted so its effect can be read later. */
async function recordApplied(code, viaToggle, row) {
  if (!pendingAction || pendingAction.code !== code || pendingAction.viaToggle !== viaToggle) return true;
  if (!viaToggle && pendingAction.row !== row) return true;
  const { type } = pendingAction; pendingAction = null;
  const { ok } = await guestApi(`/links/${encodeURIComponent(code)}/actions`, { method: 'POST', body: { type, applied: true } });
  return ok;
}

/* A question asked on the page, under the button that raised it, instead of a browser pop-up. Resolves true on yes. */
function askHere(btn, text, yes, no = 'Cancel') {
  return new Promise((done) => {
    document.querySelectorAll('.ask-here').forEach(b => b.remove());
    const box = document.createElement('div'); box.className = 'confirm ask-here'; box.setAttribute('role', 'group'); box.style.marginTop = '12px';
    box.innerHTML = `<p>${escapeHtml(text)}</p><div class="btn-row"><button type="button" class="btn second small ask-no">${escapeHtml(no)}</button><button type="button" class="btn danger small ask-yes">${escapeHtml(yes)}</button></div>`;
    (btn.closest('.btn-row') || btn).insertAdjacentElement('afterend', box);
    const end = (v) => { box.remove(); if (!v) btn.focus({ preventScroll: true }); done(v); };
    box.querySelector('.ask-yes').addEventListener('click', () => end(true));
    box.querySelector('.ask-no').addEventListener('click', () => end(false));
    box.scrollIntoView({ behavior: glide(), block: 'nearest' }); box.querySelector('.ask-no').focus({ preventScroll: true });
  });
}
function openRow(id, { scroll = true } = {}) {
  const box = $('detail');
  box.querySelectorAll('.row').forEach(r => setRow(r, r.dataset.row === id));
  const row = box.querySelector(`.row[data-row="${id}"]`);
  if (row && scroll) row.scrollIntoView({ behavior: glide(), block: 'nearest' });
  // The cursor goes to the row's first field, where there is a keyboard to use it; on a touch screen that would raise
  // the keyboard over the row the owner has not read yet.
  if (row && (row.classList.contains('flat') || !TOUCH)) { const f = row.querySelector(row.classList.contains('flat') ? 'input' : '.row-body input:not([type=hidden]):not([readonly]):not([disabled]), .row-body select, .row-body textarea'); if (f && row.dataset.open === 'true') f.focus({ preventScroll: true }); }
  const qb = box.querySelector('[data-open-qr]'); if (qb) qb.setAttribute('aria-expanded', String(id === 'qr'));
}
function setRow(row, open) {
  row.dataset.open = String(open);
  if (row.classList.contains('flat')) return;                 // the address field is always there
  const head = row.querySelector('.row-head'), body = row.querySelector('.row-body');
  body.hidden = !open; if (!head) return;                     // a tool (the QR's colours) is opened from the head of the page
  head.setAttribute('aria-expanded', String(open));
  row.querySelector('.row-go').textContent = open ? 'Close' : row.dataset.go;
}

let detailSeq = 0;
let shareReveal = null;
async function openDetail(code) {
  const seq = ++detailSeq;
  const box = $('detail');
  const same = box.dataset.code === code && !box.hidden;
  const wasOpen = same ? ((box.querySelector('.row:not(.flat)[data-open="true"]') || {}).dataset || {}).row : null;
  openCode = code; pendingAction = null;
  if (!sample) {
    $('ws-chrome').hidden = true;
    // One step in the browser's history per link opened, so Back returns to the list instead of leaving the site.
    try { if (!(history.state && history.state.link === code) && location.hash === '#manage') history.pushState({ link: code }, '', '#manage'); } catch {}
  }
  box.dataset.code = code; box.hidden = false;
  const backHtml = sample ? '' : '<p class="lp-back"><button type="button" class="link" data-back>‹ All my links</button></p>';
  if (!same) box.innerHTML = `${backHtml}<p class="note">Loading…</p>`;
  const backNow = box.querySelector('[data-back]'); if (backNow) backNow.addEventListener('click', backToList);
  const { ok, data } = await guestApi(`/links/${encodeURIComponent(code)}/analytics?tz=${encodeURIComponent(browserTz())}`);
  if (seq !== detailSeq) return; // a newer link was opened meanwhile
  if (!ok) { box.innerHTML = `${backHtml}<p class="alert error show">${escapeHtml(friendly(data, 'Could not load this link.'))}</p>`; const b = box.querySelector('[data-back]'); if (b) b.addEventListener('click', backToList); return; }
  const link = data.link, a = data.analytics;
  const reveal = shareReveal && shareReveal.code === code ? shareReveal : null; shareReveal = null;
  const c = { code, link, a, data, days: a.window.retentionDays, readOnly: !!sample, reveal, live: !(link.status === 'held' || link.status === 'blocked'), isInvite: !!link.invite };
  $('detail').classList.toggle('is-sample', c.readOnly);   // a sample is for looking: the sheet hides what would change it
  const rows = ROWS.filter(r => !r.for || (r.for === 'invite') === c.isInvite);
  // A link's rows in three sets: the ones used every week, then the rules a scan follows, then sharing and records.
  // An invitation has five rows and needs no headings.
  const TOP = c.isInvite ? ['qr'] : ['goes', 'qr'];   // drawn at the head of the page, not in the list
  const listed = rows.filter(r => !TOP.includes(r.id));
  const sets = c.isInvite ? [[null, listed]] : [[null, listed.filter(r => !r.group)], ...Object.keys(GROUPS).map(g => [g, listed.filter(r => r.group === g)])].filter(([, list]) => list.length);
  const bare = (id, kind) => { const r = rows.find(x => x.id === id); return r ? `<div class="row ${kind}" data-row="${id}" data-open="${kind === 'flat'}" data-go="${r.go}"><div class="row-body" id="dt-row-${id}"${kind === 'flat' ? '' : ' hidden'}>${r.body(c)}</div></div>` : ''; };
  const rowHtml = (r) => { const v = r.value(c); return `<div class="row" data-row="${r.id}" data-open="false" data-go="${r.go}">
        <button type="button" class="row-head" aria-expanded="false" aria-controls="dt-row-${r.id}"><span class="row-name">${r.name}</span><span class="row-val${v.on ? ' on' : ''}">${escapeHtml(v.text)}</span><span class="row-go">${r.go}</span></button>
        <div class="row-body" id="dt-row-${r.id}" hidden>${r.body(c)}</div></div>`; };
  const stateWords = link.status === 'blocked' ? `The safety check stopped this link. <a class="link" href="https://kaayko.com/kortex/appeal?code=${encodeURIComponent(link.code)}">Ask for a review</a>.`
    : link.status === 'held' ? `It goes live as soon as it has been checked. <a class="link" href="https://kaayko.com/kortex/appeal?code=${encodeURIComponent(link.code)}">Ask for a review</a>.`
    : !link.enabled ? 'A scan shows a page saying the link is paused.' : (c.isInvite ? 'Guests can open it and answer.' : 'Scans go to the address below.');
  const answered = !!(data.answers && data.answers.answered);
  zoneList();
  box.innerHTML = `
    ${backHtml}
    <div class="lp-head">
      <div class="lp-id">
        <h2 class="lp-name" tabindex="-1">${escapeHtml((c.isInvite && link.invite.title) || link.title || 'A link with no name yet')}</h2>
        <div class="lp-addr"><span class="short-url">${escapeHtml(stripScheme(link.shortUrl))}</span><button type="button" class="link" id="dt-copy">Copy</button></div>
        <p class="lp-state">${stateChip(link)}${stateWords}</p>
        ${link.ask ? `<div class="lp-doors"><button type="button" class="btn small${c.isInvite || answered ? '' : ' second'}" data-host>${c.isInvite ? 'Open the guest list' : 'Open the answers'}</button><span class="lp-tally">${escapeHtml(answersLine(data.answers))}</span></div><p class="status" id="dt-status-head" hidden></p>` : ''}
      </div>
      ${c.live ? `<div class="lp-qr"><div class="qr-frame"><img alt="QR code for ${escapeHtml(stripScheme(link.shortUrl))}" src="${escapeHtml(qrSrc(link.qrUrl))}"></div><div class="lp-qr-acts"><button type="button" class="link" data-open-qr aria-expanded="false" aria-controls="dt-row-qr">Download or recolour</button></div></div>` : ''}
    </div>
    ${c.live ? bare('qr', 'tool') : ''}
    ${c.isInvite ? '' : bare('goes', 'flat')}
    ${sets.map(([g, list]) => `${g ? `<h3 class="rows-name">${GROUPS[g]}</h3>` : ''}<div class="rows">${list.map(rowHtml).join('')}</div>`).join('')}
    <div class="lp-end">
      <button type="button" class="btn second small" id="dt-toggle">${link.enabled ? 'Pause this link' : 'Make it live'}</button>
      <button type="button" class="btn danger small" id="dt-delete">Delete this link</button>
    </div>
    <p class="status" id="dt-status-end" hidden></p>`;
  bindDetail(box, c);
  if (wasOpen && box.querySelector(`.row[data-row="${wasOpen}"]`)) openRow(wasOpen, { scroll: false });
  else if (reveal) openRow('share');
  if (!same) {
    const top = box.getBoundingClientRect().top + window.scrollY - 72; window.scrollTo({ top: Math.max(0, top), behavior: glide() });
    // The row that was pressed in the list is hidden now: the page's name takes the focus (not on first arrival,
    // where nothing was pressed, and not in an example, which is opened into the middle of another page).
    if (!sample && document.activeElement && document.activeElement !== document.body) box.querySelector('.lp-name').focus({ preventScroll: true });
  }
}

function bindDetail(box, c) {
  const { code, link, a, data } = c;
  const say = (row, msg, tone) => setStatus(`dt-status-${row}`, msg, tone);
  const back = box.querySelector('[data-back]'); if (back) back.addEventListener('click', backToList);
  box.querySelectorAll('.row-head').forEach(h => h.addEventListener('click', () => {
    const row = h.parentElement, open = row.dataset.open !== 'true';
    box.querySelectorAll('.row').forEach(r => setRow(r, r === row ? open : false));
    if (open) row.scrollIntoView({ behavior: glide(), block: 'nearest' });
  }));
  $('dt-copy').addEventListener('click', () => copyText(link.shortUrl, $('dt-copy')));
  const toQr = box.querySelector('[data-open-qr]'); if (toQr) toQr.addEventListener('click', () => { const r = box.querySelector('.row[data-row="qr"]'); openRow(r && r.dataset.open === 'true' ? '' : 'qr'); });

  /* One PATCH per row: only what that row owns is sent. */
  const save = async (row, body, done) => {
    if (c.readOnly) return say(row, FRIENDLY.READ_ONLY_DEMO, 'err');
    // Every button of the row waits for the answer: a second press must not send a second change.
    const btns = [...box.querySelectorAll(`.row[data-row="${row}"] .btn`)]; btns.forEach(b => { b.disabled = true; });
    const { ok, data: d } = await guestApi(`/links/${encodeURIComponent(code)}`, { method: 'PATCH', body });
    btns.forEach(b => { b.disabled = false; });
    if (!ok) return say(row, friendly(d, 'Could not save.') + (d.reasons ? ' ' + d.reasons.map(r => r.detail).join(' ') : ''), 'err');
    await recordApplied(code, false, row);
    await afterChange(d && d.link);
    setStatus(`dt-status-${row}`, done, 'ok');
    // The page was drawn again: put the keyboard back on the row that was saved, not at the top of the document.
    const head = $('detail').querySelector(`.row[data-row="${row}"] .row-head`) || $('detail').querySelector(`.row[data-row="${row}"] input`); if (head) head.focus({ preventScroll: true });
  };
  /* After anything about the link changed: the list behind this page says the same as this page does. The saved
     link the server just returned goes into the list at once, so a slow or failed second read cannot leave the
     old destination, name or Live/Paused on show. */
  const afterChange = async (saved) => {
    if (saved) { const i = wsLinks.findIndex(l => l.code === code); if (i >= 0) wsLinks[i] = { ...wsLinks[i], ...saved }; }
    const r = await readLinks();
    if ((r.ok || saved) && wsMeta && !sample) renderWorkspace(wsMeta);
    await openDetail(code);
  };
  const SAVERS = {
    goes: () => { const url = normaliseUrl($('dt-url').value); if (!url) return say('goes', 'Enter a full web address.', 'err'); save('goes', { destination: url }, 'Saved. Every scan now goes to the new address.'); },
    night: () => { const n = nightFromFields('dt'); if (n.error) { if (n.focus && $(n.focus)) $(n.focus).focus(); return say('night', n.error, 'err'); } if (!n.value) return say('night', 'Enter the night address.', 'err'); save('night', { schedule: n.value }, 'Saved.'); },
    // An end day that was not touched is not sent again: a link that has already ended can then be given
    // somewhere to send people (or a new limit) without its day being refused as "already passed".
    limit: () => { const l = limitFromFields('dt'); if (l.error) return say('limit', l.error, 'err'); save('limit', l.sameDay ? { limits: l.limits } : { limits: l.limits, expiresAt: l.expiresAt }, l.any ? 'Saved.' : 'Saved. It never stops on its own.'); },
    // The row edits the question, its answers and "how many". Everything else the question carries (closed early,
    // "I let each one in", room for N, the thank-you line) was set on the answers page and goes back unchanged.
    ask: () => { const q = askFromFields('dt'); if (q.error) return say('ask', q.error, 'err'); save('ask', { ask: { ...(link.ask || {}), ...q.value } }, link.ask ? 'Saved.' : 'Saved. The next scan is asked.'); },
    phones: () => { const iRaw = $('dt-ios').value.trim(), aRaw = $('dt-android').value.trim(); const i = iRaw ? normaliseUrl(iRaw) : '', an = aRaw ? normaliseUrl(aRaw) : ''; if ((iRaw && !i) || (aRaw && !an)) return say('phones', 'Enter full web addresses, or leave one empty.', 'err'); save('phones', { iosDestination: i, androidDestination: an }, 'Saved.'); },
    name: () => save('name', { title: $('dt-title').value.trim() }, 'Saved.'),
    campaign: () => {
      const key = $('dt-placement').value, label = $('dt-placement-label').value.trim();
      if (PERSONAL_LOOKING.test(label)) return say('campaign', 'Name the place in a few words, without an email, phone number or address.', 'err');
      if (badNumber('dt-print-cost') || badNumber('dt-value')) return say('campaign', 'The cost and the worth of a visit must be plain numbers, like 120 or 0.50.', 'err');
      const cost = $('dt-print-cost').value.trim(), value = $('dt-value').value.trim();
      if ((cost && !(Number(cost) >= 0)) || (value && !(Number(value) >= 0))) return say('campaign', 'The cost and the worth of a visit must be numbers of zero or more.', 'err');
      const start = $('dt-camp-start').value, end = $('dt-camp-end').value;
      if (start && end && end <= start) return say('campaign', 'The campaign has to end at least a day after it starts.', 'err');
      save('campaign', {
        placement: key ? { key, label: label || null } : null, utm: utmFromFields('dt'),
        economics: (cost || value) ? { printCost: cost ? Number(cost) : undefined, valuePerVisit: value ? Number(value) : undefined, currency: $('dt-currency').value.trim() || undefined } : null,
        campaignWindow: (start || end) ? { startAt: start || undefined, endAt: end || undefined } : null
      }, 'Saved.');
    },
    // The link's own title follows the invitation's, so the CSV and the table of all links say the same name.
    invite: () => { if (!window.KaayInvite) return; const r = window.KaayInvite.readEditor(); if (r.error) return say('invite', r.error, 'err'); save('invite', { invite: r.value, title: r.value.title }, 'Saved. Guests see the change at once.'); },
  };
  const CLEARERS = {
    night: () => save('night', { schedule: null }, 'Off. The same address day and night.'),
    limit: () => save('limit', { limits: null, expiresAt: null }, 'Off. It never stops on its own.'),
    // The server deletes every answer with the question, and nothing brings them back. Asked every time, and not
    // by the count on screen: answers may have arrived since this page was drawn.
    ask: async () => {
      if (c.readOnly) return say('ask', FRIENDLY.READ_ONLY_DEMO, 'err');
      if (!(await askHere(box.querySelector('[data-clear="ask"]'), 'Stop asking? Every answer collected so far is deleted and cannot be brought back.', 'Stop and delete the answers', 'Keep asking'))) return;
      save('ask', { ask: null }, 'Off. A scan goes straight to the page. The answers were deleted.');
    },
  };
  box.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', () => SAVERS[b.dataset.save] && SAVERS[b.dataset.save]()));
  box.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => CLEARERS[b.dataset.clear] && CLEARERS[b.dataset.clear]()));
  // Enter in a row's field saves that row.
  box.querySelectorAll('.row-body').forEach(body => body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input:not([type=checkbox])')) { const s = body.querySelector('[data-save]'); if (s) { e.preventDefault(); s.click(); } } }));

  /* Scans */
  window.KortexViews.renderPlainScans($('dt-scans'), a, { lifetime: (data.lifetime && data.lifetime.clicks) || 0, schedule: !!nightWindowOf(link.schedule), readOnly: c.readOnly, onAction: (finding, opts) => actOnFinding(code, finding, opts) });
  // A finding's own link (ask for a review) is written by the API as a path on kaayko.com. On kaay.link the same
  // path is a short code that does not exist, so it is pointed at the page it means.
  $('dt-scans').querySelectorAll('a.ki-cta').forEach(el => { try { el.href = new URL(el.getAttribute('href'), 'https://kaayko.com/').href; } catch {} });
  $('dt-csv').addEventListener('click', () => guestDownload(`/links/${encodeURIComponent(code)}/analytics.csv`, `kaaylink-${code}-scans.csv`, $('dt-csv')));

  /* The door to the answers or the guest list: a session for the owner, in a new tab. */
  box.querySelectorAll('[data-host]').forEach(b => b.addEventListener('click', async () => {
    const row = b.closest('.row') ? b.closest('.row').dataset.row : 'head';
    if (c.readOnly) return say(row, 'On your own link this opens the list of answers in a new tab. A sample has none to open.', '');
    const tab = window.open('', '_blank');   // in the click, so no popup blocker
    b.disabled = true;
    const { ok, data: d } = await guestApi(`/links/${encodeURIComponent(code)}/host-session`, { method: 'POST', body: {} });
    b.disabled = false;
    if (ok && d.hostUrl && tab) { tab.opener = null; tab.location.replace(d.hostUrl); }
    else { if (tab) tab.close(); if (ok && d.hostUrl) { location.href = d.hostUrl; return; } say(row, friendly(d, 'Could not open the list. Try again.'), 'err'); }
  }));

  /* QR colours */
  const recolour = () => {
    const ink = $('dt-ink'), paper = $('dt-paper'); if (!ink || !paper) return;
    const q = `?fg=${encodeURIComponent(ink.value.slice(1))}&bg=${encodeURIComponent(paper.value.slice(1))}`;
    $('dt-qr-img').src = `${qrSrc(link.qrUrl)}${q}`;
    $('dt-png').href = `${qrSrc(link.qrUrl)}${q}&size=1024`;
    $('dt-svg').href = `${qrSrc(link.qrUrl).replace(/\.png$/, '.svg')}${q}`;
    const lum = (h) => { const n = parseInt(h.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
    $('dt-colour-note').textContent = lum(paper.value) - lum(ink.value) < 110 ? 'Too little contrast: phones will struggle with this pair.' : 'Keep the QR dark and the background light, or phones struggle.';
  };
  ['dt-ink', 'dt-paper'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', recolour); });

  /* Test a scan */
  if ($('dt-sim-go')) $('dt-sim-go').addEventListener('click', async () => {
    const out = $('dt-sim-out');
    const at = $('dt-sim-at').value ? new Date($('dt-sim-at').value).getTime() : Date.now();
    out.textContent = 'Checking…';
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}/preview?platform=${encodeURIComponent($('dt-sim-platform').value)}&at=${at}`);
    if (!k) { out.textContent = friendly(d, 'Could not test it.'); return; }
    const p = d.preview;
    const outcome = { delivered: 'It goes to', fallback: 'It is past its limit, so it goes to', capped: 'It is past its limit: the person sees a page saying it has ended', paused: 'It is paused: the person sees a page saying so', held: 'It is still being checked: the person sees a page saying so', blocked: 'The safety check stopped it', workspace_off: 'It has been switched off' }[p.outcome] || p.outcome;
    const why = p.steps.filter(s => s.hit).map(s => s.why).join(' ') || (p.steps[p.steps.length - 1] || {}).why || '';
    // Only a web address becomes a link to press; anything else is shown as words.
    const where = !p.destination ? '' : /^https?:\/\//i.test(p.destination) ? `<a class="link" href="${escapeHtml(p.destination)}" target="_blank" rel="noopener">${escapeHtml(stripScheme(p.destination))}</a>` : escapeHtml(p.destination);
    out.innerHTML = `<b>${escapeHtml(outcome)}${p.destination ? ':' : '.'}</b> ${where}<br><span class="note">${escapeHtml(why)}${p.timeZone ? ` Clock: ${escapeHtml(p.timeZone)}.` : ''}</span>`;
  });

  /* Placement: the "which one" field belongs to a chosen place only. */
  if ($('dt-placement')) $('dt-placement').addEventListener('change', () => { const f = $('dt-placement-label-field'); f.hidden = !$('dt-placement').value; if (f.hidden) $('dt-placement-label').value = ''; else $('dt-placement-label').focus(); });

  /* Sharing the numbers */
  // Both sharing buttons wait for the answer: pressed twice, "Make the address" made two addresses and only one
  // of them could be stopped again.
  const shareBusy = (on) => ['dt-share', 'dt-share-rotate'].forEach(id => { const b = $(id); if (b) b.disabled = on; });
  const mintShare = async (suffix) => {
    if (c.readOnly) return say('share', FRIENDLY.READ_ONLY_DEMO, 'err');
    shareBusy(true);
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}/share${suffix}`, { method: 'POST', body: {} });
    if (!k) { shareBusy(false); return say('share', friendly(d, 'Could not make the address.'), 'err'); }
    shareReveal = { code, shareUrl: d.shareUrl, expiresAt: d.expiresAt };
    await afterChange();
    say('share', 'Copy the address now: it is shown once.', 'ok');
  };
  $('dt-share').addEventListener('click', async () => {
    if (!link.shared) return mintShare('');
    if (c.readOnly) return say('share', FRIENDLY.READ_ONLY_DEMO, 'err');
    shareBusy(true);
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}/share`, { method: 'DELETE' });
    if (!k) { shareBusy(false); return say('share', friendly(d, 'Could not stop sharing.'), 'err'); }
    await afterChange();
    say('share', 'Stopped. The address no longer works.', 'ok');
  });
  if ($('dt-share-rotate')) $('dt-share-rotate').addEventListener('click', () => mintShare('/rotate'));
  if ($('dt-share-copy')) $('dt-share-copy').addEventListener('click', () => copyText(c.reveal.shareUrl, $('dt-share-copy')));

  /* Pause, delete */
  $('dt-toggle').addEventListener('click', async () => {
    if (c.readOnly) return setStatus('dt-status-end', FRIENDLY.READ_ONLY_DEMO, 'err');
    $('dt-toggle').disabled = true;
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}`, { method: 'PATCH', body: { enabled: !link.enabled } });
    if (!k) { $('dt-toggle').disabled = false; return setStatus('dt-status-end', friendly(d, 'Could not change it.'), 'err'); }
    await recordApplied(code, true);
    await afterChange(d && d.link);
    setStatus('dt-status-end', link.enabled ? 'Paused. A scan now shows a page saying so.' : 'Live again. Scans go through from this second.', 'ok');
    const t = $('dt-toggle'); if (t) t.focus({ preventScroll: true });
  });
  $('dt-delete').addEventListener('click', async () => {
    if (c.readOnly) return setStatus('dt-status-end', FRIENDLY.READ_ONLY_DEMO, 'err');
    if (!(await askHere($('dt-delete'), 'Delete this link? Anything printed with its QR will stop working. This cannot be undone.', 'Delete it for good', 'Keep it'))) return;
    $('dt-delete').disabled = true;
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}`, { method: 'DELETE' });
    if (!k) { $('dt-delete').disabled = false; return setStatus('dt-status-end', friendly(d, 'Could not delete it.'), 'err'); }
    // The page for this link is gone from the browser's history too: Forward must not ask for a deleted link.
    try { if (history.state && history.state.link) history.replaceState(null, '', '#manage'); } catch {}
    showList(); wsStale = true; await openWorkspaceFromSession();
    window.scrollTo(0, 0);
  });
  if (window.KaayInvite && c.isInvite) window.KaayInvite.bindEditor();
  /* An example is a real link opened read-only. What would change it is drawn, so the page is the one an owner
     sees, but switched off: a live-looking Save or a red Delete on someone else's link made first-time visitors
     afraid to press anything. Looking (rows, graphs, Test a scan, the QR) all works. */
  if (c.readOnly) box.querySelectorAll('[data-save], [data-clear], [data-host], #dt-share, #dt-share-rotate, #dt-toggle, #dt-delete').forEach(b => { b.disabled = true; b.title = 'Switched off in an example'; });
}

/* ── the owner's own controls ── */
$('ws-add').addEventListener('click', () => { if ($('result').classList.contains('show') && codeSaved) resetMaker(); if (kind !== 'link' && leaveResult()) setKind('link'); location.hash = '#make'; setTimeout(() => $('mk-url').focus({ preventScroll: true }), 200); });
/* Leaving for good on this device (signing out, or deleting everything): nothing of the visit may stay in the tab.
   The result panel still held the key and the host link, and the list and the last link's page were only hidden,
   so the next person at a shared computer could scroll back to them. The page starts again from nothing. */
function leaveClean() {
  clearGuestSession(); forgetCode(); codeSaved = true;
  try { history.replaceState(null, '', '#manage'); } catch {}
  location.reload();
}
/* Deleting asks on the page: the word DELETE, and the key only if this tab does not hold it. It was a browser
   pop-up that made a phone type all 24 characters of the key. */
function delReady() { $('ws-del-go').disabled = $('ws-del-word').value.trim().toUpperCase() !== 'DELETE' || (!$('ws-del-key-field').hidden && !$('ws-del-key').value.trim()); }
$('ws-delete').addEventListener('click', () => {
  const box = $('ws-del-confirm'); box.hidden = false; $('ws-delete').hidden = true;
  $('ws-del-key-field').hidden = !!knownCode(); $('ws-del-word').value = ''; $('ws-del-key').value = ''; setStatus('ws-del-status', ''); delReady();
  box.scrollIntoView({ behavior: glide(), block: 'nearest' }); $('ws-del-word').focus({ preventScroll: true });
});
['ws-del-word', 'ws-del-key'].forEach(id => $(id).addEventListener('input', delReady));
$('ws-del-no').addEventListener('click', () => { $('ws-del-confirm').hidden = true; $('ws-delete').hidden = false; $('ws-delete').focus({ preventScroll: true }); });
$('ws-del-confirm').addEventListener('submit', async (e) => {
  e.preventDefault(); if ($('ws-del-go').disabled) return;
  const code = knownCode() || $('ws-del-key').value.trim();
  $('ws-del-go').disabled = true; setStatus('ws-del-status', 'Deleting…');
  const { ok, data } = await ownerApi('/workspace', { method: 'DELETE', body: { accessCode: code } });
  if (!ok) { setStatus('ws-del-status', friendly(data, 'Could not delete it.'), 'err'); delReady(); return; }
  try { sessionStorage.setItem('kortex_said', `Deleted: ${plural(data.deleted.links, 'link')}, ${plural(data.deleted.events, 'scan record')}, ${plural(data.deleted.answers, 'answer')}.`); } catch {}
  leaveClean();
});
$('ws-forget').addEventListener('click', () => {
  // A key that was never copied or saved lives in this tab only: signing out would destroy the one copy.
  if (!codeSaved) { $('ws-out-confirm').hidden = false; $('ws-out-confirm').scrollIntoView({ behavior: glide(), block: 'nearest' }); $('ws-out-no').focus({ preventScroll: true }); return; }
  leaveClean();
});
$('ws-out-go').addEventListener('click', () => leaveClean());
$('ws-out-no').addEventListener('click', () => { $('ws-out-confirm').hidden = true; });
/* What the last page said as it left (a deletion), shown once on the fresh page. */
try { const said = sessionStorage.getItem('kortex_said'); if (said) { sessionStorage.removeItem('kortex_said'); const el = $('mg-said'); if (el) { el.textContent = said; el.hidden = false; } } } catch {}
$('ws-email').addEventListener('click', () => toggleForm('ws-email', 'ws-email-form', 'ws-email-input'));
/* A new key, by either road. It is on screen once and nowhere else, so it is guarded like the first one, and a key
   still shown on the front page's result is replaced by it: the old one is dead. */
function newKeyShown(data, note) {
  const ws = data.workspace || wsMeta;
  saveGuestSession(data.session, ws);
  keyShown(data.accessCode, (ws || {}).id);
  if (lastResult && lastResult.accessCode) lastResult.accessCode = data.accessCode;
  if ($('rs-code').textContent) { $('rs-code').textContent = data.accessCode; $('rs-code-label').textContent = 'Your key'; $('rs-code-note').textContent = 'A new key, made in My links. The earlier one no longer works.'; }
  showWsCode(data.accessCode, 'Your new key', note);
}
$('ws-email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const address = $('ws-email-input').value.trim(); if (!address) return;
  const ebtn = e.submitter || $('ws-email-form').querySelector('button[type="submit"]'); if (ebtn) ebtn.disabled = true;
  const { ok, data } = await ownerApi('/email', { method: 'POST', body: { email: address } });
  if (ebtn) ebtn.disabled = false;
  if (!ok) { setStatus('ws-email-status', friendly(data, 'Could not send.'), 'err'); return; }
  wsMeta = data.workspace || wsMeta;
  newKeyShown(data, 'Your earlier key no longer works. Copy this one or save it as a picture now.');
  renderWorkspace(wsMeta);
  $('ws-email-form').hidden = true; $('ws-email').setAttribute('aria-expanded', 'false');
  const sent = data.emailDelivery === 'sent';
  setStatus('ws-email-status', sent ? `Sent to ${address}. Your earlier key no longer works: keep the one shown above until the email arrives.`
    : data.emailDelivery === 'queued' ? `It will be emailed to ${address} shortly. Your earlier key no longer works: keep the one shown above until the email arrives.`
    : `The email to ${address} could not be sent. Your earlier key no longer works: copy or save the one shown above now.`, sent ? 'ok' : (data.emailDelivery === 'queued' ? '' : 'err'));
});
function placeWsCode(top) {
  const card = $('ws-code-card'), home = top ? $('ws-code-top') : $('ws-code-low');
  if (home && card.parentNode !== home) home.appendChild(card);
  $('ws-code-label').hidden = !top;   // under the "Your key" heading it needs no second label
}
function showWsCode(code, label, note, scroll = true) {
  const card = $('ws-code-card');
  placeWsCode(scroll || !codeSaved);
  card.hidden = false; $('ws-code').textContent = code; $('ws-code-label').textContent = label; $('ws-code-note').textContent = note;
  if (scroll) { card.scrollIntoView({ behavior: glide(), block: 'nearest' }); card.focus({ preventScroll: true }); }
}
$('ws-copy-code').addEventListener('click', async () => { if (await copyText($('ws-code').textContent, $('ws-copy-code'))) { markCodeSaved(); $('ws-code-note').textContent = KEPT_NOTE.copy; } });
$('ws-export').addEventListener('click', () => guestDownload('/workspace/export.csv', 'kaaylink-links.csv', $('ws-export')));
$('ws-keycard').addEventListener('click', async () => { const made = await keyCard($('ws-code').textContent, null, wsMeta); if (made) markCodeSaved(); $('ws-code-note').textContent = made ? KEPT_NOTE.card : KEPT_NOTE.fail; });
$('ws-rotate').addEventListener('click', async () => {
  if (!(await askHere($('ws-rotate'), 'Get a new key? Your current key stops working the moment the new one appears, and the new one is shown once.', 'Yes, a new key', 'Keep my key'))) return;
  if ($('ws-rotate').disabled) return; $('ws-rotate').disabled = true;
  const { ok, data } = await ownerApi('/rotate', { method: 'POST' });
  $('ws-rotate').disabled = false;
  if (!ok) { setStatus('ws-email-status', friendly(data, 'Could not make a new key.'), 'err'); return; }
  newKeyShown(data, 'Your earlier key no longer works. Copy this one or save it as a picture now.');
});

/* ── every link together ── */
let overviewKey = null;
const WORKSPACE_INSIGHT_KEYS = ['placementPerformance', 'safetyImpact', 'utmHealth', 'anomalies'];
async function loadOverview(ws) {
  // One read per state of the list: drawing the list again must not read 25 links' scans again.
  const key = `${ws.id || ''}:${wsLinks.map(l => `${l.code}:${l.clickCount || 0}:${l.enabled}:${l.status}:${(l.invite && l.invite.title) || l.title || ''}`).join('|')}`;
  const box = $('ws-overview'); box.hidden = false;
  if (key === overviewKey) return;
  overviewKey = key;
  $('ov-queue').innerHTML = ''; $('ov-views-host').innerHTML = '<p class="note">Reading the last seven days…</p>';
  const { ok, data } = await guestApi(`/workspace/analytics?tz=${encodeURIComponent(browserTz())}`);
  if (!ok) { $('ov-views-host').innerHTML = `<p class="note">${escapeHtml(friendly(data, 'Could not read them just now.'))}</p>`; overviewKey = null; return; }
  $('ov-note').textContent = '';
  $('ov-queue').innerHTML = '';
  window.KortexViews.renderPlainOverview($('ov-views-host'), data, { onOpen: async (code, finding) => { await openDetail(code); if (finding && finding.action) actOnFinding(code, finding); } });
}

/* ══════════════════════════════════════════════════════════════════════
   EXAMPLES: a real link's page, read-only, on the front page
   ══════════════════════════════════════════════════════════════════════ */
/* `which` is one of the three cards (KX-DEMO-…) or a sample link's own name; `row` opens that row; `slotId` is where on the page it appears. */
let exampleSeq = 0;        // each opening is numbered: a newer one, or leaving for My links, stops an older one at its next step
let exampleLoading = false;
let ownerWasOn = null;     // the owner's own link that was open when an example took its place on the page
const SLOTS = ['example-slot', 'feature-slot'];
/* The one #detail element lives in #detail-home and is lent to a slot while an example is open. It goes home before
   any slot is rewritten: a second press while the first was still loading used to wipe the slot with #detail inside
   it, and after that no link's page could be drawn until the page was reloaded. */
function detailHome() { const d = $('detail'); d.hidden = true; d.innerHTML = ''; delete d.dataset.code; $('detail-home').appendChild(d); }
async function openExample(which, { row = null, slotId = 'example-slot' } = {}) {
  const code = DEMO_CODES[which] || which; if (!code) return;
  closeExample();
  const seq = ++exampleSeq; exampleLoading = true;
  const stale = () => seq !== exampleSeq;
  const slot = $(slotId);
  slot.innerHTML = '<p class="note">Opening…</p>'; slot.scrollIntoView({ behavior: glide(), block: 'nearest' });
  const failed = (data) => { exampleLoading = false; const again = 'Could not open it just now. Try again in a minute.'; slot.innerHTML = `<p class="alert error show">${escapeHtml(data && data.code === 'GUEST_SESSION_REQUIRED' ? again : friendly(data, again))}</p>`; };
  if (!demoToken || demoToken.exp < Date.now()) {
    const { ok, data } = await guestApi('/demo', { session: '' });
    if (stale()) return;
    if (!ok) return failed(data);
    demoToken = { token: data.session, exp: Date.now() + 60 * 60e3 };
  }
  const token = demoToken.token;
  const ws = await guestApi('/workspace', { session: token });
  if (stale()) return;
  if (!ws.ok) return failed(ws.data);
  // From here the page shows the example. The owner's own open link, if any, is remembered so My links can go back to it.
  if (openCode && !ownerWasOn) ownerWasOn = openCode;
  sample = { token, code, slotId }; exampleLoading = false;
  document.documentElement.classList.add('ex-open');
  wsLinks = (ws.data.links || []).filter(l => l.code === code); wsStale = true;
  detailHome();
  // A sample is one card, not the owner's settings page: the print, what a scan does, what the owner sees.
  const { ok, data } = await guestApi(`/links/${encodeURIComponent(code)}/analytics?tz=${encodeURIComponent(browserTz())}`);
  if (stale()) return;
  if (!ok) { closeExample(friendly(data, 'Could not open it just now. Try again in a minute.')); return; }
  slot.innerHTML = sampleCard(data, { where: SAMPLE_PLACE[which] || '', row });
  slot.querySelector('[data-close-example]').addEventListener('click', () => { const back = slot.parentElement; closeExample(); back.scrollIntoView({ behavior: glide(), block: 'nearest' }); });
  slot.querySelector('[data-like]').addEventListener('click', (e) => {
    const on = (e.currentTarget.dataset.like || '').split(',').filter(Boolean);
    closeExample();
    goToMaker(on);
  });
  const top = slot.getBoundingClientRect().top + window.scrollY - 76; window.scrollTo({ top: Math.max(0, top), behavior: glide() });
}
/* The sample card. Everything on it is read from the sample link itself: nothing is typed in here. The QR is the
   link's real code, so a phone pointed at the screen goes where the card says. */
const SAMPLE_PLACE = { 'KX-DEMO-LAKE': 'A sign by a lake', 'KX-DEMO-SHELF': 'A shop counter', 'KX-DEMO-BAITHAK': 'An event poster' };
function sampleCard(data, { where = '', row = null } = {}) {
  const link = data.link, a = data.analytics || {}, days = (a.window && a.window.retentionDays) || 7;
  const night = nightWindowOf(link.schedule), limit = limitValue(link), phones = phonesValue(link), ask = link.ask, ans = data.answers;
  const line = (id, name, html) => `<li${row === id ? ' class="is-on"' : ''}><b>${name}</b><span>${html}</span></li>`;
  const addr = (u) => `<span class="smp-addr">${escapeHtml(stripScheme(u))}</span>`;
  const rules = [line('goes', 'Goes to', addr(destOf(link)))];
  const like = [];
  if (night) { like.push('night'); rules.push(line('night', 'At night', `${escapeHtml(clock(night.start))} to ${escapeHtml(clock(night.end))} ${addr(night.url)}`)); }
  if (ask) { like.push('ask'); rules.push(line('ask', 'A question first', `&ldquo;${escapeHtml(ask.question)}&rdquo;<span class="smp-opts">${(ans && ans.options ? ans.options : ask.options).map(o => `<i>${escapeHtml(o.label)}${o.count != null ? ` <em>${o.count}</em>` : ''}</i>`).join('')}</span>`)); }
  if (limit.on) { like.push('limit'); rules.push(line('limit', 'Stops on its own', escapeHtml(limit.text))); }
  if (phones.on) { like.push('phones'); rules.push(line('phones', 'iPhone and Android', escapeHtml(phones.text))); }
  // scans per day over the days kept, oldest first; the tallest day fills the height
  const pts = a.points || [], dayMs = 86400e3, end = Date.now(), per = Array.from({ length: days }, () => 0);
  pts.forEach(p => { const i = days - 1 - Math.floor((end - p[0]) / dayMs); if (i >= 0 && i < days) per[i]++; });
  const max = Math.max(1, ...per), life = (data.lifetime && data.lifetime.clicks) || 0;
  const top = (k) => { const n = {}; pts.forEach(p => { if (p[k]) n[p[k]] = (n[p[k]] || 0) + 1; }); const best = Object.keys(n).sort((x, y) => n[y] - n[x])[0]; return best || ''; };
  const os = { ios: 'iPhone', android: 'Android' }[top(1)] || '', place = top(3) ? window.KortexViews.placeName(top(3)) : '';
  const seen = life ? `<div class="smp-seen${row === 'scans' ? ' is-on' : ''}"><p><b>${pts.length}</b> ${pts.length === 1 ? 'scan' : 'scans'} in the last ${days} days<small>${life > pts.length ? `${life} in all` : ''}${os ? ` · mostly ${os}` : ''}${place ? ` · ${escapeHtml(place)}` : ''}</small></p><span class="v-bars is-small" aria-hidden="true">${per.map(n => `<i style="--h:${Math.max(6, Math.round(n / max * 100))}%"></i>`).join('')}</span></div>` : '';
  const short = stripScheme(link.shortUrl);
  return `<article class="smp" aria-label="Sample link">
    <header class="smp-top"><span class="label">Sample${where ? ' · ' + escapeHtml(where) : ''}</span><button type="button" class="feat-x" data-close-example aria-label="Close the sample">&times;</button></header>
    <div class="smp-grid">
      <figure class="smp-tag"><img src="${escapeHtml(qrSrc(link.qrUrl))}" alt="QR code for ${escapeHtml(short)}" width="200" height="200" loading="lazy" decoding="async"><figcaption>${escapeHtml(short)}</figcaption></figure>
      <div class="smp-say">
        <h3>${escapeHtml(link.title || short)}</h3>
        <p class="smp-try">It is a real link. Point a phone at the code, or <a class="link" href="${escapeHtml(link.shortUrl)}" target="_blank" rel="noopener">open it</a>.</p>
        <ul class="smp-rules">${rules.join('')}</ul>
        ${seen}
        <div class="feat-act"><button type="button" class="btn" data-like="${like.join(',')}">Make one like this</button></div>
      </div>
    </div>
  </article>`;
}
/* Close the open example, or stop one that is still on its way. With neither, nothing is touched: My links calls
   this every time it is shown. */
function closeExample(message) {
  const wasLoading = exampleLoading; exampleSeq++; exampleLoading = false;
  if (!sample) { if (wasLoading) SLOTS.forEach(id => { $(id).innerHTML = ''; }); return; }
  const slotId = sample.slotId || 'example-slot';
  sample = null; wsLinks = []; wsStale = true; openCode = null;
  document.documentElement.classList.remove('ex-open');
  detailHome();
  SLOTS.forEach(id => { $(id).innerHTML = ''; });
  if (message) $(slotId).innerHTML = `<p class="alert error show">${escapeHtml(message)}</p>`;
  // An owner's My links sat hidden behind their open link while they looked at the example: the list comes back,
  // and the link they had open is opened again when My links is next shown.
  const chrome = $('ws-chrome'); if (chrome) chrome.hidden = false;
  if (ownerWasOn) { pendingOpen = pendingOpen || ownerWasOn; ownerWasOn = null; }
}
document.querySelectorAll('[data-example]').forEach(b => b.addEventListener('click', () => openExample(b.dataset.example)));
document.querySelectorAll('[data-example-code]').forEach(b => b.addEventListener('click', () => { openExample(b.dataset.exampleCode, { row: b.dataset.row, slotId: 'feature-slot' }); }));

/* Features: nine names and one stage. A name shows its feature in the stage, in place; nothing covers the page.
   The names are tabs: arrow keys walk them, and only the chosen one is in the tab order. */
const featBox = $('feat'), featCards = featBox ? [...featBox.querySelectorAll('[data-feat-card]')] : [];
const featTabs = [...document.querySelectorAll('.can-row[data-feat]')];
let featAt = 0;
function showFeat(i, { focus = false } = {}) {
  if (!featCards.length) return;
  featAt = (i + featCards.length) % featCards.length;
  const name = featCards[featAt].dataset.featCard;
  featCards.forEach((c, n) => { c.hidden = n !== featAt; });
  featTabs.forEach(t => { const on = t.dataset.feat === name; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on) { featBox.setAttribute('aria-labelledby', t.id); if (focus) t.focus({ preventScroll: true }); } });
}
function openFeat(name) { const i = featCards.findIndex(c => c.dataset.featCard === name); if (i < 0) return false; showFeat(i); return true; }
if (featBox) {
  /* The page moves only when the stage is mostly below the screen, and then only as far as it must: a page that
     jumps on every press hides the names you were choosing from. */
  const bringStage = () => { const r = featBox.getBoundingClientRect(); if (r.top > innerHeight * 0.55) window.scrollBy({ top: Math.min(r.bottom - innerHeight + 12, r.top - 80), behavior: glide() }); };
  featTabs.forEach(b => b.addEventListener('click', () => { if (openFeat(b.dataset.feat)) bringStage(); }));
  const tabs = document.querySelector('.can');
  if (tabs) tabs.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step) return;
    e.preventDefault(); showFeat(featAt + step, { focus: true });
  });
  featBox.addEventListener('click', (e) => {
    const use = e.target.closest('[data-feat-use]'); if (!use) return;
    goToMaker(use.dataset.optOn ? [use.dataset.optOn] : []);
  });
}

/* ══════════════════════════════════════════════════════════════════════
   ASK FOR A TEAM (a request a person answers)
   ══════════════════════════════════════════════════════════════════════ */
$('request-form').addEventListener('submit', async function (e) {
  e.preventDefault(); setAlert('rq-alert');
  const btn = this.querySelector('button[type="submit"]');
  const name = $('rq-name').value.trim(); const email = $('rq-email').value.trim(); const org = $('rq-org').value.trim();
  if (!name || !email || !org) { setAlert('rq-alert', 'error', 'Your name, email and organisation are needed.'); return; }
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const res = await fetch(`${CONFIG.API_BASE}/kortex/tenants/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, organization: org, useCase: `Enterprise inquiry — ${$('rq-use-case').value}` })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong.');
    $('rq-ok-email').textContent = email; $('rq-ok').classList.add('show');
    btn.textContent = 'Sent';
  } catch (err) {
    setAlert('rq-alert', 'error', err.message || 'Something went wrong. Please try again.');
    btn.disabled = false; btn.textContent = 'Send inquiry';
  }
});
if (/^#connect/.test(location.hash)) $('team-ask').open = true;

/* ── start ── */
$('year').textContent = new Date().getFullYear();
forgetSampleSession();
setKind('link');
loadCaps();
/* A key shown in this tab and not yet kept is still unkept after a reload: the tab goes on asking before it closes,
   and My links shows the key instead of opening a link over it. */
{ const c = rawCode(); if (c && c.saved === false && knownCode()) codeSaved = false; }
if (!location.hash && guestSession()) { try { history.replaceState(history.state, '', '#manage'); } catch {} }
route();

/* ══════════════════════════════════════════════════════════════════════
   THE ZEBRA'S COLOURS
   The stripes never change; the colours do, the way a printed code keeps
   its pattern while the address behind it changes. How far down the page
   you are picks the two colours (the "black" and the "white"), on every
   zebra at once, and the demo's QR is inked in the same dark colour.
   Black and white at the top. Stepped, so a scroll repaints a few small
   pictures a few dozen times in all; nothing else on the page is touched.
   ══════════════════════════════════════════════════════════════════════ */
(function zebraTone() {
  try {
    const zebras = [...document.querySelectorAll('.zc')], inked = [...document.querySelectorAll('.how-print')];
    if (!zebras.length) return;
    // colour is laid only over a picture that has arrived and been decoded
    zebras.forEach(z => { const img = z.querySelector('img'); if (!img) return;
      const on = () => { const go = () => z.classList.add('zc-on'); (img.decode ? img.decode().then(go, go) : go()); };
      if (img.complete && img.naturalWidth) on(); else img.addEventListener('load', on, { once: true }); });
    //            where   the black becomes   the white becomes
    const STOPS = [[0,    [0, 0, 0],          [255, 255, 255]],
                   [0.08, [0, 0, 0],          [255, 255, 255]],
                   [0.38, [10, 17, 48],       [236, 216, 164]],     // ink on gold, the page's own two colours
                   [0.70, [125, 31, 26],      [246, 236, 214]],     // oxblood on cream
                   [1,    [14, 79, 62],       [227, 242, 225]]];    // forest on mint
    const STEPS = 48;
    const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
    let last = -1, queued = false;
    function paint() {
      queued = false;
      const room = document.documentElement.scrollHeight - innerHeight;
      const step = room > 40 ? Math.round(Math.min(1, Math.max(0, scrollY / room)) * STEPS) : 0;
      if (step === last) return; last = step;
      const p = step / STEPS; let i = 1; while (i < STOPS.length - 1 && p > STOPS[i][0]) i++;
      const lo = STOPS[i - 1], hi = STOPS[i], t = hi[0] === lo[0] ? 0 : (p - lo[0]) / (hi[0] - lo[0]);
      const a = mix(lo[1], hi[1], t), b = mix(lo[2], hi[2], t);
      zebras.forEach(z => { z.style.setProperty('--zeb-a', a); z.style.setProperty('--zeb-b', b); });
      inked.forEach(q => q.style.setProperty('--q-fg', step ? a : ''));
      document.documentElement.dataset.zeb = String(step);
    }
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
    addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask, { passive: true });
    paint();
  } catch (_) { /* colour is an extra */ }
})();

/* ══════════════════════════════════════════════════════════════════════
   MOTION, for a browser with no CSS scroll timelines (the page's own sheet
   does it without a script where they exist). Things rise as they come into
   view. Nothing is hidden unless this ran, an observer exists and the reader
   has not asked for less motion; what is already on screen is never hidden.
   ══════════════════════════════════════════════════════════════════════ */
(function reveal() {
  try {
    if (!window.IntersectionObserver || (window.CSS && CSS.supports && CSS.supports('animation-timeline: view()'))) return;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const els = [...document.querySelectorAll('#visitor .sec > h2, #visitor .sec > .lead, .how-demo, .feat-wrap, .case, .plan')];
    const io = new IntersectionObserver((seen) => seen.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('rv-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
    els.forEach((e) => { const r = e.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) return; e.classList.add('rv-wait'); io.observe(e); });
    document.documentElement.classList.add('rv-js');
  } catch (_) { /* motion is an extra */ }
})();
