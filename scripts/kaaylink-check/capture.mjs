#!/usr/bin/env node
/**
 * capture.mjs — pictures and facts of kaay.link in every state, in real
 * headless Chrome over the DevTools protocol (no dependencies).
 *
 *   KL_STATES=scripts/kaaylink-check/states.json node scripts/kaaylink-check/capture.mjs <out-dir> [base-url] [only-view] [only-state]
 *
 * <out-dir> must be OUTSIDE the repo (a temp folder): it fills with screenshots.
 *
 * For each view (desktop 2000x1100, desktop 1440x900, phone 390x844) and each
 * state it writes:
 *   <view>--<state>--landed.jpg   the viewport exactly where the action left it
 *   <view>--<state>--full.jpg     the whole page
 *   <view>--<state>.txt           what a person can read (innerText)
 * and one report.json with what each state's script returned, console errors,
 * and the measurements in MEASURE.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = process.argv[2];
const BASE = (process.argv[3] || 'https://kaay.link/');
const ONLY_VIEW = process.argv[4] || '';
const ONLY_STATE = process.argv[5] || '';
if (!OUT) { console.error('usage: kl-capture.mjs <out-dir> [base-url] [view] [state]'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const VIEWS = [
  // Rohan's screen in the 26 Nov screenshot: a 14-inch MacBook Pro, browser viewport about 1512x830.
  { name: 'desktop1512', width: 1512, height: 830, mobile: false, dpr: 1,
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  { name: 'phone390', width: 390, height: 844, mobile: true, dpr: 2,
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' },
];

const openSample = (code) => `
  const i = document.querySelector('#mg-code'); i.value = '${code}';
  document.querySelector('#code-form').requestSubmit();
  await new Promise(r => setTimeout(r, 7500));
`;
/* Each state: async function body run in the page; what it returns lands in report.json. */
const STATES = process.env.KL_STATES ? JSON.parse((await import('node:fs')).readFileSync(process.env.KL_STATES, 'utf8')) : [
  { name: 'default', js: `return null;` },
  { name: 'invitation', js: `const b = document.querySelector('#kind-invite'); if (!b) return 'no #kind-invite'; b.click(); await new Promise(r => setTimeout(r, 500)); return { inviteShown: !document.querySelector('#invite-form').hidden };` },
  { name: 'static', js: `const b = document.querySelector('#mode-static'); if (!b) return 'no #mode-static'; b.click(); await new Promise(r => setTimeout(r, 400)); return { submit: document.querySelector('#mk-submit').textContent };` },
  { name: 'pricing-click', js: `const a = document.querySelector('a.nav-link[href="#pricing"]') || [...document.querySelectorAll('a')].find(x => /pricing/i.test(x.textContent)); if (!a) return 'no pricing link'; const y0 = scrollY; a.click(); await new Promise(r => setTimeout(r, 1200)); const p = document.querySelector('#pricing'); const r = p && p.getBoundingClientRect(); return { href: a.getAttribute('href'), scrolledBy: Math.round(scrollY - y0), moreOpen: (document.querySelector('#more') || {}).open ?? null, pricingTop: r ? Math.round(r.top) : null, pricingVisible: !!(r && r.height > 0 && r.top < innerHeight && r.bottom > 0) };` },
  { name: 'more-open', js: `const m = document.querySelector('#more'); if (!m) return 'no #more'; m.open = true; m.scrollIntoView(); await new Promise(r => setTimeout(r, 600)); return { words: m.innerText.trim().split(/\\s+/).length };` },
  { name: 'sample-link', js: `${openSample('KX-DEMO-SHELF')} const d = document.querySelector('#detail'); return { detailShown: d && !d.hidden, words: d ? d.innerText.trim().split(/\\s+/).length : 0 };` },
  { name: 'sample-link-scans', js: `${openSample('KX-DEMO-BAITHAK')} const f = document.querySelector('#dt-fold-scans'); if (f) { f.open = true; f.scrollIntoView(); } await new Promise(r => setTimeout(r, 600)); return { fold: !!f };` },
  { name: 'sample-link-settings', js: `${openSample('KX-DEMO-LAKE')} for (const id of ['dt-fold-qr', 'dt-fold-more', 'dt-fold-measure']) { const f = document.getElementById(id); if (f) f.open = true; } const f = document.getElementById('dt-fold-qr'); if (f) f.scrollIntoView(); await new Promise(r => setTimeout(r, 600)); return { ok: !!f };` },
];

/* Run once per view on the default state: what the page is made of. */
const MEASURE = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (!(r.width > 0 && r.height > 0) || s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false; for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) { if (!d.open && !(e.closest('summary') && e.closest('summary').parentElement === d)) return false; } return true; };
  const all = [...document.querySelectorAll('body *')].filter(vis);
  const own = (e) => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
  const texty = all.filter(e => own(e));
  let tot = 0, small = 0, ital = 0, upper = 0, spaced = 0, low = 0;
  const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return { l: .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]), a: m[3] === undefined ? 1 : m[3] }; };
  const sizes = new Map(), fams = new Map(), cols = new Map();
  texty.forEach(e => { const s = getComputedStyle(e), n = own(e).length; tot += n; const px = parseFloat(s.fontSize); if (px < 14) small += n; if (s.fontStyle === 'italic') ital += n; if (s.textTransform === 'uppercase') upper += n; if (parseFloat(s.letterSpacing) > 1) spaced += n; const c = lum(s.color); const L = c.l * c.a + 0.006 * (1 - c.a); if ((L + .05) / (0.006 + .05) < 4.5) low += n; sizes.set(s.fontSize, (sizes.get(s.fontSize) || 0) + n); const fam = s.fontFamily.split(',')[0].replace(/"/g, ''); fams.set(fam, (fams.get(fam) || 0) + n); cols.set(s.color, (cols.get(s.color) || 0) + n); });
  const inFirst = (e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; };
  const ctl = all.filter(e => e.matches('a,button,summary,input:not([type=hidden]),select,textarea,[role=button]'));
  const label = (e) => (e.innerText || e.getAttribute('aria-label') || e.placeholder || e.id || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const blocks = ['.nav', '.hero', '.hero-side', '#make', '#make-form', '#manage', '#manage-enter', '#more', '#cases', '#pricing', '#connect', '.foot', '#features', '#examples', '#maker', '.top', '.hero-say', '#owner'].map(s => [s, R(document.querySelector(s))]).filter(x => x[1]);
  return {
    viewport: [innerWidth, innerHeight], pageHeight: document.documentElement.scrollHeight, screens: +(document.documentElement.scrollHeight / innerHeight).toFixed(2),
    sideScroll: document.documentElement.scrollWidth > innerWidth,
    words: document.body.innerText.trim().split(/\\s+/).length,
    wordsVisible: texty.map(own).join(' ').split(/\\s+/).filter(Boolean).length,
    wordsFirstScreen: texty.filter(inFirst).map(own).join(' ').split(/\\s+/).filter(Boolean).length,
    chars: tot, pctUnder14px: Math.round(small / tot * 100), pctItalic: Math.round(ital / tot * 100), pctUppercase: Math.round(upper / tot * 100), pctLetterSpaced: Math.round(spaced / tot * 100), pctContrastBelow4_5: Math.round(low / tot * 100),
    fontSizes: [...sizes.entries()].sort((a, b) => parseFloat(a[0]) - parseFloat(b[0])).map(([k, v]) => k + ':' + v),
    fontFamilies: [...fams.entries()].map(([k, v]) => k + ':' + v), colours: cols.size,
    controlsVisible: ctl.length, controlsFirstScreen: ctl.filter(inFirst).map(label),
    controlsAll: ctl.map(label),
    tapUnder44: ctl.filter(e => e.getBoundingClientRect().height < 44).map(e => label(e) + ' ' + Math.round(e.getBoundingClientRect().height) + 'px'),
    headings: [...document.querySelectorAll('h1,h2,h3,h4,summary,.section-title,.section-label')].filter(vis).map(e => e.tagName.toLowerCase() + ': ' + e.innerText.trim().replace(/\\s+/g, ' ').slice(0, 60)),
    blocks,
  };
})()`;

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

async function tab(port, view) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    const p = msg.params || {};
    if (msg.method === 'Runtime.exceptionThrown') errors.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').split('\n')[0]);
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (out.result?.exceptionDetails) throw new Error(out.result.exceptionDetails.exception?.description || out.result.exceptionDetails.text || 'evaluate failed');
    return out.result?.result?.value;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.dpr, mobile: view.mobile });
  if (view.mobile) { await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
  if (view.ua) await send('Network.setUserAgentOverride', { userAgent: view.ua });
  const shot = async (file, full) => {
    let params = { format: 'jpeg', quality: 82 };
    if (full) {
      const m = await send('Page.getLayoutMetrics');
      const cs = m.result.cssContentSize || m.result.contentSize;
      params = { ...params, captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 14000), scale: 1 } };
    }
    const s = await send('Page.captureScreenshot', params);
    if (!s.result || !s.result.data) throw new Error('screenshot failed: ' + JSON.stringify(s.error || {}));
    writeFileSync(file, Buffer.from(s.result.data, 'base64'));
  };
  return { send, evaluate, errors, shot, close: () => { try { ws.close(); } catch (_) {} fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {}); } };
}

const REVEAL = `(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += Math.round(innerHeight * 0.7)) { scrollTo(0, y); await new Promise(r => setTimeout(r, 140)); } scrollTo(0, 0); await new Promise(r => setTimeout(r, 350)); document.querySelectorAll('.reveal').forEach(e => e.classList.add('visible')); })()`;

const report = { base: BASE, views: {} };
const b = await browser();
try {
  for (const view of VIEWS) {
    if (ONLY_VIEW && view.name !== ONLY_VIEW) continue;
    report.views[view.name] = { states: {} };
    for (const st of STATES) {
      if (ONLY_STATE && st.name !== ONLY_STATE) continue;
      const t = await tab(b.port, view);
      const rec = { };
      try {
        // Every picture starts as a first visit: a sample session left by an earlier tab would reopen itself.
        await t.send('Storage.clearDataForOrigin', { origin: new URL(BASE).origin, storageTypes: 'local_storage,session_storage,cookies,indexeddb,cache_storage' });
        await t.send('Page.navigate', { url: BASE });
        await sleep(3800);
        if (st.name === 'default') { try { rec.measure = await t.evaluate(MEASURE); } catch (e) { rec.measureError = e.message.slice(0, 200); } }
        try { rec.returned = await t.evaluate(`(async () => { ${st.js} })()`); } catch (e) { rec.stateError = e.message.slice(0, 300); }
        await sleep(500);
        await t.shot(join(OUT, `${view.name}--${st.name}--landed.jpg`), false);
        rec.landedScrollY = await t.evaluate('Math.round(scrollY)');
        await t.evaluate(REVEAL);
        // The page as a person scrolls it: one picture per screenful. (A single tall capture paints the page's
        // fixed sky once and leaves the rest of the page on white, which is not what anyone sees.)
        const geo = await t.evaluate(`(() => { const n = document.querySelector('.nav'); const fixed = n && getComputedStyle(n).position === 'fixed'; return { H: document.documentElement.scrollHeight, vh: innerHeight, nav: fixed ? Math.round(n.getBoundingClientRect().height) : 0 }; })()`);
        rec.screens = [];
        for (let y = 0, k = 1; k <= 12; k++) {
          await t.evaluate(`scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(280);
          const sy = await t.evaluate('Math.round(scrollY)');
          const file = join(OUT, `${view.name}--${st.name}--screen-${String(k).padStart(2, '0')}.jpg`);
          await t.shot(file, false); rec.screens.push(file);
          if (sy + geo.vh >= geo.H - 2) break;
          y = sy + geo.vh - geo.nav - 24;
        }
        await t.evaluate(`scrollTo({ top: 0, behavior: 'instant' })`);
        const text = await t.evaluate('document.body.innerText');
        writeFileSync(join(OUT, `${view.name}--${st.name}.txt`), text);
        rec.words = text.trim().split(/\s+/).length;
        rec.pageHeight = await t.evaluate('document.documentElement.scrollHeight');
        rec.errors = [...new Set(t.errors)].slice(0, 6);
      } catch (e) { rec.fatal = e.message.slice(0, 300); }
      finally { t.close(); }
      report.views[view.name].states[st.name] = rec;
      console.log(`${view.name} ${st.name}: ${rec.fatal || rec.stateError || 'ok'} words=${rec.words} h=${rec.pageHeight} ${rec.errors && rec.errors.length ? 'ERR ' + rec.errors[0] : ''}`);
    }
  }
} finally { await b.close(); }
const reportFile = join(OUT, `report${ONLY_VIEW ? '-' + ONLY_VIEW : ''}${ONLY_STATE ? '-' + ONLY_STATE : ''}.json`);
writeFileSync(reportFile, JSON.stringify(report, null, 2));
console.log('wrote', reportFile);
