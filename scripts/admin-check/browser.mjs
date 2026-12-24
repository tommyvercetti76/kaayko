/** Chrome over its own debugging port: no dependencies. One `page` per tab. */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const PHONE = { name: 'phone', width: 390, height: 844, mobile: true };
export const DESKTOP = { name: 'desktop', width: 1440, height: 900, mobile: false };

export async function chrome() {
  const out = join(tmpdir(), 'kaayko-admin-check', new Date().toISOString().replace(/[:.]/g, '-')); mkdirSync(out, { recursive: true });
  const port = 9400 + Math.floor(Math.random() * 400); const profile = join(out, 'profile');
  const proc = spawn(process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { await sleep(200); try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch (_) { /* starting */ } }
  return { out, port, close: async () => { proc.kill('SIGTERM'); await sleep(600); rmSync(profile, { recursive: true, force: true }); } };
}

export async function page(b, view, before = '') {
  const tab = await (await fetch(`http://127.0.0.1:${b.port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const wait = new Map(); const errors = []; const requests = []; const dialogs = []; let answer = true;
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data); const p = msg.params || {};
    if (msg.id) { wait.get(msg.id)?.(msg); wait.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') errors.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text).split('\n').slice(0, 3).join(' | '));
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(`console: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240)}`);
    if (msg.method === 'Log.entryAdded' && p.entry.level === 'error') errors.push(`log: ${p.entry.text.slice(0, 160)} ${p.entry.url || ''}`);
    if (msg.method === 'Network.requestWillBeSent') requests.push({ id: p.requestId, method: p.request.method, url: p.request.url, bytes: 0 });
    if (msg.method === 'Network.loadingFinished') { const r = requests.find((x) => x.id === p.requestId); if (r) r.bytes = p.encodedDataLength; }
    if (msg.method === 'Network.responseReceived') { const r = requests.find((x) => x.id === p.requestId); if (r) r.status = p.response.status; }
    if (msg.method === 'Page.javascriptDialogOpening') { dialogs.push(p.message); send('Page.handleJavaScriptDialog', { accept: Boolean(answer), promptText: typeof answer === 'string' ? answer : 'test' }); }
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++n; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const run = async (expression) => { const o = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (o.result?.exceptionDetails) throw new Error(`${o.result.exceptionDetails.exception?.description || 'evaluate failed'} in ${expression.slice(0, 120)}`); return o.result?.result?.value; };
  for (const d of ['Page', 'Runtime', 'Network', 'Log']) await send(`${d}.enable`);
  await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.mobile ? 2 : 1, mobile: view.mobile });
  if (view.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // The API turns away headless browsers by name; this is our own copy, on this computer.
  await send('Network.setUserAgentOverride', { userAgent: view.mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', acceptLanguage: 'en-US' });
  await send('Emulation.setTimezoneOverride', { timezoneId: 'America/Chicago' });
  if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  const until = async (expression, what = expression, ms = 9000) => { const t = Date.now(); for (;;) { let v = false; try { v = await run(expression); } catch (_) { /* navigating */ } if (v) return v; if (Date.now() - t > ms) throw new Error(`waited for: ${what}`); await sleep(60); } };
  const q = (s) => JSON.stringify(s);
  /** A real pointer press at the middle of the element, so anything covering it is found out. */
  const click = async (sel, nth = 0) => {
    const at = await until(`(() => { const e = [...document.querySelectorAll(${q(sel)})].filter((x) => x.offsetParent !== null || x.getClientRects().length)[${nth}]; if (!e || e.disabled) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const top = document.elementFromPoint(x, y); return { x, y, ok: !!top && (e === top || e.contains(top) || top.closest('label')?.contains(e)), by: top && (top.id || top.className) }; })()`, `${sel} to press`);
    if (!at.ok) throw new Error(`${sel} is covered by ${at.by}`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  };
  const fill = async (sel, value) => { await until(`!!document.querySelector(${q(sel)})`, sel); await run(`(() => { const e = document.querySelector(${q(sel)}); e.focus(); const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set; set.call(e, ${q(value)}); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`); };
  const key = async (k, code = k) => { const v = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, ArrowRight: 39, ArrowLeft: 37 }[k]; for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: v, ...(type === 'keyDown' && k === 'Enter' ? { text: '\r' } : {}) }); };
  /** A message counts only if a person can see it: inside the screen, not covered. */
  const seen = (re, ms) => until(`(() => { const t = [...document.querySelectorAll('.toast.toast-show')].find((x) => ${re}.test(x.innerText)); if (!t || getComputedStyle(t).opacity < .9) return false; const r = t.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`, `a visible message like ${re}`, ms);
  /** Answer the question on screen: its main button, or Cancel. */
  const agree = async (ok = true) => { await click(ok ? 'dialog.ask [type=submit]' : 'dialog.ask [data-no]'); await until(`!document.querySelector('dialog.ask')`, 'the question to close'); };
  return {
    seen, agree, send, run, until, click, fill, key, errors, requests, dialogs, view, answer: (v) => { answer = v; },
    go: async (url) => { await send('Page.navigate', { url }); await sleep(150); },
    text: (sel) => run(`document.querySelector(${q(sel)})?.innerText || ''`),
    shot: async (name, full = false) => { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78, captureBeyondViewport: full }); const f = join(b.out, `${name}-${view.name}.jpg`); writeFileSync(f, Buffer.from(s.result.data, 'base64')); return f; },
    close: () => { try { ws.close(); } catch (_) { /* gone */ } fetch(`http://127.0.0.1:${b.port}/json/close/${tab.id}`).catch(() => {}); }
  };
}

export async function signIn(uid) {
  const r = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${uid}@example.test`, password: 'local-only-pass', returnSecureToken: true }) })).json();
  if (!r.idToken) throw new Error(`no local sign-in for ${uid}`);
  return r.idToken;
}
export async function session(uid, profile) {
  const token = await signIn(uid);
  return { token, script: `if (window === top) { localStorage.setItem('kaayko_environment','local'); if (!sessionStorage.getItem('__out')) { localStorage.setItem('kaayko_auth_token', ${JSON.stringify(token)}); localStorage.setItem('kaayko_user', ${JSON.stringify(JSON.stringify({ uid, email: `${uid}@example.test`, ...profile }))}); } }` };
}
export const OWNER = { role: 'super-admin', scope: 'platform', tenantId: 'kaayko-default', emailVerified: true };
export const TENANT = { role: 'admin', scope: 'tenant', tenantId: 'g_local01', emailVerified: true };
