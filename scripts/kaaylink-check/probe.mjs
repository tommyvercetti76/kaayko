#!/usr/bin/env node
/**
 * probe.mjs — does each kaay.link page and state actually work in a browser?
 *
 *   node scripts/kaaylink-check/probe.mjs <out-dir> <spec.json> [only-name-substring]
 *
 * <out-dir> must be OUTSIDE the repo.
 *
 * spec.json: [{ name, url, view: "desktop"|"phone", js?: "async body run in the page; its return value is recorded",
 *               wait?: ms after load (default 3500), shot?: true|"full" }]
 *
 * For each entry it records: the document's HTTP status, script errors,
 * console errors, requests that failed or answered >= 400, resources the page's
 * own Content-Security-Policy blocked, images that did not load, and what the
 * entry's js returned. Real headless Chrome over the DevTools protocol.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = process.argv[2], SPEC = process.argv[3], ONLY = process.argv[4] || '';
if (!OUT || !SPEC) { console.error('usage: kl-probe.mjs <out-dir> <spec.json> [only]'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UA_PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const VIEW = {
  desktop: { width: 1512, height: 830, mobile: false, dpr: 1, ua: UA_DESKTOP },
  phone: { width: 390, height: 844, mobile: true, dpr: 2, ua: UA_PHONE },
};

async function browser() {
  if (!existsSync(CHROME)) throw new Error('Chrome not found');
  const profile = join(OUT, '.profile');
  const port = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  let version;
  for (let i = 0; i < 60 && !version; i++) { await sleep(200); try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (_) {} }
  if (!version) { proc.kill(); throw new Error('Chrome did not start'); }
  return { port, close: async () => { proc.kill('SIGTERM'); await sleep(800); rmSync(profile, { recursive: true, force: true }); } };
}

const INJECT = `(() => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => { window.__csp.push((e.effectiveDirective || e.violatedDirective) + ' blocked ' + (e.blockedURI || '').slice(0, 120)); });
})();`;
const AFTER = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const imgs = [...document.images];
  return {
    title: document.title,
    csp: [...new Set(window.__csp || [])],
    brokenImages: imgs.filter(i => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src)).map(i => (i.currentSrc || i.src).slice(0, 140) + (vis(i) ? '' : ' (not visible)')),
    pendingImages: imgs.filter(i => !i.complete).map(i => (i.currentSrc || i.src).slice(0, 140)),
    sideScroll: document.documentElement.scrollWidth > innerWidth + 1,
    words: (document.body.innerText || '').trim().split(/\\s+/).filter(Boolean).length,
    h: document.documentElement.scrollHeight,
  };
})()`;

async function run(port, e) {
  const view = VIEW[e.view || 'desktop'];
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const errors = [], failed = []; let status = null; const reqUrl = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    const p = msg.params || {};
    if (msg.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').split('\n')[0].slice(0, 220));
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push('console.error: ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 220));
    if (msg.method === 'Log.entryAdded' && p.entry && p.entry.level === 'error') errors.push('log: ' + String(p.entry.text || '').slice(0, 200) + (p.entry.url ? ' @ ' + String(p.entry.url).slice(0, 90) : ''));
    if (msg.method === 'Network.requestWillBeSent') reqUrl.set(p.requestId, p.request.url);
    if (msg.method === 'Network.responseReceived') {
      const r = p.response;
      if (p.type === 'Document' && status === null) status = r.status;
      if (r.status >= 400) failed.push(`${r.status} ${p.type} ${r.url.slice(0, 130)}`);
    }
    if (msg.method === 'Network.loadingFailed' && !p.canceled && p.type !== 'Ping') failed.push(`failed ${p.errorText}${p.blockedReason ? ' (' + p.blockedReason + ')' : ''} ${p.type} ${(reqUrl.get(p.requestId) || '').slice(0, 130)}`);
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (out.result?.exceptionDetails) throw new Error(out.result.exceptionDetails.exception?.description || out.result.exceptionDetails.text || 'evaluate failed');
    return out.result?.result?.value;
  };
  const rec = { name: e.name, url: e.url, view: e.view || 'desktop' };
  try {
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Log.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.dpr, mobile: view.mobile });
    if (view.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Network.setUserAgentOverride', { userAgent: view.ua });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
    if (!e.keepStorage) { try { await send('Storage.clearDataForOrigin', { origin: new URL(e.url).origin, storageTypes: 'local_storage,session_storage,cookies,indexeddb,cache_storage' }); } catch (_) {} }
    await send('Page.navigate', { url: e.url });
    await sleep(e.wait || 3500);
    if (e.js) { try { rec.returned = await evaluate(`(async () => { ${e.js} })()`); } catch (err) { rec.jsError = err.message.slice(0, 400); } await sleep(600); }
    try { Object.assign(rec, await evaluate(AFTER)); } catch (err) { rec.afterError = err.message.slice(0, 200); }
    rec.finalUrl = await evaluate('location.href').catch(() => null);
    rec.status = status; rec.errors = [...new Set(errors)].slice(0, 12); rec.failed = [...new Set(failed)].slice(0, 12);
    if (e.shot) {
      let params = { format: 'jpeg', quality: 80 };
      if (e.shot === 'full') { const m = await send('Page.getLayoutMetrics'); const cs = m.result.cssContentSize || m.result.contentSize; params = { ...params, captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 14000), scale: 1 } }; }
      const s = await send('Page.captureScreenshot', params);
      if (s.result && s.result.data) { rec.shot = join(OUT, `${e.name}.jpg`); writeFileSync(rec.shot, Buffer.from(s.result.data, 'base64')); }
    }
  } catch (err) { rec.fatal = err.message.slice(0, 300); }
  finally { try { ws.close(); } catch (_) {} fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {}); }
  return rec;
}

const spec = JSON.parse(readFileSync(SPEC, 'utf8')).filter((e) => !ONLY || e.name.includes(ONLY));
const b = await browser(); const out = [];
try {
  for (const e of spec) {
    const rec = await run(b.port, e); out.push(rec);
    const bad = [rec.fatal && 'FATAL ' + rec.fatal, rec.jsError && 'JS ' + rec.jsError, rec.status && rec.status !== 200 && 'status ' + rec.status, ...(rec.csp || []).map(x => 'CSP ' + x), ...(rec.brokenImages || []).map(x => 'IMG ' + x), ...(rec.errors || []), ...(rec.failed || [])].filter(Boolean);
    console.log(`${bad.length ? 'XX' : 'ok'}  ${e.name} [${rec.view}] ${rec.title ? '"' + rec.title.slice(0, 50) + '"' : ''}${rec.returned !== undefined ? ' -> ' + JSON.stringify(rec.returned).slice(0, 260) : ''}`);
    bad.slice(0, 8).forEach(x => console.log('      ' + x));
  }
} finally { await b.close(); }
writeFileSync(join(OUT, 'probe.json'), JSON.stringify(out, null, 2));
console.log('wrote', join(OUT, 'probe.json'));
