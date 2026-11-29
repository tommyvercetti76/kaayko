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
const CONFIG = {
  ENVIRONMENT: localStorage.getItem('kaayko_environment') || 'production',
  LOCAL_API: 'http://127.0.0.1:5001/kaaykostore/us-central1/api',
  PROD_API: 'https://api-vwcc5j4qda-uc.a.run.app',
  get API_BASE() { return this.ENVIRONMENT === 'production' ? this.PROD_API : this.LOCAL_API; }
};

/* Where the key card tells people to come back to. */
const HOME = /(^|\.)kaay\.link$/.test(location.hostname) ? 'kaay.link' : 'kaayko.com/kortex';

/* ── SMALL HELPERS ── */
const $ = (id) => document.getElementById(id);
function setAlert(id, type, msg) { const el = $(id); if (!el) return; el.className = msg ? `alert ${type} show` : 'alert'; el.textContent = msg || ''; }
function setStatus(id, msg, tone) { const el = $(id); if (!el) return; el.hidden = !msg; el.textContent = msg || ''; el.className = 'status' + (tone ? ' ' + tone : ''); }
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
function guestSession() { try { const s = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null'); if (s && s.token && s.exp > Date.now() && !s.demoFocus && s.workspaceId !== SAMPLE_WORKSPACE_ID) return s; } catch {} return null; }
function saveGuestSession(token, workspace) { localStorage.setItem(GUEST_KEY, JSON.stringify({ token, exp: Date.now() + ((CAPS.sessionHours || 12) - 0.5) * 3600e3, workspaceId: workspace && workspace.id })); }
function clearGuestSession() { localStorage.removeItem(GUEST_KEY); }
const SAMPLE_WORKSPACE_ID = 'g_demo00';
/* A sample session an earlier version of this page stored is dropped before anything reads it. */
function forgetSampleSession() { try { const s = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null'); if (s && (s.demoFocus || s.workspaceId === SAMPLE_WORKSPACE_ID)) clearGuestSession(); } catch {} }
/* The three examples on the page. The same words typed as a key open them too. */
const DEMO_CODES = { 'KX-DEMO-LAKE': 'kx-lakecard', 'KX-DEMO-SHELF': 'mum-shop-20', 'KX-DEMO-BAITHAK': 'kx-baithak' };
function demoCodeOf(raw) { const k = String(raw || '').trim().toUpperCase().replace(/\s+/g, ''); return DEMO_CODES[k] ? k : null; }
let sample = null;   // { token, code, slotId } while an example is open
let demoToken = null; // the read-only session for the sample links, kept for the visit and never stored

/* The session is gone (expired, or the workspace was switched off): show the key field again, say so, and focus it. */
function sessionEnded() {
  clearGuestSession(); showList();
  renderWorkspace(null);
  setAlert('mg-alert', 'error', 'You were signed out. Enter your key again.');
  if (location.hash !== '#manage') location.hash = '#manage';
  setTimeout(() => $('mg-code').focus(), 300);
}
async function guestApi(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = opts.session !== undefined ? opts.session : (sample ? sample.token : (guestSession() || {}).token);
  if (token) headers['X-Kortex-Guest-Session'] = token;
  let res;
  try {
    res = await fetch(`${CONFIG.API_BASE}/kortex/guest${path}`, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch { return { ok: false, status: 0, data: { error: 'Network problem. Check your connection and try again.' } }; }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.code === 'GUEST_SESSION_REQUIRED') { if (sample) { demoToken = null; closeExample('That timed out. Open it again.'); } else sessionEnded(); }
  return { ok: res.ok, status: res.status, data };
}
/* Fetch a file (CSV) with the session in use and hand it to the browser. */
async function guestDownload(path, filename, btn) {
  const token = sample ? sample.token : (guestSession() || {}).token;
  if (!token) { location.hash = '#manage'; return; }
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Preparing…'; }
  try {
    const res = await fetch(`${CONFIG.API_BASE}/kortex/guest${path}`, { headers: { 'X-Kortex-Guest-Session': token } });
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
  ['ws-email', 'mg-lost'].forEach(id => { $(id).hidden = !on; });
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
let codeSaved = true;
function rememberCode(code, workspaceId) { try { sessionStorage.setItem(CODE_KEY, JSON.stringify({ code, workspaceId })); } catch {} }
function knownCode() { try { const c = JSON.parse(sessionStorage.getItem(CODE_KEY) || 'null'); const s = guestSession(); return c && c.code && s && c.workspaceId === s.workspaceId ? c.code : null; } catch { return null; } }
function forgetCode() { try { sessionStorage.removeItem(CODE_KEY); } catch {} }
function markCodeSaved() { codeSaved = true; $('rs-confirm').hidden = true; }
window.addEventListener('beforeunload', (e) => { if (!codeSaved) { e.preventDefault(); e.returnValue = ''; } });

/* The key as a picture to keep: the key, what it opens, until when, and
   where to use it. Separate from the QR download, so the secret never ends
   up on the poster. */
async function keyCard(code, link, ws) {
  if (!code) return;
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
  c.toBlob(b => download(`kaaylink-key-${String(code).split('-')[1] || 'card'}.png`, b), 'image/png');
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
    const here = owner ? n === 'manage' : (n === h || (n === 'examples' && h === 'cases') || (n === 'pricing' && h === 'connect'));
    if (here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (owner) {
    if (sample) closeExample();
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
const KIND_NOTES = {
  link: 'Change where it goes at any time, even after it is printed, and see every scan.',
  invite: 'A page of its own with In and Out, and a guest list only you can open.',
  plain: 'The address itself as a QR. Nothing is stored, so it can never be changed and its scans are not counted.'
};
function setKind(next) {
  kind = next; mode = next === 'plain' ? 'static' : 'dynamic';
  for (const k of ['link', 'invite', 'plain']) { const b = $(`kind-${k}`); b.classList.toggle('active', k === next); b.setAttribute('aria-pressed', String(k === next)); }
  $('mode-note').textContent = KIND_NOTES[next];
  $('make-form').hidden = next === 'invite'; $('invite-form').hidden = next !== 'invite';
  $('mk-opts').hidden = next !== 'link';
  $('mk-foot').hidden = next === 'plain';
  setAlert('mk-alert');
}
/* Leaving the result for the maker again. False if the key has not been kept yet: the page says so instead. */
function leaveResult() {
  if (!$('result').classList.contains('show')) return true;
  if (!codeSaved) { $('rs-confirm').hidden = false; $('rs-confirm').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return false; }
  closeResult(); return true;
}
function closeResult() { $('result').classList.remove('show'); $('kind-seg').hidden = false; $('mode-note').hidden = false; setKind(kind); }
['link', 'invite', 'plain'].forEach(k => $(`kind-${k}`).addEventListener('click', () => { if (leaveResult()) { setKind(k); if (k === 'invite') $('iv-title').focus({ preventScroll: true }); } }));

/* The options a first link may carry. Each chip opens only its own fields; a closed one is not sent. */
const optOn = (k) => !$(`mk-opt-${k}`).hidden;
function setOpt(k, on) {
  const box = $(`mk-opt-${k}`), chip = document.querySelector(`#mk-opts .chip[data-opt="${k}"]`);
  box.hidden = !on; chip.setAttribute('aria-expanded', String(on));
}
document.querySelectorAll('#mk-opts .chip').forEach(chip => chip.addEventListener('click', () => {
  const k = chip.dataset.opt, on = !optOn(k); setOpt(k, on);
  if (on) { const f = $(`mk-opt-${k}`).querySelector('input'); if (f) f.focus({ preventScroll: true }); $(`mk-opt-${k}`).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}));
$('mk-tz-say').textContent = browserTz();

/* One question at the scan, read from the maker (mk) or a link's row (dt). { value } or { error }. */
function askFromFields(prefix) {
  const question = $(`${prefix}-ask-q`).value.trim();
  const options = ['o1', 'o2', 'o3'].map(k => $(`${prefix}-ask-${k}`).value.trim()).filter(Boolean);
  if (!question) return { error: 'Write the question people will see.' };
  if (options.length < 2) return { error: 'Give at least two answers.' };
  if (new Set(options.map(o => o.toLowerCase())).size !== options.length) return { error: 'The answers must be different from each other.' };
  return { value: { question, options, guests: $(`${prefix}-ask-guests`).checked } };
}
/* A night address, read the same way. { value } (a schedule, or null for none) or { error }. */
function nightFromFields(prefix) {
  const raw = $(`${prefix}-night-url`).value.trim();
  if (!raw) return { value: null };
  const url = normaliseUrl(raw);
  if (!url) return { error: 'Enter a full web address for the night.' };
  const tzField = $(`${prefix}-tz`);
  return { value: { timezone: (tzField && tzField.value.trim()) || browserTz(), windows: [{ label: 'night', start: $(`${prefix}-night-start`).value || '18:00', end: $(`${prefix}-night-end`).value || '06:00', url }] } };
}
/* A limit. { limits, expiresAt } (each null for none) or { error }. */
function limitFromFields(prefix) {
  const max = $(`${prefix}-max`).value.trim(), fallbackRaw = $(`${prefix}-fallback`).value.trim(), day = $(`${prefix}-expires`).value;
  const fallbackUrl = fallbackRaw ? normaliseUrl(fallbackRaw) : null;
  if (fallbackRaw && !fallbackUrl) return { error: 'Enter a full web address to send people to afterwards, or leave it empty.' };
  if (max && !/^\d+$/.test(max)) return { error: 'The number of scans must be a whole number.' };
  if (max && Number(max) < 1) return { error: 'The number of scans must be 1 or more.' };
  const expiresAt = day ? expiryFromDateInput(day) : null;
  if (day && !expiresAt) return { error: 'That day is not a valid date.' };
  if (expiresAt && new Date(expiresAt) < new Date()) return { error: 'That day has already passed.' };
  return { limits: (max || fallbackUrl) ? { maxClicks: max ? Number(max) : undefined, fallbackUrl: fallbackUrl || undefined } : null, expiresAt, any: !!(max || expiresAt) };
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
/* The same, as one line. */
function answersLine(t) {
  if (!t || !t.answered) return 'Nobody has answered yet';
  return t.options.map(o => `${o.count} ${o.label.toLowerCase()}`).join(', ') + (t.guestsAsked ? ` · ${plural(t.guests, 'person', 'people')} in all` : '');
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

function showResult(r) {
  lastResult = r;
  $('make-form').hidden = true; $('invite-form').hidden = true; $('kind-seg').hidden = true; $('mode-note').hidden = true;
  $('result').classList.add('show');
  const frame = $('qr-frame'); frame.innerHTML = '';
  $('rs-host').hidden = true; $('rs-email-form').hidden = true; $('rs-confirm').hidden = true; setStatus('rs-status', '');
  const isStatic = r.kind === 'static';
  $('rs-title').textContent = isStatic ? 'Your QR' : (r.link.invite ? 'Your invitation is live' : (r.link.status === 'held' ? 'Your QR is being checked' : 'Your QR is live'));
  $('rs-static-note').hidden = !isStatic;
  $('rs-make-dynamic').hidden = !isStatic;
  $('rs-open').hidden = isStatic; $('rs-next').hidden = isStatic || !!(r.link && r.link.invite);
  if (isStatic) {
    frame.appendChild(qrCanvas(r.qr, 480, 2));
    $('rs-url').textContent = r.text;
    ['rs-set', 'rs-code-card', 'rs-expiry', 'rs-ws-note'].forEach(id => { $(id).hidden = true; });
    codeSaved = true;
  } else {
    const img = document.createElement('img'); img.alt = 'QR code for ' + stripScheme(r.link.shortUrl); img.src = r.qrPng; frame.appendChild(img);
    $('rs-url').textContent = stripScheme(r.link.shortUrl);
    const set = [];
    const night = nightValue(r.link); if (night.on) set.push(`At night: ${night.text}`);
    const lim = limitValue(r.link); if (lim.on) set.push(lim.text);
    if (r.link.ask && !r.link.invite) set.push(`Asks first: “${r.link.ask.question}”`);
    const ph = phonesValue(r.link); if (ph.on) set.push(ph.text);
    $('rs-set').hidden = !set.length; $('rs-set').innerHTML = set.map(t => `<li>${escapeHtml(t)}</li>`).join('');
    const newWorkspace = !!r.accessCode;
    if (newWorkspace) rememberCode(r.accessCode, r.workspace && r.workspace.id);
    const code = r.accessCode || knownCode();
    $('rs-code-card').hidden = !code;
    if (code) {
      $('rs-code').textContent = code;
      $('rs-code-label').textContent = newWorkspace ? 'Keep your key' : 'Your key, the same as before';
      $('rs-code-note').innerHTML = newWorkspace
        ? 'This key opens your link later, to change it and to see its scans. It is shown <strong>once</strong>: copy it or save it now, and keep it away from the printed QR.'
        : 'This link was added to the ones your key already opens. Nothing new to keep.';
    }
    $('rs-email-toggle').hidden = !CAPS.email || !newWorkspace;
    const exp = r.workspace && r.workspace.expiresAt;
    $('rs-expiry').hidden = !exp;
    if (exp) $('rs-expiry').textContent = `Live until ${fmtDate(exp)}. Each time you open it with your key, that becomes ${CAPS.lifetimeDays >= 365 ? 'a year' : CAPS.lifetimeDays + ' days'} from then.`;
    $('rs-ws-note').hidden = newWorkspace;
    if (!newWorkspace) $('rs-ws-note').textContent = `That makes ${r.workspace.links} of the ${r.workspace.linkLimit} links a free key can hold.`;
    codeSaved = !newWorkspace;
    wsStale = true;
  }
  $('maker').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function resetMaker() {
  closeResult();
  $('mk-url').value = '';
  ['night', 'limit', 'ask', 'phones'].forEach(k => setOpt(k, false));
  ['mk-night-url', 'mk-max', 'mk-expires', 'mk-fallback', 'mk-ios', 'mk-android'].forEach(id => { $(id).value = ''; });
  if (kind !== 'invite') $('mk-url').focus({ preventScroll: true });
}

$('make-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAlert('mk-alert');
  const fail = (msg, id) => { setAlert('mk-alert', 'error', msg); if (id) $(id).focus(); };
  const url = normaliseUrl($('mk-url').value);
  if (!url) return fail('Enter a full web address, like https://your-site.com/menu', 'mk-url');
  if (mode === 'static') {
    let qr;
    try { qr = buildStaticQr(url); } catch { return fail('That address is too long for a plain QR. Shorten it, or make a QR you can change.'); }
    showResult({ kind: 'static', text: url, qr });
    return;
  }
  const body = { destination: url, website: $('mk-website').value || undefined };
  if (optOn('night')) {
    const n = nightFromFields('mk');
    if (n.error || !n.value) return fail(n.error || 'Enter the night address, or take that option off.', 'mk-night-url');
    body.schedule = n.value;
  }
  if (optOn('limit')) {
    const l = limitFromFields('mk');
    if (l.error) return fail(l.error, 'mk-max');
    if (!l.any) return fail('Give a number of scans or a day, or take that option off.', 'mk-max');
    if (l.limits) body.limits = l.limits;
    if (l.expiresAt) body.expiresAt = l.expiresAt;
  }
  if (optOn('ask')) {
    const a = askFromFields('mk');
    if (a.error) return fail(a.error, 'mk-ask-q');
    body.ask = a.value;
  }
  if (optOn('phones')) {
    const iRaw = $('mk-ios').value.trim(), aRaw = $('mk-android').value.trim();
    const i = iRaw ? normaliseUrl(iRaw) : '', a = aRaw ? normaliseUrl(aRaw) : '';
    if ((iRaw && !i) || (aRaw && !a)) return fail('Enter full web addresses for the phones, or leave one empty.', iRaw && !i ? 'mk-ios' : 'mk-android');
    if (!i && !a) return fail('Enter an address for iPhones or for Android phones, or take that option off.', 'mk-ios');
    if (i) body.iosDestination = i;
    if (a) body.androidDestination = a;
  }
  const btn = $('mk-submit'); btn.disabled = true; btn.textContent = 'Making…';
  const { ok, data } = await guestApi('/links', { method: 'POST', body, session: (guestSession() || {}).token || '' });
  btn.disabled = false; btn.textContent = 'Make my QR';
  if (!ok) {
    const why = data.reasons && data.reasons.length ? ' ' + data.reasons.map(r => r.detail).join(' ') : '';
    return fail(friendly(data, 'Could not make the link. Please try again.') + why);
  }
  saveGuestSession(data.session, data.workspace);
  showResult({ kind: 'dynamic', link: data.link, qrPng: data.qr.png, accessCode: data.accessCode, emailDelivery: data.emailDelivery, workspace: data.workspace });
});

$('rs-copy-url').addEventListener('click', () => copyText(lastResult.kind === 'static' ? lastResult.text : lastResult.link.shortUrl, $('rs-copy-url')));
$('rs-dl-png').addEventListener('click', async () => {
  if (!lastResult) return;
  if (lastResult.kind === 'static') { qrCanvas(lastResult.qr, 1024, 2).toBlob(b => download('kaaylink-qr.png', b), 'image/png'); return; }
  const b64 = String(lastResult.qrPng).split(',')[1] || '';
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  download(`kaaylink-${lastResult.link.code}.png`, new Blob([bytes], { type: 'image/png' }));
});
$('rs-dl-svg').addEventListener('click', () => {
  if (!lastResult) return;
  const qr = lastResult.kind === 'static' ? lastResult.qr : buildStaticQr(scanTarget(lastResult.link.shortUrl));
  download(lastResult.kind === 'static' ? 'kaaylink-qr.svg' : `kaaylink-${lastResult.link.code}.svg`, new Blob([qrSvg(qr)], { type: 'image/svg+xml' }));
});
$('rs-copy-code').addEventListener('click', async () => { if (await copyText($('rs-code').textContent, $('rs-copy-code'))) markCodeSaved(); });
$('rs-keycard').addEventListener('click', () => { keyCard($('rs-code').textContent, lastResult && lastResult.link, lastResult && lastResult.workspace); markCodeSaved(); });
$('rs-confirm-copy').addEventListener('click', async () => { if (await copyText($('rs-code').textContent, $('rs-confirm-copy'))) markCodeSaved(); });
$('rs-confirm-go').addEventListener('click', () => { markCodeSaved(); });
$('rs-another').addEventListener('click', () => {
  // Not letting anyone walk away from a key they have not kept.
  if (!codeSaved) { $('rs-confirm').hidden = false; $('rs-confirm').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
  resetMaker(); $('make').scrollIntoView({ behavior: 'smooth' });
});
$('rs-make-dynamic').addEventListener('click', () => {
  const url = lastResult && lastResult.kind === 'static' ? lastResult.text : '';
  closeResult(); setKind('link'); $('mk-url').value = url; $('mk-url').focus();
});
/* From the result to the new link's own page, at a named row if one was asked for. */
function openMadeLink(row) {
  if (!codeSaved) { $('rs-confirm').hidden = false; $('rs-confirm').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
  pendingOpen = lastResult && lastResult.link ? lastResult.link.code : null; pendingRow = row || null; wsStale = true;
  if (location.hash === '#manage') route(); else location.hash = '#manage';
}
$('rs-open').addEventListener('click', () => openMadeLink(null));
document.querySelectorAll('#rs-next [data-open-row]').forEach(b => b.addEventListener('click', () => openMadeLink(b.dataset.openRow)));
$('rs-email-toggle').addEventListener('click', () => { $('rs-email-form').hidden = !$('rs-email-form').hidden; if (!$('rs-email-form').hidden) $('rs-email').focus(); });
$('rs-email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const address = $('rs-email').value.trim(); if (!address) return;
  const btn = $('rs-email-btn'); btn.disabled = true;
  const { ok, data } = await guestApi('/email', { method: 'POST', body: { email: address } });
  btn.disabled = false;
  if (!ok) { setStatus('rs-status', friendly(data, 'Could not send the email.'), 'err'); return; }
  // Attaching an email issues a fresh key (the old one is never stored).
  $('rs-code').textContent = data.accessCode; saveGuestSession(data.session, data.workspace); rememberCode(data.accessCode, data.workspace && data.workspace.id); markCodeSaved();
  $('rs-email-form').hidden = true; $('rs-email-toggle').hidden = true;
  setStatus('rs-status', data.emailDelivery === 'sent' ? `Sent to ${address}. The key shown here is new and replaces the earlier one.` : `We'll email it to ${address} shortly. The key shown here is the new one.`, 'ok');
});

/* ══════════════════════════════════════════════════════════════════════
   MY LINKS
   ══════════════════════════════════════════════════════════════════════ */
let wsLinks = [];
let wsMeta = null;
let openCode = null;
let arriving = true;      // true until My links has been shown once in this visit (and again after signing out)

$('mg-lost').addEventListener('click', () => { $('recover-form').hidden = !$('recover-form').hidden; if (!$('recover-form').hidden) $('rc-email').focus(); });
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
  $('mg-code').value = '';
  await openWorkspaceFromSession(data.revivedLinks);
});
$('recover-form').addEventListener('submit', async (e) => {
  e.preventDefault(); setAlert('rc-alert');
  const address = $('rc-email').value.trim(); if (!address) return;
  const rbtn = e.submitter || $('recover-form').querySelector('button[type="submit"]'); if (rbtn) rbtn.disabled = true;
  const { ok, data } = await guestApi('/recover', { method: 'POST', body: { email: address }, session: '' });
  if (rbtn) rbtn.disabled = false;
  if (!ok) { setAlert('rc-alert', 'error', friendly(data, 'Could not send a new key.')); return; }
  setAlert('rc-alert', 'success', data.emailConfigured === false ? 'Request received. Email delivery is being set up, so this may take a little while.' : (data.message || 'If that address is attached to a key, a new key is on its way.'));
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
  // A link asked for by name (from the result panel) opens. So does the only link there is, once, on arriving:
  // someone with one QR came for that QR. After that the list is the list (deleting a link must not open another).
  const want = pendingOpen || (arriving && !openCode && wsLinks.length === 1 ? wsLinks[0].code : null); pendingOpen = null; arriving = false;
  if (want && wsLinks.some(l => l.code === want)) await openDetail(want);
  else if (openCode && wsLinks.some(l => l.code === openCode)) await openDetail(openCode);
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
function renderWorkspace(ws, revived) {
  $('manage-enter').hidden = !!ws; $('workspace').hidden = !ws;
  if (!ws) { showList(); arriving = true; return; }
  $('ws-meta').innerHTML = `<b>${ws.links}</b> of the ${ws.linkLimit} links a free key can hold${revived ? ` · <b>${plural(revived, 'link')} brought back to life</b>` : ''}`;
  const span = ws.lifetimeDays >= 360 ? 'a year' : `${Math.round(ws.lifetimeDays / 30)} months`;
  $('ws-lifetime').textContent = `Your links are live until ${fmtDate(ws.expiresAt)}; each time you open them with your key, that becomes ${span} from then. `
    + (ws.hasEmail ? `A new key can be emailed to ${ws.email}.` : 'No email is attached, so a lost key cannot be replaced.');
  const kc = knownCode();
  if (kc && $('ws-code-card').hidden) showWsCode(kc, 'Your key', 'Still in this tab only. Copy it or save it as a picture if you have not already.', false);
  if (!kc) $('ws-code-card').hidden = true;
  const list = $('links-list'); list.innerHTML = '';
  if (!wsLinks.length) list.innerHTML = '<p class="note">No links yet. Press New link to make the first.</p>';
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

/* The rows. `for`: 'link' (not on an invitation), 'invite' (only on one), or both when absent.
   value(c) → { on, text }; body(c) → the row's fields; bind(c) wires them after the page is drawn. */
const ROWS = [
  { id: 'guests', for: 'invite', name: 'Guests', go: 'See',
    value: (c) => ({ on: !!(c.data.answers && c.data.answers.answered), text: answersLine(c.data.answers) }),
    body: (c) => `${answersHtml(c.data.answers)}<p class="hint">The guest list has every name. From it you let people in, take them off, close the answers, and download the list. It opens in a new tab.</p><div class="btn-row" style="margin-top:12px"><button type="button" class="btn small" data-host>Open the guest list</button></div>${rowStatus('guests')}` },
  { id: 'invite', for: 'invite', name: 'The invitation', go: 'Change',
    value: (c) => ({ on: true, text: window.KaayInvite ? window.KaayInvite.summary(c.link) : (c.link.invite && c.link.invite.title) || '' }),
    body: (c) => (window.KaayInvite ? window.KaayInvite.editorHtml(c.link) : '<p class="note">The invitation cannot be changed from this page right now.</p>') + rowStatus('invite') },
  { id: 'goes', for: 'link', name: 'Goes to', go: 'Change',
    value: (c) => ({ on: true, text: stripScheme(destOf(c.link)) }),
    body: (c) => `<p class="hint">Every scan goes here from the moment you save. The QR itself does not change.</p>${field('dt-url', 'Address', 'type="url" inputmode="url"', destOf(c.link))}<div class="btn-row"><button type="button" class="btn small" data-save="goes">Save</button></div>${rowStatus('goes')}` },
  { id: 'scans', name: 'Scans', go: 'See',
    value: (c) => { const n = (c.a.points || []).length, life = c.data.lifetime.clicks; return { on: life > 0, text: life ? `${n} in the last ${c.days} days · ${life} in all · last ${fmtAgo(c.data.lifetime.lastClickedAt)}` : 'None yet. Scan it once with your own phone to try it' }; },
    body: (c) => `<div id="dt-sentence"></div><div id="dt-views-host">${viewsHtml('dt', ['graphs', 'table'])}</div><div id="dt-actions"></div>
      <div class="mini-list"><h4>The last few</h4><ul>${(c.a.recentScans || []).slice(0, 5).map(s => `<li><span>${fmtAgo(s.at)} · ${escapeHtml(s.deviceType || 'unknown device')}</span><b>${escapeHtml(s.country || '')}</b></li>`).join('') || '<li><span>No scans yet</span></li>'}</ul></div>
      <p class="hint" style="margin:12px 0">Each scan is listed for ${c.days} days; the total is kept for good.</p>
      <div class="btn-row"><button type="button" class="btn second small" id="dt-csv">Download as CSV</button></div>${rowStatus('scans')}` },
  { id: 'qr', name: 'QR code', go: 'Open',
    value: () => ({ on: true, text: 'PNG or SVG, in your own colours' }),
    body: (c) => c.live ? `<div class="qr-frame"><img alt="QR code for ${escapeHtml(stripScheme(c.link.shortUrl))}" id="dt-qr-img" src="${escapeHtml(qrSrc(c.link.qrUrl))}"></div>
      <div class="field-row"><div class="field"><label class="field-label" for="dt-ink">QR colour</label><input class="field-input" id="dt-ink" type="color" value="#000000"></div><div class="field"><label class="field-label" for="dt-paper">Background</label><input class="field-input" id="dt-paper" type="color" value="#ffffff"></div></div>
      <p class="hint" id="dt-colour-note" style="margin:-6px 0 14px">Keep the QR dark and the background light, or phones struggle.</p>
      <div class="btn-row"><a class="btn small" id="dt-png" href="${escapeHtml(qrSrc(c.link.qrUrl))}?size=1024" target="_blank" rel="noopener">Open the PNG, print size</a><a class="btn second small" id="dt-svg" href="${escapeHtml(qrSrc(c.link.qrUrl).replace(/\.png$/, '.svg'))}" target="_blank" rel="noopener">Open the SVG</a></div>`
      : '<p class="note">The QR picture is here once the link is live.</p>' },
  { id: 'test', for: 'link', name: 'Test a scan', go: 'Try',
    value: () => ({ on: false, text: 'See where a phone would land at any hour, before you print' }),
    body: () => `<div class="field-row"><div class="field"><label class="field-label" for="dt-sim-platform">Phone</label><select class="field-select" id="dt-sim-platform"><option value="ios">iPhone</option><option value="android">Android</option><option value="web">Computer</option></select></div>
      <div class="field"><label class="field-label" for="dt-sim-at">Day and time</label><input class="field-input" id="dt-sim-at" type="datetime-local" value="${escapeHtml(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16))}"></div></div>
      <div class="btn-row"><button type="button" class="btn small" id="dt-sim-go">Show where it goes</button></div><div id="dt-sim-out" class="sim-out" aria-live="polite"></div>` },
  { id: 'night', for: 'link', name: 'At night', go: 'Change',
    value: (c) => nightValue(c.link),
    body: (c) => { const w = nightWindowOf(c.link.schedule); return `<p class="hint">Between these hours a scan goes to the night address instead.</p>${field('dt-night-url', 'Night address', 'type="url" inputmode="url" placeholder="https://your-site.com/closed"', w ? w.url : '')}
      <div class="field-row">${field('dt-night-start', 'Night starts', 'type="time"', w ? w.start : '18:00')}${field('dt-night-end', 'Night ends', 'type="time"', w ? w.end : '06:00')}</div>
      <input type="hidden" id="dt-tz" value="${escapeHtml((c.link.schedule && c.link.schedule.timezone) || browserTz())}">
      <p class="hint" style="margin:-6px 0 14px">On this clock: ${escapeHtml((c.link.schedule && c.link.schedule.timezone) || browserTz())}.</p>
      <div class="btn-row"><button type="button" class="btn small" data-save="night">Save</button>${w ? '<button type="button" class="btn second small" data-clear="night">Turn it off</button>' : ''}</div>${rowStatus('night')}`; } },
  { id: 'limit', for: 'link', name: 'Stops on its own', go: 'Change',
    value: (c) => limitValue(c.link),
    body: (c) => `<p class="hint">After a number of scans, or at the end of a day. Either, both or neither.</p><div class="field-row">${field('dt-max', 'Stop after', 'type="number" min="1" step="1" inputmode="numeric" placeholder="No limit"', c.link.limits && c.link.limits.maxClicks ? c.link.limits.maxClicks : '')}${field('dt-expires', 'Or end on', 'type="date"', dateInputValue(c.link.expiresAt))}</div>
      ${field('dt-fallback', 'After that, send people to', 'type="url" inputmode="url" placeholder="Leave empty for a plain page saying it has ended"', (c.link.limits && c.link.limits.fallbackUrl) || '')}
      <div class="btn-row"><button type="button" class="btn small" data-save="limit">Save</button>${limitValue(c.link).on ? '<button type="button" class="btn second small" data-clear="limit">Take the limit off</button>' : ''}</div>${rowStatus('limit')}` },
  { id: 'ask', for: 'link', name: 'A question first', go: 'Change',
    value: (c) => askValue(c.link, c.data.answers),
    body: (c) => { const a = c.link.ask; return `${a ? answersHtml(c.data.answers) : ''}<p class="hint">Asked before the page opens; people can skip it. The answers are listed for you.</p>
      ${field('dt-ask-q', 'The question', 'maxlength="120"', a ? a.question : 'Are you coming?')}
      <div class="field-row">${field('dt-ask-o1', 'Answer one', 'maxlength="24"', a && a.options[0] ? a.options[0].label : 'Yes')}${field('dt-ask-o2', 'Answer two', 'maxlength="24"', a && a.options[1] ? a.options[1].label : 'Maybe')}</div>
      ${field('dt-ask-o3', 'Answer three, if you want one', 'maxlength="24"', a ? (a.options[2] ? a.options[2].label : '') : 'No')}
      <label class="check" style="margin:-6px 0 12px"><input type="checkbox" id="dt-ask-guests"${!a || a.guests !== false ? ' checked' : ''}> Also ask how many are coming</label>
      <div class="btn-row"><button type="button" class="btn small" data-save="ask">${a ? 'Save' : 'Start asking'}</button>${a ? '<button type="button" class="btn second small" data-host>Open the answers</button><button type="button" class="btn second small" data-clear="ask">Stop asking</button>' : ''}</div>${rowStatus('ask')}`; } },
  { id: 'phones', for: 'link', name: 'iPhone and Android', go: 'Change',
    value: (c) => phonesValue(c.link),
    body: (c) => `<p class="hint">For an app: send each phone to its own store. Leave one empty and that phone goes to the main address.</p>${field('dt-ios', 'iPhones go to', 'type="url" inputmode="url" placeholder="The main address"', (c.link.destinations && c.link.destinations.ios) || '')}${field('dt-android', 'Android phones go to', 'type="url" inputmode="url" placeholder="The main address"', (c.link.destinations && c.link.destinations.android) || '')}
      <div class="btn-row"><button type="button" class="btn small" data-save="phones">Save</button></div>${rowStatus('phones')}` },
  { id: 'share', name: 'Show someone the numbers', go: 'Open',
    value: (c) => shareValue(c.link),
    body: (c) => `<p class="hint">A read-only page of this link's scans at a private address. Whoever has the address can read it; nothing else.</p>
      ${c.reveal ? `<div class="share-box"><div class="short-line"><span class="short-url">${escapeHtml(c.reveal.shareUrl)}</span><button type="button" class="link" id="dt-share-copy">Copy</button></div><p class="note" style="margin-top:6px">Shown once${c.reveal.expiresAt ? `; it works until ${fmtDate(c.reveal.expiresAt)}` : ''}.</p></div>` : (c.link.shared ? `<p class="note">It is shared ${c.link.shareExpiresAt ? `until ${fmtDate(c.link.shareExpiresAt)}` : 'with no end date'}. The address was shown once; a new one replaces it.</p>` : '')}
      <div class="btn-row" style="margin-top:12px">${c.link.shared ? '<button type="button" class="btn small" id="dt-share-rotate">Make a new address</button><button type="button" class="btn second small" id="dt-share">Stop sharing</button>' : '<button type="button" class="btn small" id="dt-share">Make the address</button>'}</div>${rowStatus('share')}` },
  { id: 'name', for: 'link', name: 'Its name', go: 'Change',
    value: (c) => ({ on: !!c.link.title, text: c.link.title || 'No name. A name helps when you have several' }),
    body: (c) => `${field('dt-title', 'Name (only you see it)', 'maxlength="120" placeholder="Menu, front window"', c.link.title || '')}<div class="btn-row"><button type="button" class="btn small" data-save="name">Save</button></div>${rowStatus('name')}` },
  { id: 'campaign', for: 'link', name: 'For a campaign', go: 'Change',
    value: (c) => campaignValue(c.link),
    body: (c) => { const p = placementSelection(c.link); return `<p class="hint">All optional. Say where it is printed to compare places; add tags if you read your own analytics; add costs and dates to see whether the print paid for itself.</p>
      <div class="field-row"><div class="field"><label class="field-label" for="dt-placement">Printed on</label><select class="field-select" id="dt-placement">${placementOptions(p.key)}</select></div><div class="field" id="dt-placement-label-field"${p.key ? '' : ' hidden'}><label class="field-label" for="dt-placement-label">Which one</label><input class="field-input" id="dt-placement-label" maxlength="40" placeholder="Front window" value="${escapeHtml(p.label)}"></div></div>
      <div class="field-row">${field('dt-utm-source', 'Source tag', 'maxlength="100" placeholder="poster"', (c.link.utm && c.link.utm.utm_source) || '')}${field('dt-utm-medium', 'Medium tag', 'maxlength="100" placeholder="qr"', (c.link.utm && c.link.utm.utm_medium) || '')}</div>
      ${field('dt-utm-campaign', 'Campaign tag', 'maxlength="100" placeholder="spring-fair"', (c.link.utm && c.link.utm.utm_campaign) || '')}
      <div class="field-row">${field('dt-print-cost', 'What the print cost', 'type="number" min="0" step="0.01" inputmode="decimal"', c.link.economics && c.link.economics.printCost != null ? c.link.economics.printCost : '')}${field('dt-value', 'What one visit is worth', 'type="number" min="0" step="0.01" inputmode="decimal"', c.link.economics && c.link.economics.valuePerVisit != null ? c.link.economics.valuePerVisit : '')}</div>
      ${field('dt-currency', 'Currency', 'maxlength="3" spellcheck="false" placeholder="USD"', (c.link.economics && c.link.economics.currency) || '')}
      <div class="field-row">${field('dt-camp-start', 'Campaign starts', 'type="date"', dayInputValue(c.link.campaignWindow && c.link.campaignWindow.startAt))}${field('dt-camp-end', 'Campaign ends', 'type="date"', dayInputValue(c.link.campaignWindow && c.link.campaignWindow.endAt))}</div>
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
  if (row) openRow(row.dataset.row); else lit[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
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
  pendingAction = { code, type: action.type, viaToggle: prefill.enabled !== undefined };
  const rowId = applyPrefill(prefill);
  if (rowId) setStatus(`dt-status-${rowId}`, `${action.label}: typed in for you. Save it and the next week will say whether it helped.`, '');
}
async function dismissFinding(code, what, dismissed) {
  const { ok, data } = await guestApi(`/links/${encodeURIComponent(code)}/actions`, { method: 'POST', body: { ...what, applied: false, dismissed } });
  if (!ok) { setStatus('dt-status-scans', friendly(data, 'Could not record that.'), 'err'); return; }
  await openDetail(code);
}
/* After a change lands: the pending fix, if it was the one just applied, is noted so its effect can be read later. */
async function recordApplied(code, viaToggle) {
  if (!pendingAction || pendingAction.code !== code || pendingAction.viaToggle !== viaToggle) return true;
  const { type } = pendingAction; pendingAction = null;
  const { ok } = await guestApi(`/links/${encodeURIComponent(code)}/actions`, { method: 'POST', body: { type, applied: true } });
  return ok;
}

function openRow(id, { scroll = true } = {}) {
  const box = $('detail');
  box.querySelectorAll('.row').forEach(r => setRow(r, r.dataset.row === id));
  const row = box.querySelector(`.row[data-row="${id}"]`);
  if (row && scroll) row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function setRow(row, open) {
  row.dataset.open = String(open);
  const head = row.querySelector('.row-head'), body = row.querySelector('.row-body');
  head.setAttribute('aria-expanded', String(open)); body.hidden = !open;
  row.querySelector('.row-go').textContent = open ? 'Close' : row.dataset.go;
}

let detailSeq = 0;
let shareReveal = null;
async function openDetail(code) {
  const seq = ++detailSeq;
  const box = $('detail');
  const same = box.dataset.code === code && !box.hidden;
  const wasOpen = same ? ((box.querySelector('.row[data-open="true"]') || {}).dataset || {}).row : null;
  const viewWas = same ? ((box.querySelector('.views-nav button[aria-pressed="true"]') || {}).dataset || {}).view : null;
  openCode = code; pendingAction = null;
  if (!sample) $('ws-chrome').hidden = true;
  box.dataset.code = code; box.hidden = false;
  if (!same) box.innerHTML = `${sample ? '' : '<p class="lp-back"><button type="button" class="link" data-back>‹ All my links</button></p>'}<p class="note">Loading…</p>`;
  const backNow = box.querySelector('[data-back]'); if (backNow) backNow.addEventListener('click', showList);
  const { ok, data } = await guestApi(`/links/${encodeURIComponent(code)}/analytics?tz=${encodeURIComponent(browserTz())}`);
  if (seq !== detailSeq) return; // a newer link was opened meanwhile
  if (!ok) { box.innerHTML = `${sample ? '' : '<p class="lp-back"><button type="button" class="link" data-back>‹ All my links</button></p>'}<p class="alert error show">${escapeHtml(friendly(data, 'Could not load this link.'))}</p>`; const b = box.querySelector('[data-back]'); if (b) b.addEventListener('click', showList); return; }
  const link = data.link, a = data.analytics;
  const reveal = shareReveal && shareReveal.code === code ? shareReveal : null; shareReveal = null;
  const c = { code, link, a, data, days: a.window.retentionDays, readOnly: !!sample, reveal, live: !(link.status === 'held' || link.status === 'blocked'), isInvite: !!link.invite };
  const rows = ROWS.filter(r => !r.for || (r.for === 'invite') === c.isInvite);
  const stateWords = link.status === 'blocked' ? `The safety check stopped this link. <a class="link" href="https://kaayko.com/kortex/appeal?code=${encodeURIComponent(link.code)}">Ask for a review</a>.`
    : link.status === 'held' ? 'It goes live as soon as it has been checked.'
    : !link.enabled ? 'A scan shows a page saying the link is paused.' : (c.isInvite ? 'Guests can open it and answer.' : 'Scans go to the address below.');
  box.innerHTML = `
    ${sample ? '' : '<p class="lp-back"><button type="button" class="link" data-back>‹ All my links</button></p>'}
    <div class="lp-head">
      <div class="lp-id">
        <div class="lp-name">${escapeHtml((c.isInvite && link.invite.title) || link.title || 'A link with no name yet')}</div>
        <div class="lp-addr"><span class="short-url">${escapeHtml(stripScheme(link.shortUrl))}</span><button type="button" class="link" id="dt-copy">Copy</button></div>
        <p class="lp-state">${stateChip(link)}${stateWords}</p>
        ${link.ask ? `<div class="lp-doors"><button type="button" class="btn small" data-host>${c.isInvite ? 'Open the guest list' : 'Open the answers'}</button><span class="lp-tally">${escapeHtml(answersLine(data.answers))}</span></div><p class="status" id="dt-status-head" hidden></p>` : ''}
      </div>
      ${c.live ? `<div class="lp-qr"><div class="qr-frame"><img alt="QR code for ${escapeHtml(stripScheme(link.shortUrl))}" src="${escapeHtml(qrSrc(link.qrUrl))}"></div><div class="lp-qr-acts"><a class="link" href="${escapeHtml(qrSrc(link.qrUrl))}?size=1024" target="_blank" rel="noopener">Get the PNG</a><a class="link" href="${escapeHtml(qrSrc(link.qrUrl).replace(/\.png$/, '.svg'))}" target="_blank" rel="noopener">Get the SVG</a></div></div>` : ''}
    </div>
    <div class="rows">
      ${rows.map(r => { const v = r.value(c); return `<div class="row" data-row="${r.id}" data-open="false" data-go="${r.go}">
        <button type="button" class="row-head" aria-expanded="false" aria-controls="dt-row-${r.id}"><span class="row-name">${r.name}</span><span class="row-val${v.on ? ' on' : ''}">${escapeHtml(v.text)}</span><span class="row-go">${r.go}</span></button>
        <div class="row-body" id="dt-row-${r.id}" hidden>${r.body(c)}</div></div>`; }).join('')}
    </div>
    <div class="lp-end">
      <button type="button" class="btn second small" id="dt-toggle">${link.enabled ? 'Pause this link' : 'Make it live again'}</button>
      <button type="button" class="btn danger small" id="dt-delete">Delete this link</button>
    </div>
    <p class="status" id="dt-status-end" hidden></p>`;
  bindDetail(box, c);
  if (viewWas && viewWas !== 'graphs') { const vb = box.querySelector(`.views-nav button[data-view="${viewWas}"]`); if (vb) vb.click(); }
  if (wasOpen && box.querySelector(`.row[data-row="${wasOpen}"]`)) openRow(wasOpen, { scroll: false });
  else if (reveal) openRow('share');
  if (!same) { const top = box.getBoundingClientRect().top + window.scrollY - 72; window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); }
}

function bindDetail(box, c) {
  const { code, link, a, data } = c;
  const say = (row, msg, tone) => setStatus(`dt-status-${row}`, msg, tone);
  const back = box.querySelector('[data-back]'); if (back) back.addEventListener('click', showList);
  box.querySelectorAll('.row-head').forEach(h => h.addEventListener('click', () => {
    const row = h.parentElement, open = row.dataset.open !== 'true';
    box.querySelectorAll('.row').forEach(r => setRow(r, r === row ? open : false));
    if (open) row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }));
  $('dt-copy').addEventListener('click', () => copyText(link.shortUrl, $('dt-copy')));

  /* One PATCH per row: only what that row owns is sent. */
  const save = async (row, body, done) => {
    if (c.readOnly) return say(row, FRIENDLY.READ_ONLY_DEMO, 'err');
    const btn = box.querySelector(`[data-save="${row}"], [data-clear="${row}"]`); if (btn) btn.disabled = true;
    const { ok, data: d } = await guestApi(`/links/${encodeURIComponent(code)}`, { method: 'PATCH', body });
    if (btn) btn.disabled = false;
    if (!ok) return say(row, friendly(d, 'Could not save.') + (d.reasons ? ' ' + d.reasons.map(r => r.detail).join(' ') : ''), 'err');
    await recordApplied(code, false);
    await readLinks(); await openDetail(code);
    setStatus(`dt-status-${row}`, done, 'ok');
  };
  const SAVERS = {
    goes: () => { const url = normaliseUrl($('dt-url').value); if (!url) return say('goes', 'Enter a full web address.', 'err'); save('goes', { destination: url }, 'Saved. Every scan now goes to the new address.'); },
    night: () => { const n = nightFromFields('dt'); if (n.error) return say('night', n.error, 'err'); if (!n.value) return say('night', 'Enter the night address.', 'err'); save('night', { schedule: n.value }, 'Saved.'); },
    limit: () => { const l = limitFromFields('dt'); if (l.error) return say('limit', l.error, 'err'); save('limit', { limits: l.limits, expiresAt: l.expiresAt }, l.any ? 'Saved.' : 'Saved. It never stops on its own.'); },
    ask: () => { const q = askFromFields('dt'); if (q.error) return say('ask', q.error, 'err'); save('ask', { ask: q.value }, 'Saved. The next scan is asked.'); },
    phones: () => { const iRaw = $('dt-ios').value.trim(), aRaw = $('dt-android').value.trim(); const i = iRaw ? normaliseUrl(iRaw) : '', an = aRaw ? normaliseUrl(aRaw) : ''; if ((iRaw && !i) || (aRaw && !an)) return say('phones', 'Enter full web addresses, or leave one empty.', 'err'); save('phones', { iosDestination: i, androidDestination: an }, 'Saved.'); },
    name: () => save('name', { title: $('dt-title').value.trim() }, 'Saved.'),
    campaign: () => {
      const key = $('dt-placement').value, label = $('dt-placement-label').value.trim();
      if (PERSONAL_LOOKING.test(label)) return say('campaign', 'Name the place in a few words, without an email, phone number or address.', 'err');
      const cost = $('dt-print-cost').value.trim(), value = $('dt-value').value.trim();
      if ((cost && !(Number(cost) >= 0)) || (value && !(Number(value) >= 0))) return say('campaign', 'The cost and the worth of a visit must be numbers of zero or more.', 'err');
      const start = $('dt-camp-start').value, end = $('dt-camp-end').value;
      if (start && end && end < start) return say('campaign', 'The campaign has to end after it starts.', 'err');
      save('campaign', {
        placement: key ? { key, label: label || null } : null, utm: utmFromFields('dt'),
        economics: (cost || value) ? { printCost: cost ? Number(cost) : undefined, valuePerVisit: value ? Number(value) : undefined, currency: $('dt-currency').value.trim() || undefined } : null,
        campaignWindow: (start || end) ? { startAt: start || undefined, endAt: end || undefined } : null
      }, 'Saved.');
    },
    invite: () => { if (!window.KaayInvite) return; const r = window.KaayInvite.readEditor(); if (r.error) return say('invite', r.error, 'err'); save('invite', { invite: r.value }, 'Saved. Guests see the change at once.'); },
  };
  const CLEARERS = {
    night: () => save('night', { schedule: null }, 'Off. The same address day and night.'),
    limit: () => save('limit', { limits: null, expiresAt: null }, 'Off. It never stops on its own.'),
    ask: () => save('ask', { ask: null }, 'Off. A scan goes straight to the page.'),
  };
  box.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', () => SAVERS[b.dataset.save] && SAVERS[b.dataset.save]()));
  box.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => CLEARERS[b.dataset.clear] && CLEARERS[b.dataset.clear]()));
  // Enter in a row's field saves that row.
  box.querySelectorAll('.row-body').forEach(body => body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input:not([type=checkbox])')) { const s = body.querySelector('[data-save]'); if (s) { e.preventDefault(); s.click(); } } }));

  /* Scans */
  const points = (a.points || []).map(p => ptOf(p, false));
  const lostPoints = ((a.outcomes && a.outcomes.points) || []).map(ptOfLost);
  $('dt-sentence').innerHTML = points.length ? window.KortexViews.plainSummary(a) : '';
  if (points.length) mountViews('dt', { points, lostPoints, hasCode: false, uniquePeople: a.unique ? a.unique.distinctVisitors : null, windowRows: link.schedule ? tallyOf(points, 'win').map(r => ({ ...r, value: r.value === '—' ? 'day address' : 'night address' })) : null });
  else $('dt-views-host').innerHTML = '';
  renderActionCenter($('dt-actions'), a, { brief: true, readOnly: c.readOnly, onAction: (finding, opts) => actOnFinding(code, finding, opts) });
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
    out.innerHTML = `<b>${escapeHtml(outcome)}${p.destination ? ':' : '.'}</b> ${p.destination ? `<a class="link" href="${escapeHtml(p.destination)}" target="_blank" rel="noopener">${escapeHtml(stripScheme(p.destination))}</a>` : ''}<br><span class="hint">${escapeHtml(why)}${p.timeZone ? ` Clock: ${escapeHtml(p.timeZone)}.` : ''}</span>`;
  });

  /* Placement: the "which one" field belongs to a chosen place only. */
  if ($('dt-placement')) $('dt-placement').addEventListener('change', () => { const f = $('dt-placement-label-field'); f.hidden = !$('dt-placement').value; if (f.hidden) $('dt-placement-label').value = ''; else $('dt-placement-label').focus(); });

  /* Sharing the numbers */
  const mintShare = async (suffix) => {
    if (c.readOnly) return say('share', FRIENDLY.READ_ONLY_DEMO, 'err');
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}/share${suffix}`, { method: 'POST', body: {} });
    if (!k) return say('share', friendly(d, 'Could not make the address.'), 'err');
    shareReveal = { code, shareUrl: d.shareUrl, expiresAt: d.expiresAt };
    await readLinks(); await openDetail(code);
    say('share', 'Copy the address now: it is shown once.', 'ok');
  };
  $('dt-share').addEventListener('click', async () => {
    if (!link.shared) return mintShare('');
    if (c.readOnly) return say('share', FRIENDLY.READ_ONLY_DEMO, 'err');
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}/share`, { method: 'DELETE' });
    if (!k) return say('share', friendly(d, 'Could not stop sharing.'), 'err');
    await readLinks(); await openDetail(code);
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
    await readLinks(); await openDetail(code);
    setStatus('dt-status-end', link.enabled ? 'Paused. A scan now shows a page saying so.' : 'Live again. Scans go through from this second.', 'ok');
  });
  $('dt-delete').addEventListener('click', async () => {
    if (c.readOnly) return setStatus('dt-status-end', FRIENDLY.READ_ONLY_DEMO, 'err');
    if (!confirm('Delete this link? Anything printed with its QR will stop working. This cannot be undone.')) return;
    const { ok: k, data: d } = await guestApi(`/links/${encodeURIComponent(code)}`, { method: 'DELETE' });
    if (!k) return setStatus('dt-status-end', friendly(d, 'Could not delete it.'), 'err');
    showList(); wsStale = true; await openWorkspaceFromSession();
  });
  if (window.KaayInvite && c.isInvite) window.KaayInvite.bindEditor();
}

/* ── the owner's own controls ── */
$('ws-add').addEventListener('click', () => { if ($('result').classList.contains('show') && codeSaved) resetMaker(); if (kind !== 'link' && leaveResult()) setKind('link'); location.hash = '#make'; setTimeout(() => $('mk-url').focus({ preventScroll: true }), 200); });
$('ws-delete').addEventListener('click', async () => {
  const code = prompt('Delete everything? Every link, every scan and every answer goes, and anything printed with these QRs stops working. Type your key to confirm.');
  if (!code) return;
  const { ok, data } = await guestApi('/workspace', { method: 'DELETE', body: { accessCode: code.trim() } });
  if (!ok) { alert(friendly(data, 'Could not delete it.')); return; }
  clearGuestSession(); forgetCode(); wsLinks = []; wsMeta = null; showList(); renderWorkspace(null);
  alert(`Deleted: ${plural(data.deleted.links, 'link')}, ${plural(data.deleted.events, 'scan record')}, ${plural(data.deleted.answers, 'answer')}.`);
});
$('ws-forget').addEventListener('click', () => { clearGuestSession(); forgetCode(); wsLinks = []; wsMeta = null; wsStale = true; showList(); renderWorkspace(null); });
$('ws-email').addEventListener('click', () => { $('ws-email-form').hidden = !$('ws-email-form').hidden; if (!$('ws-email-form').hidden) $('ws-email-input').focus(); });
$('ws-email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const address = $('ws-email-input').value.trim(); if (!address) return;
  const ebtn = e.submitter || $('ws-email-form').querySelector('button[type="submit"]'); if (ebtn) ebtn.disabled = true;
  const { ok, data } = await guestApi('/email', { method: 'POST', body: { email: address } });
  if (ebtn) ebtn.disabled = false;
  if (!ok) { setStatus('ws-email-status', friendly(data, 'Could not send.'), 'err'); return; }
  saveGuestSession(data.session, data.workspace); wsMeta = data.workspace; rememberCode(data.accessCode, data.workspace && data.workspace.id); renderWorkspace(wsMeta);
  showWsCode(data.accessCode, 'Your new key', 'Your earlier key no longer works. Copy this one or save it as a picture now.');
  $('ws-email-form').hidden = true;
  setStatus('ws-email-status', `${data.emailDelivery === 'sent' ? 'Sent to' : 'It will be emailed to'} ${address}. Your earlier key no longer works.`, 'ok');
});
function showWsCode(code, label, note, scroll = true) {
  $('ws-code-card').hidden = false; $('ws-code').textContent = code; $('ws-code-label').textContent = label; $('ws-code-note').textContent = note;
  if (scroll) $('ws-code-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('ws-copy-code').addEventListener('click', () => copyText($('ws-code').textContent, $('ws-copy-code')));
$('ws-export').addEventListener('click', () => guestDownload('/workspace/export.csv', 'kaaylink-links.csv', $('ws-export')));
$('ws-keycard').addEventListener('click', () => keyCard($('ws-code').textContent, null, wsMeta));
$('ws-rotate').addEventListener('click', async () => {
  if (!confirm('Get a new key? Your current key stops working the moment the new one appears, and the new one is shown once.')) return;
  if ($('ws-rotate').disabled) return; $('ws-rotate').disabled = true;
  const { ok, data } = await guestApi('/rotate', { method: 'POST' });
  $('ws-rotate').disabled = false;
  if (!ok) { setStatus('ws-email-status', friendly(data, 'Could not make a new key.'), 'err'); return; }
  saveGuestSession(data.session, data.workspace || wsMeta); rememberCode(data.accessCode, (data.workspace || wsMeta || {}).id);
  showWsCode(data.accessCode, 'Your new key', 'Your earlier key no longer works. Copy this one or save it as a picture now.');
});

/* ── every link together ── */
let overviewKey = null;
const WORKSPACE_INSIGHT_KEYS = ['placementPerformance', 'safetyImpact', 'utmHealth', 'anomalies'];
async function loadOverview(ws) {
  // One read per state of the list: drawing the list again must not read 25 links' scans again.
  const key = `${ws.id || ''}:${wsLinks.map(l => `${l.code}:${l.clickCount || 0}:${l.enabled}:${l.status}`).join('|')}`;
  const box = $('ws-overview'); box.hidden = false;
  if (key === overviewKey) return;
  overviewKey = key;
  $('ov-queue').innerHTML = ''; $('ov-views-host').innerHTML = '<p class="note">Reading the last seven days…</p>';
  const { ok, data } = await guestApi(`/workspace/analytics?tz=${encodeURIComponent(browserTz())}`);
  if (!ok) { $('ov-views-host').innerHTML = `<p class="note">${escapeHtml(friendly(data, 'Could not read them just now.'))}</p>`; overviewKey = null; return; }
  const points = (data.points || []).map(p => ptOf(p, true));
  const observed = data.links.reduce((s, l) => s + l.observed, 0);
  $('ov-note').textContent = `${plural(data.links.length, 'link')}, ${plural(observed, 'scan')} in ${data.window.days} days. Hours are on your clock (${browserTz()}).`;
  renderWorkspaceQueue($('ov-queue'), data, { onOpen: async (code, finding) => { await openDetail(code); if (finding && finding.action) actOnFinding(code, finding); } });
  $('ov-views-host').innerHTML = '<div id="ov-insights"></div>' + viewsHtml('ov', ['graphs', 'table']);
  mountViews('ov', { points, lostPoints: [], hasCode: true, linkRows: data.links, uniquePeople: data.uniquePeople });
  renderInsights($('ov-insights'), data.insights, { keys: WORKSPACE_INSIGHT_KEYS, compact: true });
}

/* ══════════════════════════════════════════════════════════════════════
   EXAMPLES: a real link's page, read-only, on the front page
   ══════════════════════════════════════════════════════════════════════ */
/* `which` is one of the three cards (KX-DEMO-…) or a sample link's own name; `row` opens that row; `slotId` is where on the page it appears. */
async function openExample(which, { row = null, slotId = 'example-slot' } = {}) {
  const code = DEMO_CODES[which] || which; if (!code) return;
  if (sample) closeExample();
  const slot = $(slotId);
  slot.innerHTML = '<p class="note">Opening a real one…</p>'; slot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  if (!demoToken || demoToken.exp < Date.now()) {
    const { ok, data } = await guestApi('/demo', { session: '' });
    if (!ok) { slot.innerHTML = `<p class="alert error show">${escapeHtml(friendly(data, 'Could not open it just now. Try again in a minute.'))}</p>`; return; }
    demoToken = { token: data.session, exp: Date.now() + 60 * 60e3 };
  }
  sample = { token: demoToken.token, code, slotId };
  const ws = await guestApi('/workspace');
  wsLinks = ws.ok ? (ws.data.links || []).filter(l => l.code === code) : []; wsStale = true;
  slot.innerHTML = '<div class="example-bar"><p><b>A real link, read-only.</b> This is the page its owner sees. Press anything; nothing can be changed.</p><button type="button" class="btn second small" data-close-example>Close it</button></div>';
  slot.appendChild($('detail'));
  slot.querySelector('[data-close-example]').addEventListener('click', () => { const back = slot.parentElement; closeExample(); back.scrollIntoView({ behavior: 'smooth' }); });
  await openDetail(code);
  if (row && $('detail').querySelector(`.row[data-row="${row}"]`)) openRow(row, { scroll: false });
  const top = slot.getBoundingClientRect().top + window.scrollY - 72; window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  if (row) { const r = $('detail').querySelector(`.row[data-row="${row}"]`); if (r) setTimeout(() => r.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350); }
}
function closeExample(message) {
  const slotId = (sample && sample.slotId) || 'example-slot';
  sample = null; wsLinks = []; wsStale = true; openCode = null;
  const d = $('detail'); d.hidden = true; d.innerHTML = ''; delete d.dataset.code;
  $('detail-home').appendChild(d);
  ['example-slot', 'feature-slot'].forEach(id => { $(id).innerHTML = ''; });
  if (message) $(slotId).innerHTML = `<p class="alert error show">${escapeHtml(message)}</p>`;
}
document.querySelectorAll('[data-example]').forEach(b => b.addEventListener('click', () => openExample(b.dataset.example)));
document.querySelectorAll('[data-example-code]').forEach(b => b.addEventListener('click', () => openExample(b.dataset.exampleCode, { row: b.dataset.row, slotId: 'feature-slot' })));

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
      body: JSON.stringify({ name, email, organization: org, useCase: `${$('rq-plan').value} plan — ${$('rq-use-case').value}` })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong.');
    $('rq-ok-email').textContent = email; $('rq-ok').classList.add('show');
    btn.textContent = 'Sent';
  } catch (err) {
    setAlert('rq-alert', 'error', err.message || 'Something went wrong. Please try again.');
    btn.disabled = false; btn.textContent = 'Send the request';
  }
});
if (/^#connect/.test(location.hash)) $('team-ask').open = true;

/* ── start ── */
$('year').textContent = new Date().getFullYear();
forgetSampleSession();
setKind('link');
loadCaps();
if (!location.hash && guestSession()) history.replaceState(null, '', '#manage');
route();
