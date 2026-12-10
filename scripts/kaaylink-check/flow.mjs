#!/usr/bin/env node
/**
 * flow.mjs — use kaay.link the way an owner, a guest and a scanner would, in
 * real headless Chrome against the LIVE API, and write down what each step did.
 *
 *   node scripts/kaaylink-check/flow.mjs <out-dir> <stage> [base-url]
 *
 * Stages, in order: create, rows, scans, after-scans, invite, workspace, cleanup.
 * `invite-hard` (after create and invite) is a guest and a host doing the awkward things: full, passcode, let in, close.
 * `numbers` (after create and invite) scans past the cap and reads Scans, the shared page and All my links together.
 * `create` makes ONE real free workspace on production
 * with a test link pointing at example.com; `invite` adds a test invitation;
 * `cleanup` deletes the workspace again. Never leave a run without `cleanup`.
 * <out-dir> must be OUTSIDE the repo: it holds screenshots, downloads and the
 * test key. Secrets the flow needs between stages (the test
 * workspace's key, a host link, a share address) are kept in
 * <out-dir>/.secrets.json (mode 600), never printed and never written to a
 * report. The test workspace is deleted by the `cleanup` stage.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, chmodSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = process.argv[2], STAGE = process.argv[3], BASE = process.argv[4] || 'https://kaay.link/';
if (!OUT || !STAGE) { console.error('usage: kl-flow.mjs <out-dir> <stage> [base]'); process.exit(2); }
mkdirSync(OUT, { recursive: true }); mkdirSync(join(OUT, 'downloads'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECRETS_FILE = join(OUT, '.secrets.json');
const S = existsSync(SECRETS_FILE) ? JSON.parse(readFileSync(SECRETS_FILE, 'utf8')) : {};
const saveSecrets = () => { writeFileSync(SECRETS_FILE, JSON.stringify(S)); chmodSync(SECRETS_FILE, 0o600); };
const SECRET_VALUES = () => Object.entries(S).filter(([k]) => /key|host|share/i.test(k)).map(([, v]) => v).filter((v) => typeof v === 'string' && v.length > 8);
const scrub = (x) => { let t = typeof x === 'string' ? x : JSON.stringify(x); for (const v of SECRET_VALUES()) t = t.split(v).join('«secret»'); return typeof x === 'string' ? t : JSON.parse(t); };

const UA = {
  desktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};
const VIEW = {
  desktop: { width: 1512, height: 830, mobile: false, dpr: 1, ua: UA.desktop },
  iphone: { width: 390, height: 844, mobile: true, dpr: 2, ua: UA.iphone },
  android: { width: 412, height: 915, mobile: true, dpr: 2, ua: UA.android },
};

/* Helpers every page gets, before its own scripts run. */
const HELPERS = `(() => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => { window.__csp.push((e.effectiveDirective || e.violatedDirective) + ' blocked ' + (e.blockedURI || '').slice(0, 120)); });
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const q = (s) => typeof s === 'string' ? document.querySelector(s) : s;
  const vis = (s) => { const e = q(s); if (!e) return false; const r = e.getBoundingClientRect(), c = getComputedStyle(e); if (!(r.width > 0 && r.height > 0) || c.visibility === 'hidden' || c.display === 'none') return false; for (let d = e.parentElement && e.parentElement.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { if (!d.open && !(e.closest('summary') && e.closest('summary').parentElement === d)) return false; } return true; };
  window.__h = {
    wait, vis,
    text: (s) => { const e = q(s); return e ? (e.innerText || e.textContent || '').trim().replace(/\\s+/g, ' ') : null; },
    set: (s, v) => { const e = q(s); if (!e) throw new Error('no element ' + s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return e; },
    check: (s, on) => { const e = q(s); if (!e) throw new Error('no element ' + s); if (e.checked !== on) e.click(); return e; },
    click: (s) => { const e = q(s); if (!e) throw new Error('no element ' + s); e.click(); return e; },
    until: async (fn, ms = 12000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { try { const v = fn(); if (v) return v; } catch (_) {} await wait(150); } return null; },
    visTexts: (s) => [...document.querySelectorAll(s)].filter(vis).map(e => (e.innerText || e.value || e.getAttribute('aria-label') || e.id || '').trim().replace(/\\s+/g, ' ').slice(0, 40)),
    inFold: (s) => { const e = q(s); const d = e && e.parentElement && e.parentElement.closest('details'); return d ? (d.id || d.querySelector('summary').textContent.trim()) + (d.open ? ' (open)' : ' (closed)') : null; },
    row: async (id) => { const r = document.querySelector('#detail .row[data-row="' + id + '"]'); if (!r) throw new Error('no row ' + id); if (r.dataset.open !== 'true') { (r.querySelector('.row-head') || document.querySelector('#detail [data-open-qr]')).click(); await wait(300); } return r; },
    rowVal: (id) => { const r = document.querySelector('#detail .row[data-row="' + id + '"] .row-val'); return r ? r.textContent.trim().replace(/\\s+/g, ' ') : null; },
    rows: () => [...document.querySelectorAll('#detail .row')].filter(r => r.querySelector('.row-name')).map(r => r.querySelector('.row-name').textContent.trim() + ': ' + r.querySelector('.row-val').textContent.trim().replace(/\\s+/g, ' ').slice(0, 70)),
    press: async (sel, statusId, ms = 20000) => { const st = document.getElementById(statusId); if (st) { st.hidden = true; st.textContent = ''; } const b = document.querySelector(sel); if (!b) throw new Error('no button ' + sel); b.click(); await wait(300); const yes = document.querySelector('.ask-here .ask-yes'); if (yes) yes.click(); const t0 = performance.now(); while (performance.now() - t0 < ms) { const s = document.getElementById(statusId); if (s && !s.hidden && s.textContent.trim().length > 2) return s.textContent.trim(); await wait(150); } return '(no message within ' + ms + 'ms)'; },
    imgOk: async (s) => { const i = q(s); if (!i) return 'no image'; for (let k = 0; k < 40 && !i.complete; k++) await wait(150); return i.complete && i.naturalWidth > 0 ? 'loaded' : 'BROKEN'; },
  };
})();`;

async function browser() {
  const profile = join(OUT, '.profile-' + STAGE);
  rmSync(profile, { recursive: true, force: true });
  const port = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-component-update', '--disable-background-networking', 'about:blank'], { stdio: 'ignore' });
  let version;
  for (let i = 0; i < 60 && !version; i++) { await sleep(200); try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (_) {} }
  if (!version) { proc.kill(); throw new Error('Chrome did not start'); }
  return { port, close: async () => { proc.kill('SIGTERM'); await sleep(800); rmSync(profile, { recursive: true, force: true }); } };
}

async function openTab(port, viewName) {
  const view = VIEW[viewName];
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const log = []; const reqUrl = new Map(); let docStatus = null;
  const dialog = { promptText: '' };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    const p = msg.params || {};
    if (msg.method === 'Runtime.exceptionThrown') log.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').split('\n')[0].slice(0, 240));
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') log.push('console.error: ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240));
    if (msg.method === 'Log.entryAdded' && p.entry && p.entry.level === 'error') log.push('log: ' + String(p.entry.text || '').slice(0, 200) + (p.entry.url ? ' @ ' + String(p.entry.url).slice(0, 110) : ''));
    if (msg.method === 'Network.requestWillBeSent') { reqUrl.set(p.requestId, p.request.url); if (p.type === 'Document') docStatus = null; }
    if (msg.method === 'Network.responseReceived') { const r = p.response; if (p.type === 'Document') docStatus = r.status; if (r.status >= 400) log.push(`http ${r.status} ${p.type} ${r.url.slice(0, 140)}`); }
    if (msg.method === 'Network.loadingFailed' && !p.canceled && p.type !== 'Ping') log.push(`failed ${p.errorText}${p.blockedReason ? ' (' + p.blockedReason + ')' : ''} ${p.type} ${(reqUrl.get(p.requestId) || '').slice(0, 140)}`);
    if (msg.method === 'Page.javascriptDialogOpening') { log.push(`dialog ${p.type}: ${String(p.message).slice(0, 260)}`); send('Page.handleJavaScriptDialog', { accept: true, promptText: dialog.promptText }); }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Log.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.dpr, mobile: view.mobile });
  if (view.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Network.setUserAgentOverride', { userAgent: view.ua });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HELPERS });
  try { await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: join(OUT, 'downloads') }); } catch (_) {}
  try { await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: join(OUT, 'downloads') }); } catch (_) {}
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (out.result?.exceptionDetails) throw new Error(out.result.exceptionDetails.exception?.description || out.result.exceptionDetails.text || 'evaluate failed');
    return out.result?.result?.value;
  };
  return {
    view: viewName, send, evaluate, dialog,
    goto: async (url, wait = 3500) => { await send('Page.navigate', { url }); await sleep(wait); },
    mark: () => log.length,
    since: (n) => [...new Set(log.slice(n))],
    status: () => docStatus,
    shot: async (name) => { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); if (s.result?.data) { const f = join(OUT, name + '.jpg'); writeFileSync(f, Buffer.from(s.result.data, 'base64')); return f; } return null; },
    close: () => { try { ws.close(); } catch (_) {} fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {}); },
  };
}

const steps = [];
let failures = 0;
/* `allow`: noise this step is MEANT to cause (a 409 when the room is full), so it is not a failure.
   `expect`: (result) => '' when the step did what it should, or a few words on what was wrong. */
async function step(tab, name, js, { shot = false, allow = null, expect = null } = {}) {
  const n = tab.mark(); const rec = { step: name, on: tab.view };
  try {
    const v = await tab.evaluate(`(async () => { const h = window.__h; ${js} })()`);
    if (v && typeof v === 'object' && v.__secret) { Object.assign(S, v.__secret); delete v.__secret; saveSecrets(); }
    rec.result = v;
  } catch (e) { rec.error = e.message.slice(0, 500); }
  await sleep(350);
  const noise = tab.since(n); if (noise.length) rec.log = noise;
  try { const csp = await tab.evaluate('(() => { const c = [...new Set(window.__csp || [])]; window.__csp = []; return c; })()'); if (csp.length) rec.blockedByPolicy = csp; } catch (_) {}
  if (shot) { try { rec.shot = await tab.shot(`${STAGE}--${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`); } catch (_) {} }
  const clean = scrub(rec); steps.push(clean);
  const bad = (clean.log || []).filter(l => /exception|console\.error|http [45]|failed/i.test(l) && !(allow && allow.test(l)));
  let wrong = ''; if (expect && !clean.error) { try { wrong = expect(clean.result) || ''; } catch (e) { wrong = 'expect threw: ' + e.message; } }
  if (wrong) clean.wrong = wrong;
  const flag = clean.error || bad.length || clean.blockedByPolicy || wrong ? 'XX' : 'ok';
  if (flag === 'XX') failures++;
  console.log(`${flag}  ${name} [${tab.view}]${clean.error ? '  ERROR ' + clean.error : ''}${wrong ? '  WRONG: ' + wrong : ''}`);
  if (clean.result !== undefined && clean.result !== null) console.log('      ' + JSON.stringify(clean.result).slice(0, 900));
  (clean.log || []).slice(0, 6).forEach(l => console.log('      · ' + l));
  (clean.blockedByPolicy || []).forEach(l => console.log('      · POLICY ' + l));
  return rec.result;
}
/* A visit in a fresh tab (a scanner, a guest, a member of the public). */
async function visit(port, viewName, name, url, js = 'return null;', { wait = 4500, shot = true, keep = false } = {}) {
  const tab = await openTab(port, viewName);
  await tab.goto(url, wait);
  const r = await step(tab, name, `const out = await (async () => { ${js} })(); return { status: ${'__STATUS__'}, finalUrl: location.href.slice(0, 160), title: document.title.slice(0, 80), ...(out && typeof out === 'object' ? out : { value: out }) };`.replace('__STATUS__', String(tab.status())), { shot });
  if (keep) return { tab, r };
  tab.close(); return { r };
}
const openWithKey = `
  h.set('#mg-code', ${'__KEY__'}); document.querySelector('#code-form').requestSubmit();
  const ok = await h.until(() => !document.querySelector('#workspace').hidden || (document.querySelector('#mg-alert').textContent.trim()), 15000);
  if (document.querySelector('#workspace').hidden) return { opened: false, alert: h.text('#mg-alert') };
`;
const withKey = (js) => js.replace('__KEY__', JSON.stringify(S.key || ''));
const openLink = (codeExpr) => `
  { const want = ${codeExpr}; const row = [...document.querySelectorAll('#links-list .link-row')].find(r => r.innerText.includes('kaay.link/' + want)); if (!row) return { opened: false, why: 'no row for ' + want, rows: h.visTexts('#links-list .link-row') }; row.click();
    await h.until(() => document.querySelector('#detail .lp-state, #detail .alert'), 15000); await h.wait(600); }
`;

const b = await browser();
const NOW = new Date();
const hh = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const J = JSON.stringify;
/* On the rebuilt page: My links, the key, then the list. */
const openKey2 = () => `
  if (location.hash !== '#manage') { location.hash = '#manage'; await h.wait(500); }
  h.set('#mg-code', ${J(S.key || '')}); document.querySelector('#code-form').requestSubmit();
  await h.until(() => !document.querySelector('#workspace').hidden || document.querySelector('#mg-alert').textContent.trim(), 15000);
  if (document.querySelector('#workspace').hidden) return { opened: false, alert: h.text('#mg-alert') };
  await h.wait(1200);
`;
const openLink2 = (code) => `
  { if (document.querySelector('#detail').hidden || document.querySelector('#detail').dataset.code !== ${J(code)}) {
      const back = document.querySelector('#detail [data-back]'); if (back && !document.querySelector('#detail').hidden) { back.click(); await h.wait(300); }
      const row = document.querySelector('#links-list .link-row[data-code=${J(code)}]'); if (!row) return { opened: false, why: 'no row for ' + ${J(code)}, rows: h.visTexts('#links-list .link-row') };
      row.click(); }
    await h.until(() => document.querySelector('#detail .rows, #detail .alert'), 15000); await h.wait(500); }
`;
try {
  /* ───────── create: a first-time visitor, with all four add-ons ───────── */
  if (STAGE === 'create') {
    const t = await openTab(b.port, 'iphone'); await t.goto(BASE);
    await step(t, 'first screen', `return { title: document.title, h1: h.text('h1'), nav: h.visTexts('.top-nav a'), tabs: document.querySelectorAll('.seg-btn').length, invitationDoor: h.text('#to-invite'), button: h.text('#mk-submit'), ownerHidden: document.querySelector('#owner').hidden, sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`);
    const ns = hh(new Date(NOW.getTime() - 60 * 60000)), ne = hh(new Date(NOW.getTime() + 3 * 3600000));
    await step(t, 'a full address makes the QR on its own; the field and the four options stay', `
      h.set('#mk-url', 'exa'); await h.wait(1200); const early = document.querySelector('#result').classList.contains('show') || h.vis('#mk-opts');
      h.set('#mk-url', 'https://example.com/?kltest=a');
      await h.until(() => document.querySelector('#result').classList.contains('show') || document.querySelector('#mk-alert').textContent.trim(), 25000);
      if (!document.querySelector('#result').classList.contains('show')) return { created: false, alert: h.text('#mk-alert') };
      const first = lastResult.link.code, draft = live.draft;
      h.set('#mk-url', 'https://example.com/?kltest=b'); await h.until(() => /kltest=b/.test(h.text('#lv-sum')), 15000);
      return { created: true, nothingBeforeAFullAddress: !early, startsAsADraft: draft, fieldStillThere: h.vis('#mk-url'), options: h.visTexts('#mk-opts .chip-name'), qrAboveField: document.querySelector('#qr-frame').getBoundingClientRect().top < document.querySelector('#mk-url').getBoundingClientRect().top, sameLinkAfterEdit: lastResult.link.code === first, line: h.text('#lv-sum'), goesTo: lastResult.link.destinations.web || lastResult.link.destination };`);
    await step(t, 'an option opened only to look changes nothing', `
      const before = JSON.stringify(lastResult.link.ask || null);
      document.querySelector('#mk-opts .chip[data-opt="ask"]').click(); await h.wait(1800);
      const note = h.text('[data-opt-note="ask"]'), questionEmpty = document.querySelector('#mk-ask-q').value === '';
      document.querySelector('[data-opt-done="ask"]').click(); await h.wait(1500);
      return { note, questionEmpty, pillFilled: document.querySelector('#mk-opts .chip[data-opt="ask"]').classList.contains('is-on'), linkUnchanged: JSON.stringify(lastResult.link.ask || null) === before, noLongerADraft: live.draft === false };`);
    await step(t, 'all four options, each saved as it is filled', `
      const open = (k) => { const c = document.querySelector('#mk-opts .chip[data-opt="' + k + '"]'); if (!c.hidden) c.click(); }, done = (k) => document.querySelector('[data-opt-done="' + k + '"]').click();
      open('ask'); h.set('#mk-ask-q', 'Are you coming?'); h.set('#mk-ask-o1', 'Yes'); h.set('#mk-ask-o2', 'Maybe'); h.set('#mk-ask-o3', 'No'); h.check('#mk-ask-guests', true); document.querySelector('#mk-ask-guests').dispatchEvent(new Event('change', { bubbles: true })); done('ask');
      // a long address with no place to break: the card must wrap it, not grow wider than the phone
      open('night'); h.set('#mk-night-url', 'https://example.com/closed?kltest=night&utm_source=qr&utm_medium=window&utm_campaign=after_hours_front_door_poster'); h.set('#mk-night-start', ${J(ns)}); h.set('#mk-night-end', ${J(ne)}); done('night');
      open('limit'); h.set('#mk-max', '6'); h.set('#mk-fallback', 'https://example.com/?kltest=after-limit'); done('limit');
      open('phones'); h.set('#mk-ios', 'https://example.com/?kltest=iphone'); h.set('#mk-android', 'https://example.com/?kltest=android'); done('phones');
      await h.until(() => { const l = lastResult.link; return l.ask && l.schedule && l.limits && (l.destinations || {}).ios && !liveBusy; }, 25000); await h.wait(600);
      const key = (document.querySelector('#rs-code') || {}).textContent || '', l = lastResult.link;
      return { saved: !!(l.ask && l.schedule && l.limits && (l.destinations || {}).ios && (l.destinations || {}).android), alert: h.text('#mk-alert'), title: h.text('#rs-title'), address: h.text('#rs-url'), qr: await h.imgOk('#qr-frame img'), line: h.text('#lv-sum'), pills: [...document.querySelectorAll('#mk-opts .chip')].map(c => c.getAttribute('aria-label')), allFilled: document.querySelectorAll('#mk-opts .chip.is-on').length === 4, keyShown: /^KX-[0-9A-Z]{6}-[0-9A-Z-]{10,}$/.test(key.trim()), keyLabel: h.text('#rs-code-label'), steps: h.visTexts('#rs-steps li').length, liveUntil: h.text('#rs-expiry'), buttons: h.visTexts('#result button, #result a'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1,
        fitsThePhone: Math.round(Math.max(...[...document.querySelectorAll('#maker, #maker *')].filter(h.vis).map(e => e.getBoundingClientRect().right))) <= innerWidth,
        keyKeptYet: codeSaved, rememberedAsUnkept: (JSON.parse(sessionStorage.getItem('kortex_guest_code') || '{}')).saved === false, openItsPageIsQuiet: document.querySelector('#rs-open').classList.contains('second'),
        __secret: { key: key.trim(), codeA: lastResult.link.code, shortA: lastResult.link.shortUrl } };`, { shot: true });
    await step(t, 'try to leave before keeping the key', `h.click('#rs-open'); await h.wait(500); return { warned: h.vis('#rs-confirm'), warning: h.text('#rs-confirm p'), stillOnResult: document.querySelector('#result').classList.contains('show') && !document.querySelector('#visitor').hidden };`);
    await step(t, 'keep the key, download the QR', `h.click('#rs-copy-code'); await h.wait(700); if (!codeSaved) { h.click('#rs-open'); await h.wait(300); h.click('#rs-confirm-go'); await h.wait(200); } h.click('#rs-dl-png'); await h.wait(600); return { buttons: h.visTexts('#result button, #result a[href]'), warningGone: !h.vis('#rs-confirm'), keyKept: codeSaved, rememberedAsKept: (JSON.parse(sessionStorage.getItem('kortex_guest_code') || '{}')).saved === true, openItsPageIsMain: !document.querySelector('#rs-open').classList.contains('second') };`);
    await step(t, 'Open my link, then At night', `h.click('#rs-open'); await h.until(() => !document.querySelector('#detail').hidden && document.querySelector('#detail .rows'), 15000); await h.wait(900); await h.row('night');
      const open = document.querySelector('#detail .row:not(.flat)[data-open="true"]');
      return { place: location.hash, linkPageShown: !document.querySelector('#detail').hidden, rowOpened: open ? open.dataset.row : null, nightField: (document.querySelector('#dt-night-url') || {}).value, zoneField: (document.querySelector('#dt-tz') || {}).value, groups: h.visTexts('#detail .rows-name'), historyStep: !!(history.state && history.state.link), name: h.text('#detail .lp-name'), state: h.text('#detail .lp-state'), door: h.text('#detail .lp-doors'), rows: h.rows(), qr: await h.imgOk('#detail .lp-qr img'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true });
    await step(t, 'reload: a returning owner lands on My links', `location.href = ${J(BASE)}; return null;`);
    await sleep(5000);
    await step(t, 'after the reload', `return { hash: location.hash, ownerShown: !document.querySelector('#owner').hidden, visitorHidden: document.querySelector('#visitor').hidden, linkPageOpen: !document.querySelector('#detail').hidden, name: h.text('#detail .lp-name') };`);
    await step(t, 'the phone Back button: from the link to the list, not out of the site', `history.back(); await h.wait(1200); return { stillOnKaayLink: /#manage$/.test(location.href), listShown: h.vis('#ws-chrome'), linkPageHidden: document.querySelector('#detail').hidden, keyCard: h.vis('#ws-code-card'), keyNote: h.text('#ws-code-note') };`);
    t.close();
  }

  /* ───────── rows: every row of the link page, saved and read back ───────── */
  if (STAGE === 'rows') {
    const t = await openTab(b.port, 'desktop'); await t.goto(BASE);
    await step(t, 'My links: open with the key', openKey2() + `return { opened: true, linkPageOpenedDirectly: !document.querySelector('#detail').hidden, rows: h.rows() };`, { shot: true });
    await step(t, 'Goes to: change and save', openLink2(S.codeA) + `await h.row('goes'); h.set('#dt-url', 'https://example.com/?kltest=b2'); const said = await h.press('#detail [data-save="goes"]', 'dt-status-goes'); return { said, rowStillOpen: document.querySelector('#detail .row[data-row="goes"]').dataset.open, field: document.querySelector('#dt-url').value, kept: (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).destinations };`);
    await step(t, 'Its name', `await h.row('name'); h.set('#dt-title', 'kaay.link test B'); const said = await h.press('#detail [data-save="name"]', 'dt-status-name'); return { said, heading: h.text('#detail .lp-name'), focusBackOnTheRow: (document.activeElement || {}).className === 'row-head', saidAloud: h.text('#sr-say') };`);
    await step(t, 'the list behind the page says the same after a save', `document.querySelector('#detail [data-back]').click(); await h.wait(900); const row = document.querySelector('#links-list .link-row[data-code=${J(S.codeA)}]');
      const out = { listShown: h.vis('#ws-chrome'), row: row ? row.innerText.replace(/\\s+/g, ' ').trim() : null, hasNewName: !!row && /kaay\\.link test B/.test(row.innerText), hasNewAddress: !!row && /kltest=b2/.test(row.innerText) };
      row.click(); await h.until(() => !document.querySelector('#detail').hidden && document.querySelector('#detail .rows'), 15000); await h.wait(500); return out;`);
    await step(t, 'At night: off, then on again', `await h.row('night'); const before = document.querySelector('#dt-night-url').value; const off = await h.press('#detail [data-clear="night"]', 'dt-status-night'); const offVal = document.querySelector('#dt-night-url').value; const offKept = (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).schedule;
      await h.row('night'); h.set('#dt-night-url', 'https://example.com/?kltest=night2'); h.set('#dt-night-start', ${J(hh(new Date(NOW.getTime() - 60 * 60000)))}); h.set('#dt-night-end', ${J(hh(new Date(NOW.getTime() + 3 * 3600000)))});
      const zoneWas = document.querySelector('#dt-tz').value; h.set('#dt-tz', 'Mars/Phobos'); const badZone = await h.press('#detail [data-save="night"]', 'dt-status-night', 4000);
      h.set('#dt-tz', zoneWas); const on = await h.press('#detail [data-save="night"]', 'dt-status-night');
      return { before, off, offVal, offKept, zoneField: zoneWas, zonesOffered: (document.querySelectorAll('#tz-list option') || []).length, badZone, on, kept: (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).schedule };`);
    await step(t, 'Stops on its own: off, then a number and a day', `await h.row('limit'); const off = await h.press('#detail [data-clear="limit"]', 'dt-status-limit'); const offKept = { limits: (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).limits, expiresAt: (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).expiresAt };
      await h.row('limit'); h.set('#dt-max', '40'); h.set('#dt-expires', ${J(ymd(new Date(NOW.getTime() + 20 * 86400000)))}); h.set('#dt-fallback', 'https://example.com/?kltest=after-limit'); const on = await h.press('#detail [data-save="limit"]', 'dt-status-limit');
      const l = wsLinks.find(x => x.code === ${J(S.codeA)}) || {}; return { off, offKept, on, kept: { limits: l.limits, expiresAt: l.expiresAt }, dayField: document.querySelector('#dt-expires').value };`);
    // A link that has already ended (its day is set in the past straight through the API, which allows it): its owner
    // must be able to give it somewhere to send people without the stored day being refused as "already passed".
    await step(t, 'a link that has ended can still be given a fallback', `const s = guestSession(); const past = new Date(Date.now() - 2 * 86400000).toISOString();
      const set = await fetch(CONFIG.API_BASE + '/kortex/guest/links/' + ${J(S.codeA)}, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Kortex-Guest-Session': s.token }, body: JSON.stringify({ expiresAt: past }) });
      await openDetail(${J(S.codeA)}); await h.wait(400); await h.row('limit'); const dayShown = document.querySelector('#dt-expires').value;
      h.set('#dt-fallback', 'https://example.com/?kltest=ended'); const said = await h.press('#detail [data-save="limit"]', 'dt-status-limit'); const l = wsLinks.find(x => x.code === ${J(S.codeA)}) || {};
      const out = { setInThePast: set.status, dayShown, said, fallbackKept: l.limits && l.limits.fallbackUrl, dayStillPast: !!l.expiresAt && new Date(l.expiresAt) < new Date() };
      await h.row('limit'); h.set('#dt-expires', ${J(ymd(new Date(NOW.getTime() - 86400000)))}); out.aNewPastDayIsRefused = await h.press('#detail [data-save="limit"]', 'dt-status-limit', 4000);
      h.set('#dt-expires', ${J(ymd(new Date(NOW.getTime() + 20 * 86400000)))}); h.set('#dt-fallback', 'https://example.com/?kltest=after-limit'); out.restored = await h.press('#detail [data-save="limit"]', 'dt-status-limit'); return out;`);
    await step(t, 'A question first: stop, then start', `await h.row('ask'); const hadAnswersTable = !!document.querySelector('#dt-row-ask .ans'); const off = await h.press('#detail [data-clear="ask"]', 'dt-status-ask'); const offKept = (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).ask; const doorGone = !document.querySelector('#detail .lp-doors');
      await h.row('ask'); const startLabel = h.text('#detail [data-save="ask"]'); const blank = { q: document.querySelector('#dt-ask-q').value, guests: document.querySelector('#dt-ask-guests').checked };
      h.set('#dt-ask-q', 'Are you coming?'); h.set('#dt-ask-o1', 'Yes'); h.set('#dt-ask-o2', 'Maybe'); h.set('#dt-ask-o3', 'No'); h.check('#dt-ask-guests', true);
      const on = await h.press('#detail [data-save="ask"]', 'dt-status-ask'); const l = wsLinks.find(x => x.code === ${J(S.codeA)}) || {};
      return { hadAnswersTable, off, offKept, doorGone, startLabel, blank, on, kept: l.ask && { q: l.ask.question, options: l.ask.options.map(o => o.label), guests: l.ask.guests }, doorBack: h.text('#detail .lp-doors'), stopIsRed: document.querySelector('#detail [data-clear="ask"]').classList.contains('danger') };`);
    // What the answers page sets (who is let in, room for N) must survive a Save of the question's wording here.
    await step(t, 'A question first: saving the wording keeps what the answers page set', `const s = guestSession(); const cur = (wsLinks.find(x => x.code === ${J(S.codeA)}) || {}).ask;
      const set = await fetch(CONFIG.API_BASE + '/kortex/guest/links/' + ${J(S.codeA)}, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Kortex-Guest-Session': s.token }, body: JSON.stringify({ ask: { question: cur.question, options: cur.options.map(o => o.label), guests: cur.guests, access: 'approve', capacity: 7 } }) });
      await openDetail(${J(S.codeA)}); await h.wait(400); await h.row('ask'); h.set('#dt-ask-q', 'Are you coming along?'); const said = await h.press('#detail [data-save="ask"]', 'dt-status-ask'); const l = wsLinks.find(x => x.code === ${J(S.codeA)}) || {};
      const out = { setOnTheServer: set.status, said, question: l.ask.question, accessKept: l.ask.access, roomKept: l.ask.capacity };
      const back = await fetch(CONFIG.API_BASE + '/kortex/guest/links/' + ${J(S.codeA)}, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Kortex-Guest-Session': s.token }, body: JSON.stringify({ ask: { question: 'Are you coming?', options: ['Yes', 'Maybe', 'No'], guests: true } }) });
      await openDetail(${J(S.codeA)}); await h.wait(400); out.putBack = back.status; return out;`);
    await step(t, 'iPhone and Android: clear, then set', `await h.row('phones'); h.set('#dt-ios', ''); h.set('#dt-android', ''); const off = await h.press('#detail [data-save="phones"]', 'dt-status-phones'); const offKept = (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).destinations;
      await h.row('phones'); h.set('#dt-ios', 'https://example.com/?kltest=iphone'); h.set('#dt-android', 'https://example.com/?kltest=android'); const on = await h.press('#detail [data-save="phones"]', 'dt-status-phones');
      return { off, offKept, on, kept: (wsLinks.find(l => l.code === ${J(S.codeA)}) || {}).destinations };`);
    await step(t, 'For a campaign: place, tags, cost, dates', `await h.row('campaign'); h.set('#dt-placement', 'menu'); await h.wait(200); const labelShown = h.vis('#dt-placement-label'); h.set('#dt-placement-label', 'counter');
      h.set('#dt-utm-source', 'menu'); h.set('#dt-utm-medium', 'qr'); h.set('#dt-utm-campaign', 'kltest'); h.set('#dt-print-cost', '12'); h.set('#dt-value', '3'); h.set('#dt-currency', 'USD'); h.set('#dt-camp-start', ${J(ymd(NOW))}); h.set('#dt-camp-end', ${J(ymd(new Date(NOW.getTime() + 7 * 86400000)))});
      const said = await h.press('#detail [data-save="campaign"]', 'dt-status-campaign'); const l = wsLinks.find(x => x.code === ${J(S.codeA)}) || {};
      await h.row('campaign'); const again = await h.press('#detail [data-save="campaign"]', 'dt-status-campaign'); const l2 = wsLinks.find(x => x.code === ${J(S.codeA)}) || {};
      await h.row('campaign'); const endWas = document.querySelector('#dt-camp-end').value; h.set('#dt-camp-end', ${J(ymd(NOW))}); const oneDay = await h.press('#detail [data-save="campaign"]', 'dt-status-campaign', 4000); h.set('#dt-camp-end', endWas);
      return { labelShown, said, oneDayCampaign: oneDay, kept: { placement: l.placement, label: l.placementLabel, utm: l.utm, economics: l.economics, window: l.campaignWindow }, startFieldAfterSave: document.querySelector('#dt-camp-start').value, savedTwiceStartStill: l2.campaignWindow && l2.campaignWindow.startAt, typed: ${J(ymd(NOW))} };`);
    await step(t, 'QR code: colours, PNG and SVG', `await h.row('qr'); const plain = await h.imgOk('#dt-qr-img'); h.set('#dt-ink', '#1a2a6c'); h.set('#dt-paper', '#fff7e6'); await h.wait(900); const coloured = await h.imgOk('#dt-qr-img');
      h.set('#dt-ink', '#dddddd'); await h.wait(400); const warn = h.text('#dt-colour-note'); h.set('#dt-ink', '#000000'); h.set('#dt-paper', '#ffffff');
      return { plain, coloured, labels: h.visTexts('#dt-row-qr .field-label'), warningForPaleQr: warn, png: document.querySelector('#dt-png').getAttribute('href').replace(/^https:\\/\\/[^/]+/, ''), svg: document.querySelector('#dt-svg').getAttribute('href').replace(/^https:\\/\\/[^/]+/, ''), headerQr: await h.imgOk('#detail .lp-qr img') };`);
    await step(t, 'Test a scan: three devices', `await h.row('test'); const out = {}; for (const p of ['ios', 'android', 'web']) { h.set('#dt-sim-platform', p); h.click('#dt-sim-go'); await h.until(() => (h.text('#dt-sim-out') || '').length > 12 && !/Checking/.test(h.text('#dt-sim-out')), 9000); out[p] = h.text('#dt-sim-out'); await h.wait(300); } return out;`);
    await step(t, 'Show someone the numbers: make the address', `await h.row('share'); const said = await h.press('#dt-share', 'dt-status-share'); const url = h.text('#dt-row-share .share-box .short-url');
      return { said, shown: !!url, looksLike: url ? url.replace(/[A-Za-z0-9_-]{16,}/g, '…') : null, rowStillOpen: document.querySelector('#detail .row[data-row="share"]').dataset.open, value: h.rowVal('share'), buttons: h.visTexts('#dt-row-share button'), __secret: { shareUrl: url } };`);
    if (S.shareUrl) await visit(b.port, 'iphone', 'the public page of the numbers', /^https?:/.test(S.shareUrl) ? S.shareUrl : 'https://' + S.shareUrl, `await h.wait(2500); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 300), brokenImages: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src.slice(0, 80)) };`, { wait: 6000 });
    await step(t, 'stop sharing', `await h.row('share'); const said = await h.press('#dt-share', 'dt-status-share'); return { said, value: h.rowVal('share') };`);
    if (S.shareUrl) await visit(b.port, 'iphone', 'the public page after sharing stopped', /^https?:/.test(S.shareUrl) ? S.shareUrl : 'https://' + S.shareUrl, `await h.wait(2000); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200) };`, { wait: 5000 });
    await step(t, 'Scans row, before any scan', `await h.row('scans'); return { value: h.rowVal('scans'), body: h.text('#dt-row-scans').slice(0, 300) };`);
    await step(t, 'pause', `const said = await h.press('#dt-toggle', 'dt-status-end'); const row = document.querySelector('#links-list .link-row[data-code=${J(S.codeA)}]'); return { said, state: h.text('#detail .lp-state'), button: h.text('#dt-toggle'), theListBehindSaysPaused: !!row && /paused/i.test(row.textContent) };`);
    await visit(b.port, 'iphone', 'a scan while paused', S.shortA + '?s=qr', `return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 160) };`);
    await step(t, 'make it live again', `const said = await h.press('#dt-toggle', 'dt-status-end'); const row = document.querySelector('#links-list .link-row[data-code=${J(S.codeA)}]'); return { said, state: h.text('#detail .lp-state'), button: h.text('#dt-toggle'), theListBehindSaysLive: !!row && /live/i.test(row.textContent) && !/paused/i.test(row.textContent) };`);
    await visit(b.port, 'iphone', 'a scan the second it is live again', S.shortA + '?s=qr', `return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 160) };`);
    await step(t, 'every row, closed: what it says', `document.querySelectorAll('#detail .row[data-open="true"] .row-head').forEach(x => x.click()); await h.wait(300); return { rows: h.rows(), groups: h.visTexts('#detail .rows-name'), headerQr: h.visTexts('#detail .lp-qr-acts .link'), bottom: h.visTexts('#detail .lp-end button') };`, { shot: true });
    t.close();
  }

  /* ───────── scans: what a person who scans gets ───────── */
  if (STAGE === 'scans') {
    const Q = `const body = () => document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200);`;
    const land = async (view, name, url, js) => { const v = await visit(b.port, view, name, url, js, { wait: 4500, keep: true }); await sleep(5000); const where = await v.tab.evaluate('location.href').catch(() => null); console.log('      landed on: ' + String(where).slice(0, 120)); steps.push({ step: name + ' → landed', on: view, result: { landedOn: String(where).slice(0, 140) } }); v.tab.close(); };
    await visit(b.port, 'iphone', 'iPhone scan: the question', S.shortA + '?s=qr', `${Q} return { asks: body(), choices: h.visTexts('label, button, a') };`);
    await land('iphone', 'iPhone scan: skip the question', S.shortA + '?s=qr', `const skip = [...document.querySelectorAll('a, button')].find(e => /skip/i.test(e.textContent)); if (!skip) return { noSkip: true }; setTimeout(() => skip.click(), 50); return { clicked: 'skip' };`);
    await land('android', 'Android scan: answer Yes, 2 people', S.shortA + '?s=qr', `const yes = [...document.querySelectorAll('input[type=radio]')].find(e => /yes/i.test(e.value) || /yes/i.test((e.closest('label') || {}).textContent || '')) || [...document.querySelectorAll('label')].find(e => /^\\s*yes\\s*$/i.test(e.textContent)); if (!yes) return { noYes: true }; yes.click(); const n = document.querySelector('input[type=number], input[name=guests], select[name=guests]'); if (n) { n.value = '2'; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); } const send = [...document.querySelectorAll('button')].find(e => /send/i.test(e.textContent)); setTimeout(() => send && send.click(), 50); return { guestsField: !!n, clicked: 'send' };`);
    await land('desktop', 'computer scan: skip', S.shortA, `const skip = [...document.querySelectorAll('a, button')].find(e => /skip/i.test(e.textContent)); if (!skip) return { noSkip: true, text: document.body.innerText.slice(0, 100) }; setTimeout(() => skip.click(), 50); return { clicked: 'skip' };`);
  }

  /* ───────── after-scans: the owner, on a phone ───────── */
  if (STAGE === 'after-scans') {
    const t = await openTab(b.port, 'iphone'); await t.goto(BASE);
    await step(t, 'My links on a phone: open with the key', openKey2() + `return { opened: true, sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`);
    await step(t, 'the link after the scans', openLink2(S.codeA) + `return { name: h.text('#detail .lp-name'), state: h.text('#detail .lp-state'), door: h.text('#detail .lp-doors'), doorVisible: h.vis('#detail .lp-doors [data-host]'), rows: h.rows(), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true });
    await step(t, 'Scans row', `const r = await h.row('scans'); r.scrollIntoView(); await h.wait(900);
      const out = { numbers: h.visTexts('#dt-scans .ps-nums div'), trend: h.text('#dt-scans .ps-trend'), questions: h.visTexts('#dt-scans h4'), bars: document.querySelectorAll('#dt-scans .bars .bar').length, numbersOnBars: [...document.querySelectorAll('#dt-scans .bars .bar-n')].slice(0, 6).map(e => e.textContent), dayLabels: [...document.querySelectorAll('#dt-scans .ps-days .bar span')].map(e => e.textContent), answers: h.visTexts('#dt-scans .ps-ask li').slice(0, 30), through: h.text('#dt-scans .ps-ok'), codesLeft: /\\b(ios|android|delivered|qr \\(offline\\))\\b/.test(h.text('#dt-scans')), recent: h.visTexts('#dt-row-scans .mini-list li') };
      out.sideScroll = document.documentElement.scrollWidth > innerWidth + 1; return out;`, { shot: true });
    await step(t, 'A question first: the answers', `const r = await h.row('ask'); r.scrollIntoView(); await h.wait(400); return { value: null, table: h.text('#dt-row-ask .ans'), line: h.text('#dt-row-ask .answers .note'), buttons: h.visTexts('#dt-row-ask button') };`, { shot: true });
    await step(t, 'the door to the answers', `const s = guestSession(); const r = await fetch(CONFIG.API_BASE + '/kortex/guest/links/' + ${J(S.codeA)} + '/host-session', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Kortex-Guest-Session': s.token }, body: '{}' }); const d = await r.json().catch(() => ({})); return { status: r.status, gotHostUrl: !!d.hostUrl, __secret: { hostA: d.hostUrl || '' } };`);
    if (S.hostA) await visit(b.port, 'iphone', 'the answers page', S.hostA, `await h.wait(1500); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 260) };`, { wait: 6000 });
    t.close();
  }

  /* ───────── invite: an invitation, a guest, the host, and changing it ───────── */
  if (STAGE === 'invite') {
    const t = await openTab(b.port, 'desktop'); await t.goto(BASE);
    await step(t, 'My links: open with the key', openKey2() + `return { opened: true };`);
    await step(t, 'New link, from My links', `const back = document.querySelector('#detail [data-back]'); if (back && !document.querySelector('#detail').hidden) { back.click(); await h.wait(300); } h.click('#nav-new'); await h.wait(700);
      return { place: location.hash, makerShown: !document.querySelector('#visitor').hidden && h.vis('#mk-url'), navCurrent: h.visTexts('.top-nav a[aria-current]') };`);
    await step(t, 'make an invitation', `h.click('#to-invite'); await h.wait(300); const note = h.text('#mode-note'); const visibleFields = [...document.querySelectorAll('#invite-form input, #invite-form select')].filter(h.vis).map(e => e.id || e.name);
      h.set('#iv-title', 'kaay.link test party'); await h.wait(1500); document.querySelector('#iv-more').open = true; await h.wait(200); const suggested = document.querySelector('#iv-name').value; const nameSays = h.text('#iv-name-status');
      h.set('#iv-name', ''); await h.wait(500); h.set('#iv-area', 'Test City'); h.set('#iv-reveal', '12 Test Street, Test City 75000'); const paper = document.querySelector('input[name=iv-theme][value=paper]'); if (paper) paper.click(); h.set('#iv-capacity', '5'); h.check('#iv-plus', true);
      document.querySelector('#invite-form').requestSubmit();
      await h.until(() => document.querySelector('#result').classList.contains('show') || document.querySelector('#iv-alert').textContent.trim(), 25000); await h.wait(600);
      if (!document.querySelector('#result').classList.contains('show')) return { created: false, alert: h.text('#iv-alert'), note, visibleFields };
      const hostUrl = (document.querySelector('#rs-host-open') || {}).href || '';
      return { created: true, note, visibleFields, suggested, nameSays, title: h.text('#rs-title'), address: h.text('#rs-url'), qr: await h.imgOk('#qr-frame img'), hostCardShown: h.vis('#rs-host'), hostLooksLike: h.text('#rs-host-url'), keyCardShown: h.vis('#rs-code-card'), keyLabel: h.text('#rs-code-label'), housekeeping: h.text('#rs-expiry'), copyButton: h.text('#rs-copy-url'), filledButtons: [...document.querySelectorAll('#result .btn')].filter(h.vis).filter(x => !x.classList.contains('second') && !x.classList.contains('danger')).map(x => x.textContent.trim()), nextDoorsHidden: !h.vis('#rs-next'), buttons: h.visTexts('#result button, #result a'),
        __secret: { hostUrl, codeI: lastResult.link.code, shortI: lastResult.link.shortUrl } };`, { shot: true });
    const guest = await visit(b.port, 'iphone', 'a guest opens the invitation', S.shortI, `await h.wait(1200); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 260) };`, { wait: 6000, keep: true });
    await step(guest.tab, 'the guest says In, as two people', `const name = document.querySelector('input[name=name], #rsvp-name'); if (name) { name.value = 'Test Guest'; name.dispatchEvent(new Event('input', { bubbles: true })); }
      const plus = document.querySelector('select[name=guests], input[name=guests], input[type=number]'); if (plus) { plus.value = '2'; plus.dispatchEvent(new Event('change', { bubbles: true })); plus.dispatchEvent(new Event('input', { bubbles: true })); }
      const yes = [...document.querySelectorAll('button')].find(e => /i.?m in/i.test(e.textContent)); if (!yes) return { noYes: true }; yes.click(); await h.wait(4500);
      return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 300) };`);
    guest.tab.close();
    await step(t, 'Open its page, from the result', `h.click('#rs-open'); await h.until(() => !document.querySelector('#detail').hidden && document.querySelector('#detail .rows'), 15000); await h.wait(800);
      return { place: location.hash, name: h.text('#detail .lp-name'), state: h.text('#detail .lp-state'), door: h.text('#detail .lp-doors'), doorVisibleWithoutOpeningARow: h.vis('#detail .lp-doors [data-host]'), rows: h.rows(), noLinkOnlyRows: !document.querySelector('#detail .row[data-row="goes"]') };`, { shot: true });
    await step(t, 'Guests row', `await h.row('guests'); return { table: h.text('#dt-row-guests .ans'), line: h.text('#dt-row-guests .answers .note'), buttons: h.visTexts('#dt-row-guests button') };`);
    await step(t, 'The invitation: change its title and place', `await h.row('invite'); const fields = [...document.querySelectorAll('#dt-row-invite input, #dt-row-invite select')].filter(h.vis).map(e => e.id || e.name); const was = { title: document.querySelector('#ie-title').value, area: document.querySelector('#ie-area').value, reveal: document.querySelector('#ie-reveal').value, theme: (document.querySelector('input[name=ie-theme]:checked') || {}).value, capacity: document.querySelector('#ie-capacity').value, plus: document.querySelector('#ie-plus').checked, start: document.querySelector('#ie-start').value };
      h.set('#ie-title', 'kaay.link test party (moved)'); h.set('#ie-area', 'Other City');
      const said = await h.press('#detail [data-save="invite"]', 'dt-status-invite'); const l = wsLinks.find(x => x.code === ${J(S.codeI || '')}) || {};
      return { fields, was, said, kept: l.invite && { title: l.invite.title, area: l.invite.area, theme: l.invite.theme, startsAt: l.invite.startsAt }, revealKept: l.ask && l.ask.reveal, capacityKept: l.ask && l.ask.capacity, heading: h.text('#detail .lp-name'), value: h.rowVal('invite') };`);
    await step(t, 'The invitation: the place and the room can be taken away', `await h.row('invite'); h.set('#ie-area', ''); h.set('#ie-capacity', ''); const said = await h.press('#detail [data-save="invite"]', 'dt-status-invite'); const l = wsLinks.find(x => x.code === ${J(S.codeI || '')}) || {};
      await h.row('invite'); return { said, placeNow: l.invite && l.invite.area, roomNow: l.ask && l.ask.capacity, fieldsAfter: { area: document.querySelector('#ie-area').value, capacity: document.querySelector('#ie-capacity').value }, zoneKept: l.invite && l.invite.tz, linkTitleFollows: l.title };`);
    await visit(b.port, 'iphone', 'the guest page after the change', S.shortI, `await h.wait(1200); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200) };`, { wait: 6000 });
    if (S.hostUrl) await visit(b.port, 'desktop', 'the host opens the guest list', S.hostUrl, `await h.wait(1500); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 320) };`, { wait: 6000 });
    await step(t, 'back to all my links', `document.querySelector('#detail [data-back]').click(); await h.wait(2500); const f = document.querySelector('#ws-overview'); return { listShown: h.vis('#ws-chrome'), links: h.visTexts('#links-list .link-row'), newTitleInTheList: /\\(moved\\)/.test(document.querySelector('#links-list').innerText), allTogetherOffered: f && !f.hidden, line: h.text('#ws-meta') };`, { shot: true });
    await step(t, 'All my links together', `const f = document.querySelector('#ws-overview'); if (!f || f.hidden) return { shown: false }; f.open = true; await h.until(() => document.querySelector('#ov-views-host .ps'), 20000); await h.wait(500); return { numbers: h.visTexts('#ov-views-host .ps-nums div'), links: h.visTexts('#ov-views-host .ps-open'), questions: h.visTexts('#ov-views-host h4'), oldSwitch: h.visTexts('#ws-overview .views-nav button') };`);
    t.close();
  }

  /* ───────── invite-hard: everything a guest and a host can do to one invitation, the awkward ways ─────────
     Run after `create` and `invite`. Uses about eight answers from this network. Each "new guest" is the same
     Chrome with the phone's token and remembered name cleared, which is what a second phone is to the link. */
  if (STAGE === 'invite-hard') {
    const code = S.codeI, url = S.shortI;
    const say = `const say = () => { const m = document.querySelector('#rsvp-msg'); return m && !m.hidden ? m.innerText.trim().replace(/\\s+/g, ' ') : null; };`;
    const fill = (name, guests, pass) => `{ const n = document.querySelector('#rsvp-name'); n.value = ${J(name)}; n.dispatchEvent(new Event('input', { bubbles: true })); const g = document.querySelector('#rsvp-guests'); if (g && ${J(guests)} != null) { g.value = ${J(guests)}; g.dispatchEvent(new Event('input', { bubbles: true })); } const pc = document.querySelector('#rsvp-pass'); if (pc && ${J(pass)} != null) { pc.value = ${J(pass)}; pc.dispatchEvent(new Event('input', { bubbles: true })); } }`;
    const state = `const st = await (await fetch('/${code}/rsvp?visitor=' + encodeURIComponent(localStorage.getItem('kaaylink_visitor') || ''))).json();`;
    const facts = `{ says: say(), mine: st.mine || null, counts: st.counts || null, full: st.full, closed: st.closed, revealShown: !!document.querySelector('#rsvp-msg .rsvp__addr'), reveal: st.reveal ? (st.reveal.text || st.reveal.title || '').slice(0, 40) : null }`;
    const newGuest = async (t) => { await t.evaluate(`(() => { localStorage.removeItem('kaaylink_visitor'); localStorage.removeItem('kaaylink_rsvp_${code}'); })()`); await t.goto(url, 5000); };
    const hostDo = async (t, name, js) => { await step(t, name + ' (press)', js + ' return null;'); await sleep(5000); return step(t, name, `return { note: h.text('.note'), stats: [...document.querySelectorAll('.stats > div')].map(d => d.innerText.trim().replace(/\\s+/g, ' ')), everyone: [...document.querySelectorAll('.rows .row .who')].map(r => r.innerText.trim().replace(/\\s+/g, ' ')), taking: h.text('.sec:last-of-type p'), mode: (document.querySelector('input[name=mode]:checked') || {}).value, markupInNames: !!document.querySelector('.rows img, .rows script'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`); };

    // The owner gives it room for four people. One guest (two people) is already in from `invite`.
    const o = await openTab(b.port, 'desktop'); await o.goto(BASE);
    await step(o, 'the owner sets room for four', openKey2() + openLink2(code) + `await h.row('invite'); h.set('#ie-capacity', '4'); const said = await h.press('#detail [data-save="invite"]', 'dt-status-invite'); const l = wsLinks.find(x => x.code === ${J(code)}) || {}; return { said, room: l.ask && l.ask.capacity, plusOnes: l.ask && l.ask.guests, access: l.ask && l.ask.access };`);

    const g = await openTab(b.port, 'iphone'); await g.goto(url, 5000); await newGuest(g);
    await step(g, 'guest 1: the page, and In with no name', `${say} const fields = [...document.querySelectorAll('#rsvp input')].filter(h.vis).map(e => e.id); document.querySelector('#rsvp-in').click(); await h.wait(1500); ${state}
      return { fields, buttons: h.visTexts('#rsvp button'), nothingSent: !st.mine, askedFor: document.querySelector('#rsvp-name').placeholder, says: say(), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`);
    await step(g, 'guest 1: In as two, with markup and an emoji in the name', `${say} ${fill('<img src=x onerror=alert(1)> Zoë 🎉', '2', null)} document.querySelector('#rsvp-in').click(); await h.wait(4500); ${state} return ${facts};`, { shot: true, expect: (r) => r.mine && r.mine.guests === 2 && r.revealShown && /Change my answer/.test(r.says) && /<img/.test(r.says) ? '' : 'not shown as in for two, with the name as text' });
    await g.goto(url, 5000);
    await step(g, 'guest 1 comes back: the answer and the address are still there', `${say} await h.wait(1500); ${state} return { ...${facts}, nameField: document.querySelector('#rsvp-name').value, partyField: (document.querySelector('#rsvp-guests') || {}).value };`, { expect: (r) => r.mine && r.revealShown && /^You're in/.test(r.says) ? '' : 'the answer was not there on return' });
    await step(g, 'guest 1 asks for three when only two fit', `${say} ${fill('<img src=x onerror=alert(1)> Zoë 🎉', '3', null)} document.querySelector('#rsvp-in').click(); await h.wait(4500); ${state} return ${facts};`, { allow: /http 409 .*\/rsvp|status of 409/, expect: (r) => /^It's full\. Your answer has not changed\./.test(r.says) && r.mine && r.mine.guests === 2 && r.revealShown ? '' : 'a refused change lost or changed the standing answer' });

    await newGuest(g);
    await step(g, 'guest 2: it is full', `${say} await h.wait(1200); const before = document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 220); ${fill('Second Guest', '1', null)} document.querySelector('#rsvp-in').click(); await h.wait(4500); ${state} return { pageSaidFullBeforeTrying: /full/i.test(before), ...${facts} };`, { shot: true, allow: /http 409 .*\/rsvp|status of 409/, expect: (r) => r.pageSaidFullBeforeTrying && r.mine === null && /full/i.test(r.says) ? '' : 'a full invitation took an answer, or did not say it was full' });
    await step(g, 'guest 2: says Out instead', `${say} document.querySelector('#rsvp-out').click(); await h.wait(4500); ${state} return ${facts};`, { expect: (r) => r.mine && r.mine.choice === 'out' ? '' : 'Out was not taken while full' });
    await step(g, 'guest 2: presses In five times at once while full, then removes the answer', `${say} for (let i = 0; i < 5; i++) document.querySelector('#rsvp-in').click(); await h.wait(5000); ${state} const after = ${facts}; const rm = [...document.querySelectorAll('#rsvp-msg button')].find(x => /remove/i.test(x.textContent)); if (rm) { rm.click(); await h.wait(4000); } const st2 = await (await fetch('/${code}/rsvp?visitor=' + encodeURIComponent(localStorage.getItem('kaaylink_visitor') || ''))).json(); return { after, removeOffered: !!rm, saysAfterRemove: say(), mineAfterRemove: st2.mine || null };`, { allow: /http 409 .*\/rsvp|status of 409/, expect: (r) => r.after.mine && r.after.mine.choice === 'out' && r.mineAfterRemove === null ? '' : 'five presses changed the answer, or Remove did not remove' });

    await newGuest(g);
    await step(g, 'guest 3: Out with no name at all', `${say} document.querySelector('#rsvp-out').click(); await h.wait(4500); ${state} return ${facts};`, { expect: (r) => r.mine && r.mine.choice === 'out' && r.mine.name === null ? '' : 'Out without a name was not taken' });

    // The host's page.
    const hst = await openTab(b.port, 'desktop'); await hst.goto(S.hostUrl, 6000);
    await step(hst, 'the host page', `return { addressBarHasNoKey: !/[?#]/.test(location.href.replace(/#$/, '')), title: h.text('h1'), stats: [...document.querySelectorAll('.stats > div')].map(d => d.innerText.trim().replace(/\\s+/g, ' ')), everyone: [...document.querySelectorAll('.rows .row .who')].map(r => r.innerText.trim().replace(/\\s+/g, ' ')), markupInNames: !!document.querySelector('.rows img, .rows script'), controls: h.visTexts('main button, main a.btn'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true });
    await step(hst, 'the list as a file', `const r = await fetch('/${code}/host/guests.csv'); const text = await r.text(); return { status: r.status, type: r.headers.get('content-type'), lines: text.trim().split('\\n').length, head: text.split('\\n')[0].slice(0, 160), aCellStartsWithFormula: text.split('\\n').slice(1).some(l => /(^|,)"?[=+@-]/.test(l)) };`);
    await hostDo(hst, 'the host removes guest 3', `const row = [...document.querySelectorAll('.rows .row')].find(r => /No name given/.test(r.innerText)); if (!row) return { noRow: true }; row.querySelector('form[action$="/host/remove"] button').click();`);
    await hostDo(hst, 'the host lets each one in from now on', `document.querySelector('input[name=mode][value=approve]').click(); document.querySelector('form.mode button[type=submit]').click();`);

    await newGuest(g);
    await step(g, 'guest 4: In while the host lets each one in (room first: guest 1 leaves)', `${say} await h.wait(500); ${fill('Fourth Guest', '1', null)} document.querySelector('#rsvp-in').click(); await h.wait(4500); ${state} return ${facts};`, { allow: /http 409 .*\/rsvp|status of 409/, expect: (r) => r.mine === null ? '' : 'got in while it was full' });
    await hostDo(hst, 'the host removes guest 1 (the markup name)', `const row = [...document.querySelectorAll('.rows .row')].find(r => /Zo/.test(r.innerText)); if (!row) return { noRow: true }; row.querySelector('form[action$="/host/remove"] button').click();`);
    await step(g, 'guest 4: In again, now there is room', `${say} document.querySelector('#rsvp-in').click(); await h.wait(4500); ${state} return ${facts};`, { shot: true, expect: (r) => r.mine && r.mine.pending === true && !r.revealShown ? '' : 'a guest waiting for the host was shown as in, or saw the address' });
    await hst.goto(`https://${new URL(url).host}/${code}/host`, 5000);
    await hostDo(hst, 'the host lets guest 4 in', `const f = document.querySelector('form[action$="/host/approve"] button'); if (!f) return { nobodyWaiting: true }; f.click();`);
    await g.goto(url, 5000);
    await step(g, 'guest 4 comes back after being let in', `${say} await h.wait(1500); ${state} return ${facts};`, { expect: (r) => r.mine && !r.mine.pending && r.revealShown ? '' : 'let in by the host, but the page does not show it' });

    await hostDo(hst, 'the host sets a passcode', `document.querySelector('input[name=mode][value=code]').click(); document.querySelector('#passcode').value = 'zebra-2026'; document.querySelector('form.mode button[type=submit]').click();`);
    await newGuest(g);
    await step(g, 'guest 5: no passcode, then a wrong one, then the right one', `${say} const field = h.vis('#rsvp-pass'); ${fill('Fifth Guest', '1', '')} document.querySelector('#rsvp-in').click(); await h.wait(4000); const none = say();
      ${fill('Fifth Guest', '1', 'wrong-one')} document.querySelector('#rsvp-in').click(); await h.wait(4000); const wrong = say();
      ${fill('Fifth Guest', '1', 'zebra-2026')} document.querySelector('#rsvp-in').click(); await h.wait(4500); ${state} return { passcodeFieldShown: field, withNone: none, withWrong: wrong, ...${facts} };`, { allow: /http 403 .*\/rsvp|status of 403/, expect: (r) => r.passcodeFieldShown && /not right/.test(r.withNone) && /not right/.test(r.withWrong) && r.mine && r.mine.choice === 'in' ? '' : 'the passcode did not gate the answer as it should' });

    await hostDo(hst, 'the host closes it', `document.querySelector('form[action$="/host/close"] button').click();`);
    await step(g, 'guest 5, page still open, changes to Out after it closed', `${say} document.querySelector('#rsvp-out').click(); await h.wait(4500); ${state} return ${facts};`, { allow: /http 410 .*\/rsvp|status of 410/, expect: (r) => r.mine && r.mine.choice === 'in' && /over/i.test(r.says) ? '' : 'an answer changed after the host closed it' });
    await g.goto(url, 5000);
    await step(g, 'the guest page while closed', `return { status: ${'0'}, text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 220), formShown: !!document.querySelector('#rsvp'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true, expect: (r) => !r.formShown && /over/i.test(r.text) ? '' : 'a closed invitation still shows its form' });
    await hostDo(hst, 'the host opens it again', `document.querySelector('form[action$="/host/reopen"] button').click();`);
    await hostDo(hst, 'the host signs out', `[...document.querySelectorAll('form[action$="/host/signout"] button')].pop().click();`);
    await hst.goto(`https://${new URL(url).host}/${code}/host`, 5000);
    await step(hst, 'the host page without the host link', `return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200), listShown: !!document.querySelector('.rows, .stats') };`, { expect: (r) => !r.listShown ? '' : 'the list showed after signing out' });
    await visit(b.port, 'desktop', 'a made-up host key', `https://${new URL(url).host}/${code}/host/${"A".repeat(43)}`, `return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 160), listShown: !!document.querySelector('.rows, .stats') };`, { shot: false });
    g.close(); hst.close(); o.close();
  }

  /* ───────── workspace: the owner's own controls, on a phone ───────── */
  if (STAGE === 'workspace') {
    const t = await openTab(b.port, 'iphone'); await t.goto(BASE);
    await step(t, 'My links: open with the key', openKey2() + `return { opened: true, links: h.visTexts('#links-list .link-row'), everyday: h.visTexts('.ws-tools button, #ws-key-block button'), aNewKey: h.visTexts('#ws-newkey button'), danger: h.visTexts('#ws-danger button'), lifetime: h.text('#ws-lifetime'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true });
    await step(t, 'download all links', `const s = guestSession(); const r = await fetch(CONFIG.API_BASE + '/kortex/guest/workspace/export.csv', { headers: { 'X-Kortex-Guest-Session': s.token } }); const text = await r.text(); h.click('#ws-export'); await h.wait(1200); return { status: r.status, lines: text.trim().split('\\n').length, buttonSays: h.text('#ws-export') };`);
    // With a link's page open (the list hidden behind it), look at an example, press a second example before the
    // first has opened, then come back: My links must not be blank, #detail must still exist, and nobody is signed out.
    await step(t, 'open an example while a link is open, press twice, then come back', openLink2(S.codeA) + `
      location.hash = '#examples'; await h.wait(500);
      document.querySelector('[data-example="KX-DEMO-SHELF"]').click(); document.querySelector('[data-example="KX-DEMO-LAKE"]').click();
      await h.until(() => document.querySelector('#example-slot #detail .rows') && document.querySelector('#example-slot .example-bar'), 25000); await h.wait(800);
      const example = h.text('#detail .lp-name'), detailAlive = !!document.getElementById('detail'), stillSignedIn = !!guestSession(), changers = [...document.querySelectorAll('#detail [data-save], #dt-toggle, #dt-delete')], switchedOff = changers.length > 5 && changers.every(x => x.disabled), barInView = h.vis('.example-bar'), looking = !document.querySelector('#dt-sim-go').disabled;
      location.hash = '#manage'; await h.until(() => !document.querySelector('#workspace').hidden && (h.vis('#ws-chrome') || h.vis('#detail .rows')), 15000); await h.wait(1200);
      return { example, secondPressWon: /McDonald/.test(example || ''), detailAlive, stillSignedIn, switchedOff, lookingStillWorks: looking, barInView, backOnMyLinks: !document.querySelector('#owner').hidden, somethingToSee: h.vis('#ws-chrome') || h.vis('#detail .rows'), myOwnLinkIsBack: document.querySelector('#detail').dataset.code === ${J(S.codeA)} && h.vis('#detail .rows'), exampleClosed: document.querySelector('#example-slot').innerHTML === '' };`);
    await step(t, 'sign out', `const back = document.querySelector('#detail [data-back]'); if (back && !document.querySelector('#detail').hidden) { back.click(); await h.wait(600); } const label = h.text('#ws-forget'); setTimeout(() => { h.click('#ws-forget'); setTimeout(() => { if (h.vis('#ws-out-confirm')) h.click('#ws-out-go'); }, 400); }, 60); return { label, noPopUp: true };`);
    await sleep(5000);
    await step(t, 'after signing out: nothing of the visit is left in the tab', `return { keyFieldBack: h.vis('#mg-code'), keyAnywhereInThePage: document.documentElement.innerHTML.includes(${J(S.key || 'no-key')}), listEmpty: document.querySelector('#links-list').children.length === 0, detailEmpty: document.querySelector('#detail').innerHTML === '', storedSession: localStorage.getItem('kortex_guest_session'), storedKey: sessionStorage.getItem('kortex_guest_code'), text: h.text('#manage-enter').slice(0, 200) };`, { shot: true });
    await step(t, 'a wrong key', `h.set('#mg-code', 'KX-AAAAAA-AAAA-AAAA-AAAA-AAAA'); document.querySelector('#code-form').requestSubmit(); await h.until(() => document.querySelector('#mg-alert').textContent.trim(), 12000); return { says: h.text('#mg-alert') };`);
    await step(t, 'open again, then get a new key', openKey2() + `
      h.click('#ws-rotate'); await h.wait(300); h.click('.ask-here .ask-yes'); await h.until(() => h.vis('#ws-code-card') && /new/i.test(h.text('#ws-code-label') || ''), 15000); await h.wait(500);
      const key = (document.querySelector('#ws-code') || {}).textContent || '';
      return { newKeyShown: /^KX-/.test(key.trim()), label: h.text('#ws-code-label'), note: h.text('#ws-code-note'), guarded: codeSaved === false, __secret: { oldKey: ${J(S.key || '')}, key: key.trim() } };`);
    // The new key has not been kept: a reload must neither lose the card nor stop the tab asking before it closes.
    await step(t, 'reload with the new key not yet kept', `setTimeout(() => location.reload(), 60); return null;`);
    await sleep(6000);
    await step(t, 'after that reload', `const out = { keyCardInView: h.vis('#ws-code-card'), note: h.text('#ws-code-note'), stillGuarded: codeSaved === false, listShown: h.vis('#ws-chrome') }; h.click('#ws-keycard'); await h.wait(1500); out.keptAfterSavingThePicture = codeSaved === true; return out;`);
    await step(t, 'the old key no longer opens it', `const s = await fetch(CONFIG.API_BASE + '/kortex/guest/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode: ${J(S.oldKey || 'x')} }) }); return { status: s.status };`);
    t.close();
  }

  /* ───────── numbers: enough scans to pass the cap, then the three places the numbers are read ─────────
     Run after `create` and `invite` (two links, so "All my links together" is offered). The test link stops after
     six scans and sends the rest to its backup address, so these scans also fill "Did everyone get through?". */
  if (STAGE === 'numbers') {
    const skipJs = `const skip = [...document.querySelectorAll('a, button')].find(e => /skip/i.test(e.textContent)); if (!skip) return { noSkip: true }; setTimeout(() => skip.click(), 50); return { clicked: 'skip' };`;
    for (let i = 0; i < (process.env.KL_NO_SCANS ? 0 : 14); i++) {
      const v = await visit(b.port, i % 3 ? 'iphone' : 'android', `scan ${i + 1}`, S.shortA + (i % 5 === 4 ? '' : '?s=qr'), skipJs, { wait: 3000, shot: false, keep: true });
      await sleep(2500); v.tab.close();
    }
    await sleep(4000);
    for (const view of ['iphone', 'desktop']) {
      const t = await openTab(b.port, view); await t.goto(BASE);
      await step(t, 'My links: open with the key', openKey2() + `return { opened: true, links: h.visTexts('#links-list .link-row') };`);
      await step(t, 'one link: Scans', openLink2(S.codeA) + `const r = await h.row('scans'); await h.wait(900); r.scrollIntoView();
        return { value: h.rowVal('scans'), numbers: h.visTexts('#dt-scans .ps-nums div'), questions: h.visTexts('#dt-scans h4'), answers: h.visTexts('#dt-scans .ps-ask li'), look: h.text('#dt-scans .ps-look'), through: h.text('#dt-scans .ps-ok'), recent: h.visTexts('#dt-row-scans .mini-list li'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true });
      await step(t, 'one link: Scans, further down', `const g = document.querySelector('#dt-scans .ps-grid'); if (g) g.scrollIntoView(); await h.wait(300); return null;`, { shot: true });
      if (view === 'iphone') {
        await step(t, 'Show someone the numbers: make the address', `await h.row('share'); const said = await h.press('#dt-share', 'dt-status-share'); const url = h.text('#dt-row-share .share-box .short-url'); return { said, shown: !!url, __secret: { shareUrl: url } };`);
        const shareUrl = S.shareUrl ? (/^https?:/.test(S.shareUrl) ? S.shareUrl : 'https://' + S.shareUrl) : null;
        const readPage = `await h.wait(2500); const out = { heading: h.text('h1'), numbers: h.visTexts('#r-body .ps-nums div'), questions: h.visTexts('#r-body h4'), answers: h.visTexts('#r-body .ps-ask li'), quiet: h.text('#r-body .quiet'), notes: h.visTexts('.foot-notes p'), brokenImages: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src.slice(0, 80)), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 }; return out;`;
        if (shareUrl) { await visit(b.port, 'iphone', 'the public page of the numbers', shareUrl, readPage, { wait: 6000 }); await visit(b.port, 'desktop', 'the public page of the numbers, wide', shareUrl, readPage, { wait: 6000 }); }
        await step(t, 'stop sharing', `await h.row('share'); const said = await h.press('#dt-share', 'dt-status-share'); return { said, value: h.rowVal('share') };`);
        if (shareUrl) await visit(b.port, 'iphone', 'the public page after sharing stopped', shareUrl, `await h.wait(2000); return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200) };`, { wait: 5000 });
      }
      await step(t, 'All my links together', `document.querySelector('#detail [data-back]').click(); await h.wait(2000); const f = document.querySelector('#ws-overview'); if (!f || f.hidden) return { shown: false }; f.open = true; await h.until(() => document.querySelector('#ov-views-host .ps'), 25000); await h.wait(600); f.scrollIntoView();
        return { numbers: h.visTexts('#ov-views-host .ps-nums div'), trend: h.text('#ov-views-host .ps-trend'), look: h.text('#ov-views-host .ps-look'), links: h.visTexts('#ov-views-host .ps-open'), questions: h.visTexts('#ov-views-host h4'), answers: h.visTexts('#ov-views-host .ps-grid .ps-ask li'), sideScroll: document.documentElement.scrollWidth > innerWidth + 1 };`, { shot: true });
      await step(t, 'All my links together: press a link', `const b0 = document.querySelector('#ov-views-host .ps-open'); const code = b0.dataset.code; b0.click(); await h.until(() => document.querySelector('#detail .rows'), 15000); await h.wait(400); return { pressed: code === ${J(S.codeA)} ? 'the test link' : 'the invitation', opened: document.querySelector('#detail').dataset.code === code, heading: h.text('#detail .lp-name') };`);
      t.close();
    }
  }

  /* ───────── cleanup: delete the test link, the invitation and the key ───────── */
  if (STAGE === 'cleanup') {
    const t = await openTab(b.port, 'desktop'); await t.goto(BASE);
    await step(t, 'My links: open with the key', openKey2() + `return { opened: true, links: h.visTexts('#links-list .link-row') };`);
    t.dialog.promptText = S.key || '';
    await step(t, 'delete everything (asked on the page, DELETE typed)', `const back = document.querySelector('#detail [data-back]'); if (back && !document.querySelector('#detail').hidden) { back.click(); await h.wait(600); } const label = h.text('#ws-delete'); h.click('#ws-delete'); await h.wait(400); const asked = h.vis('#ws-del-confirm'), lockedUntilTyped = document.querySelector('#ws-del-go').disabled; if (h.vis('#ws-del-key')) h.set('#ws-del-key', ${J(S.key || '')}); h.set('#ws-del-word', 'delete'); await h.wait(200); const ready = !document.querySelector('#ws-del-go').disabled; setTimeout(() => document.querySelector('#ws-del-confirm').requestSubmit(), 60); return { label, asked, lockedUntilTyped, ready };`, { expect: (r) => r.asked && r.lockedUntilTyped && r.ready ? '' : 'the on-page delete confirmation did not behave' });
    await sleep(12000);
    await step(t, 'after deleting: a fresh page', `return { keyFieldBack: h.vis('#mg-code'), workspaceHidden: document.querySelector('#workspace').hidden, storedSession: localStorage.getItem('kortex_guest_session'), storedKey: sessionStorage.getItem('kortex_guest_code') };`);
    await step(t, 'the key after deletion', `const s = await fetch(CONFIG.API_BASE + '/kortex/guest/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode: ${J(S.key || 'x')} }) }); return { status: s.status };`, { allow: /http 401 .*\/kortex\/guest\/session|status of 401/, expect: (r) => r.status === 401 ? '' : 'a deleted key still opens something' });
    if (S.shortA) await visit(b.port, 'iphone', 'the deleted link, scanned', S.shortA + '?s=qr', `return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 160) };`);
    if (S.shortI) await visit(b.port, 'iphone', 'the deleted invitation, opened', S.shortI, `return { text: document.body.innerText.trim().replace(/\\s+/g, ' ').slice(0, 160) };`);
    t.close();
  }
} finally { await b.close(); }

const dl = readdirSync(join(OUT, 'downloads')).map(f => `${f} (${statSync(join(OUT, 'downloads', f)).size} bytes)`);
writeFileSync(join(OUT, `${STAGE}.json`), JSON.stringify({ stage: STAGE, base: BASE, steps, downloads: dl }, null, 2));
console.log('downloads:', dl.join(', ') || 'none');
console.log('wrote', join(OUT, `${STAGE}.json`));
console.log(failures ? `\n${failures} step(s) FAILED in ${STAGE}` : `\nall steps passed in ${STAGE}`);
process.exitCode = failures ? 1 : 0;
