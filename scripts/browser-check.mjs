#!/usr/bin/env node
/**
 * scripts/browser-check.mjs — load the key pages in a real browser and check
 * what a visitor would actually get, at phone and desktop size.
 *
 *   npm run browser-check                                   # against kaayko.com
 *   BASE=https://kaaykostore--<channel>.web.app npm run browser-check   # a preview channel
 *   ONLY=forecast npm run browser-check                    # just the pages whose label matches
 *
 * Built from the probe that found, on 3 Oct 2026: the homepage resizing its
 * headlines after first paint (a race only a live load showed), the forecast
 * running on the viewer's clock, and the API never sending the lake's
 * timezone. Static checks (npm run check) cannot see any of those.
 *
 * Uses the Chrome already installed (CHROME_PATH to override), headless, a
 * fresh profile per run, and the DevTools protocol over Node's built-in
 * WebSocket — no dependencies. Screenshots go to a NEW folder every run
 * (never overwritten); the path is printed. Exit code 1 if anything fails.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../src/js/services/spotTime.js');
const { checkContract } = require('../src/js/contracts/paddling.js');

const BASE = (process.env.BASE || 'https://kaayko.com').replace(/\/$/, '');
const STORE = (process.env.STORE_BASE || 'https://kaay.store').replace(/\/$/, '');
// Preview channels serve no /api rewrite; pages there call the function directly, and so does this.
const API = process.env.API || (/^https:\/\/kaayko\.com/.test(BASE) ? `${BASE}/api` : 'https://api-vwcc5j4qda-uc.a.run.app');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ONLY = process.env.ONLY || '';   // ONLY=forecast checks just the pages whose label contains it
const CLS_MAX = Number(process.env.CLS_MAX || 0.1);   // Google's "good" line; lower it to see smaller shifts
const RUN = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = join(tmpdir(), 'kaayko-browser-check', RUN);
mkdirSync(OUT, { recursive: true });

// Every view is a viewer in Dallas, except the "far" one: the same phone in India.
// A lake's page must read the same from both, because every rating is the
// lake's, at the lake's current time, whoever is looking.
const PHONE = { name: 'phone', width: 390, height: 844, mobile: true, tz: 'America/Chicago',
  ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
const DESKTOP = { name: 'desktop', width: 1440, height: 900, mobile: false, ua: null, tz: 'America/Chicago' };
const FAR = { ...PHONE, name: 'phone@IST', tz: 'Asia/Kolkata' };
// Short screens broke what 390×844 never showed (phone audit, 21 Oct 2026): the
// search tour's button off-screen, a pinned map leaving one result visible,
// and the Add map hidden behind its own button. Checked on the search page only.
const SMALL = { ...PHONE, name: 'phone 320×568', width: 320, height: 568 };
const LANDSCAPE = { ...PHONE, name: 'phone landscape', width: 844, height: 390 };

const results = [];
const record = (page, view, ok, detail) => results.push({ page, view, ok, detail });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── the homepage recorder (from the 3 Oct probe): transitions + headline sizes from the first frame
const HOME_PROBE = `(() => {
  const log = window.__bc = { transitions: [], sizes: new Set() };
  document.addEventListener('transitionrun', (e) => {
    const el = e.target; const cls = typeof el.className === 'string' ? el.className.split(' ')[0] : el.nodeName;
    log.transitions.push(e.propertyName + ' .' + cls);
  }, true);
  const tick = () => {
    const l = document.querySelector('.choice-label');
    // only what a person can see: labels stay visibility:hidden until placed
    if (l && getComputedStyle(l).visibility === 'visible') log.sizes.add(getComputedStyle(l).fontSize);
    if (performance.now() < 3000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`;

async function browser() {
  if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}; set CHROME_PATH`);
  const profile = join(OUT, 'profile');
  const port = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  let version;
  for (let i = 0; i < 50 && !version; i++) {
    await sleep(200);
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (_) {}
  }
  if (!version) { proc.kill(); throw new Error('Chrome did not start'); }
  return { port, close: async () => { proc.kill('SIGTERM'); await sleep(800); rmSync(profile, { recursive: true, force: true }); } };
}

/** One fresh tab: navigate, collect errors, run assertions, screenshot. */
async function visit(port, url, view, { probe = null, settle = 3500 } = {}) {
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map();
  const errors = [], failed = [];
  let status = null;
  const origin = new URL(url).origin;
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    const p = msg.params || {};
    if (msg.method === 'Runtime.exceptionThrown') errors.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').split('\n')[0]);
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    if (msg.method === 'Network.responseReceived') {
      const r = p.response;
      // the first Document response is the page itself (a redirect lands here as the final 200)
      if (p.type === 'Document' && status === null) status = r.status;
      if (r.status >= 400 && r.url.startsWith(origin)) failed.push(`${r.status} ${r.url.slice(origin.length, origin.length + 80)}`);
    }
    if (msg.method === 'Network.loadingFailed' && !p.canceled && p.type !== 'Ping') failed.push(`failed ${p.errorText} (${p.type})`);
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (out.result?.exceptionDetails) throw new Error(out.result.exceptionDetails.exception?.description || 'evaluate failed');
    return out.result?.result?.value;
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.mobile ? 2 : 1, mobile: view.mobile });
  if (view.mobile) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
  }
  if (view.ua) await send('Network.setUserAgentOverride', { userAgent: view.ua });
  if (view.tz) await send('Emulation.setTimezoneOverride', { timezoneId: view.tz });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { window.__cls = 0; window.__shifts = []; const name = (n) => !n || !n.tagName ? '?' : n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''); try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.hadRecentInput) return; window.__cls += e.value; window.__shifts.push({ v: +e.value.toFixed(3), t: Math.round(e.startTime), who: (e.sources || []).map((x) => name(x.node) + ' ' + Math.round(x.currentRect.y - x.previousRect.y) + 'px/' + Math.round(x.currentRect.height - x.previousRect.height) + 'h').slice(0, 3).join(', ') }); })).observe({ type: 'layout-shift', buffered: true }); } catch (_) {} })();` + (probe || '') });
  await send('Page.navigate', { url });
  await sleep(settle);
  const cls = await evaluate('window.__cls || 0');
  const shifts = await evaluate('(window.__shifts || []).sort((a, b) => b.v - a.v).slice(0, 3)');
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
  const file = join(OUT, `${new URL(url).hostname}${new URL(url).pathname.replace(/\//g, '_') || '_'}${new URL(url).search.replace(/[^a-z0-9]/gi, '_')}-${view.name}.jpg`);
  writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
  return { evaluate, errors, failed, status, cls, shifts, close: () => { try { ws.close(); } catch (_) {} fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {}); } };
}

/** The common bar every page must clear, then the page's own checks. */
async function checkPage(port, label, url, view, assertions = async () => [], opts = {}) {
  if (ONLY && !label.includes(ONLY)) return;
  if (opts.skip) return;
  let v;
  try {
    v = await visit(port, url, view, opts);
    const problems = [];
    if (v.status !== 200) problems.push(`document status ${v.status}`);
    if (v.errors.length) problems.push(`script errors: ${[...new Set(v.errors)].slice(0, 3).join(' | ')}`);
    if (v.failed.length) problems.push(`failed requests: ${[...new Set(v.failed)].slice(0, 3).join(' | ')}`);
    if (v.cls > CLS_MAX) problems.push(`layout shift ${v.cls.toFixed(3)} (> ${CLS_MAX}): ${v.shifts.map((x) => `${x.v} at ${x.t}ms ${x.who}`).join(' | ')}`);
    problems.push(...(await assertions(v.evaluate)));
    record(label, view.name, problems.length === 0, problems.join('; ') || `ok (CLS ${v.cls.toFixed(3)})`);
  } catch (e) {
    record(label, view.name, false, `could not check: ${e.message.slice(0, 160)}`);
  } finally { v?.close(); }
}

/** What every surface must show for a spot right now: closed, night (no score), or the rating. */
function expectFor(spot) {
  if (spot && spot.status && (spot.status.state === 'closed' || spot.status.state === 'season')) return { closed: true, night: false, text: 'paused' };
  const score = spot && spot.paddleScore;
  if (T.isNightAt(score)) return { night: true, text: 'night' };
  return { night: false, text: score && score.rating != null ? Number(score.rating).toFixed(1) : null };
}

// The same lake page, read from Dallas and from India, must say the same thing.
const seen = new Map();   // "page|what" → { view, value }
function sameEverywhere(key, view, value) {
  const v = JSON.stringify(value);
  if (!seen.has(key)) { seen.set(key, { view, v }); return []; }
  const first = seen.get(key);
  return first.v === v ? [] : [`${key} differs by viewer: ${first.view} saw ${first.v}, ${view} saw ${v}`];
}

const json = async (u, init) => (await fetch(u, { headers: { 'User-Agent': PHONE.ua, 'Content-Type': 'application/json' }, ...init })).json();

async function main() {
  console.log(`browser-check → ${BASE}  (store ${STORE})\nscreenshots → ${OUT}\n`);

  // ── 1. API contracts against the live responses
  const spots = await json(`${API}/paddlingOut`);
  const spotProblems = spots.flatMap((s) => checkContract('spot', s).map((p) => `${s.id}: ${p}`));
  record('API /paddlingOut', 'api', spotProblems.length === 0, spotProblems.slice(0, 4).join('; ') || `${spots.length} spots keep the contract`);
  const forecastSpots = ['powell', 'ambazari'].map((id) => spots.find((s) => s.id === id)).filter(Boolean);
  const forecasts = {};
  for (const s of forecastSpots) {
    const ff = await json(`${API}/fastForecast?lat=${s.location.latitude}&lng=${s.location.longitude}`);
    forecasts[s.id] = ff;
    const p = checkContract('fastForecast', ff);
    record(`API /fastForecast ${s.id}`, 'api', p.length === 0, p.join('; ') || `zone ${ff.location.timeZone}`);
  }
  const ps = await json(`${API}/paddleScore?spotId=powell`);
  const psp = checkContract('paddleScore', ps);
  record('API /paddleScore powell', 'api', psp.length === 0, psp.join('; ') || 'ok');

  const b = await browser();
  try {
    for (const view of [PHONE, DESKTOP, FAR]) {
      const far = view === FAR;
      // ── 2. the old landing (/ until 22 Oct 2026, archived): one headline size from the first frame, only the entrance moves
      await checkPage(b.port, 'archived landing', `${BASE}/archive/home-2026`, view, async (ev) => {
        const r = await ev('({ t: [...new Set(window.__bc.transitions)], sizes: [...window.__bc.sizes], panels: document.getElementById("pg-home").dataset.panels, cls: document.getElementById("pg-home").className })');
        const allowed = new Set(['transform .seam', 'opacity .mark', 'opacity .choice-sub', 'transform .choice-sub']);
        const extra = r.t.filter((x) => !allowed.has(x));
        const p = [];
        if (r.sizes.length !== 1) p.push(`headline changed size on load: ${r.sizes.join(' → ')}`);
        if (extra.length) p.push(`unplanned load transitions: ${extra.join(', ')}`);
        if (!/is-lit/.test(r.cls)) p.push('entrance never finished');
        return p;
      }, { probe: HOME_PROBE, skip: far });

      // ── 3. the HUD list (29 Oct 2026; at /paddlingout/list since 3 Nov): every lake once, paused ones apart,
      //    half-point ratings only, a card opens in place and hands off to the forecast heatmap.
      //    Since 6 Nov po-view.js sends a visitor with no remembered layout (this fresh profile) from the bare
      //    URL to the grid; `?view=list` is the deliberate visit that is never bounced. The bounce itself is 3c.
      await checkPage(b.port, 'paddlingout list', `${BASE}/paddlingout/list?view=list`, view, async (ev) => {
        const r = await ev(`new Promise((done) => { const t0 = Date.now(); (function wait() {
          if (document.querySelector('#pn-list .pn-h') && !document.querySelector('#pn-list .pn-skel') || Date.now() - t0 > 20000) {
            return fetch('${API}/paddlingOut').then(x => x.json()).then(api => done({ api,
              live: [...document.querySelectorAll('#pn-list .pn-h')].map(c => ({ id: c.dataset.spotId, r: ((c.querySelector('.pn-h-tap .pn-vd span') || {}).textContent || '').replace('/5', '') })),
              paused: [...document.querySelectorAll('#pn-paused .pn-h')].map(c => c.dataset.spotId),
              path: location.pathname, wide: document.documentElement.scrollWidth - innerWidth }));
          }
          setTimeout(wait, 250);
        })(); })`);
        const p = [];
        const pausedWant = r.api.filter((x) => expectFor(x).closed).map((x) => x.id).sort();
        if (r.live.length + r.paused.length !== r.api.length) p.push(`${r.live.length} + ${r.paused.length} cards, the API has ${r.api.length} spots`);
        if (JSON.stringify([...r.paused].sort()) !== JSON.stringify(pausedWant)) p.push(`paused list ${r.paused.join(',')} ≠ API ${pausedWant.join(',')}`);
        const odd = r.live.filter((c) => c.r && !/^\d(\.[05])?$/.test(c.r.trim()));
        if (odd.length) p.push(`not a half-point rating: ${odd.map((c) => c.id + '=' + c.r).join(', ')}`);
        if (r.live.filter((c) => c.r).length < r.live.length / 2) p.push(`only ${r.live.filter((c) => c.r).length} of ${r.live.length} cards have a rating`);
        if (r.wide > 1) p.push(`page is ${r.wide}px wider than the screen`);
        // Card → tap → opens in place → one link to the forecast heatmap
        const o = await ev(`(async () => { const c = document.querySelector('#pn-list .pn-h'); c.querySelector('.pn-h-tap').click();
          await new Promise(r => setTimeout(r, 300)); const m = c.querySelector('.pn-more'), go = m && m.querySelector('.pn-more-go');
          return { id: c.dataset.spotId, open: !!m && !m.hidden, exp: c.querySelector('.pn-h-tap').getAttribute('aria-expanded'),
            imgs: m ? m.querySelectorAll('.pn-gal img').length : 0, href: go ? go.getAttribute('href') : '', wide: document.documentElement.scrollWidth - innerWidth }; })()`);
        if (!o.open || o.exp !== 'true') p.push(`tapping ${o.id} did not open it`);
        if (!o.imgs) p.push(`${o.id} opened with no photos`);
        if (!o.href.includes('id=' + encodeURIComponent(o.id)) || !o.href.endsWith('#heatmapContainer')) p.push(`${o.id} forecast link is "${o.href}"`);
        if (o.wide > 1) p.push(`opened card makes the page ${o.wide}px wider than the screen`);
        p.push(...sameEverywhere('list|' + r.api.map((x) => x.id + '=' + expectFor(x).text).join(','), view.name, r.live.map((c) => c.id + '=' + c.r)));
        if (r.path !== '/paddlingout/list') p.push(`the deliberate visit was sent to ${r.path}`);
        return p;
      });

      // ── 3c. the layout choice routes (6 Nov 2026, Rohan: "actions I take in settings DO NOT apply"):
      //    nothing remembered → the bare list URL lands on the grid; `hud` remembered → /paddlingout lands on the list.
      //    The grid is what a visitor gets, so it must also have rendered.
      const landed = (ev) => ev(`new Promise((done) => { const t0 = Date.now(); (function wait() {
        const grid = document.querySelectorAll('#cardsContainer .pcard--minimal, #cardsContainer .card').length;
        const hud = document.querySelectorAll('#pn-list .pn-h').length;
        if (grid || hud && !document.querySelector('#pn-list .pn-skel') || Date.now() - t0 > 20000) return done({ path: location.pathname, grid, hud, pref: (() => { try { return localStorage.getItem('kaayko_po_view'); } catch (e) { return 'blocked'; } })() });
        setTimeout(wait, 250);
      })(); })`);
      await checkPage(b.port, 'paddlingout list routing (nothing remembered)', `${BASE}/paddlingout/list`, view, async (ev) => {
        const r = await landed(ev);
        const p = [];
        if (r.pref) p.push(`the check profile already remembers "${r.pref}"`);
        if (r.path !== '/paddlingout') p.push(`landed on ${r.path}, the grid is the default`);
        if (!r.grid) p.push('the grid rendered no cards');
        return p;
      });
      await checkPage(b.port, 'paddlingout list routing (hud remembered)', `${BASE}/paddlingout`, view, async (ev) => {
        try {
          const r = await landed(ev);
          const p = [];
          if (r.path !== '/paddlingout/list') p.push(`landed on ${r.path} with the list remembered`);
          if (!r.hud) p.push('the list rendered no cards');
          return p;
        } finally { await ev(`(() => { try { localStorage.removeItem('kaayko_po_view'); } catch (e) {} })()`); }
      }, { probe: `try { localStorage.setItem('kaayko_po_view', 'hud'); } catch (e) {}` });

      // ── 3a. /paddlingout, the photo grid (the default again since 3 Nov 2026)
      await checkPage(b.port, 'paddlingout', `${BASE}/paddlingout`, view, async (ev) => {
        const r = await ev(`new Promise((done) => { const t0 = Date.now(); (function wait() {
          const n = document.querySelectorAll('#cardsContainer .pcard--minimal, #cardsContainer .card').length;
          if (n || Date.now() - t0 > 20000) return done({ n, skel: document.querySelectorAll('#cardsContainer .pcard-skeleton').length,
            filled: [...document.querySelectorAll('.po-actions .po-btn')].filter(b => getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)').length,
            labels: [...document.querySelectorAll('.po-actions .po-btn-label')].map(b => b.textContent), wide: document.documentElement.scrollWidth - innerWidth });
          setTimeout(wait, 250);
        })(); })`);
        const p = [];
        if (!r.n) p.push('no cards rendered');
        if (r.filled) p.push(`${r.filled} header action(s) drawn as a filled button; all are quiet links`);
        if (r.labels.join(',') !== 'Search,Scouts,Settings') p.push(`header actions are ${r.labels.join(', ')}`);
        if (r.wide > 1) p.push(`page is ${r.wide}px wider than the screen`);
        return p;
      });

      // ── 3b. a static spot page: the same rule on its live pill
      for (const [id, slug] of [['ambazari', 'ambazari-lake-nagpur'], ['powell', 'lake-powell-utah'], ['antero', 'antero-reservoir-colorado'], ['jenny', 'jenny-lake-wyoming']]) {
        await checkPage(b.port, `spot page ${id}`, `${BASE}/paddlingout/${slug}`, view, async (ev) => {
          const r = await ev(`fetch('${API}/paddlingOut').then(x => x.json()).then(api => ({ api, text: (document.getElementById('live-text') || {}).textContent || '' }))`);
          const want = expectFor(r.api.find((s) => s.id === id) || {});
          const p = [];
          if (want.closed && !/^(Closed|Out of season)/.test(r.text)) p.push(`pill says "${r.text}" while the spot has no rating`);
          if (want.night && !/Night at the lake/.test(r.text)) p.push(`pill says "${r.text}" while it is night at the lake`);
          if (!want.night && !want.closed && want.text && !r.text.includes(want.text + ' / 5')) p.push(`pill says "${r.text}", the lake says ${want.text}`);
          p.push(...sameEverywhere(`spot ${id}|${want.text}`, view.name, r.text));
          return p;
        }, { settle: 4000 });
      }

      // ── 4. forecast: labels and "this hour" on the LAKE's clock
      for (const s of forecastSpots) {
        await checkPage(b.port, `forecast ${s.id}`, `${BASE}/paddlingout/forecast?id=${s.id}`, view, async (ev) => {
          const ff = forecasts[s.id];
          const now = T.nowAt(ff.location);
          const dom = await ev(`fetch('${API}/paddleScore?spotId=${s.id}').then(x => x.json()).then(ps => ({ ps, labels: [...document.querySelectorAll('.khm-day-label')].map(e => [...e.querySelectorAll('strong, span')].map((x) => x.textContent).join('').replace(/\\s+/g,' ').trim()), now: (document.querySelector('.khm-now') || {}).style?.left || null, nightMark: !!document.querySelector('.night-mark'), next: ((document.querySelector('.night-next-when') || {}).textContent || '').trim() }))`);
          const p = [];
          const night = T.isNightAt({ ...dom.ps.paddleScore, conditions: dom.ps.conditions });
          if (night !== dom.nightMark) p.push(night ? 'it is night at the lake but the hero shows a score' : 'the hero says "after dark" in daylight at the lake');
          p.push(...sameEverywhere(`forecast ${s.id}|${night}|${T.nowAt(forecasts[s.id].location).date}|${T.nowAt(forecasts[s.id].location).hour}`, view.name, { labels: dom.labels, now: dom.now, night: dom.nightMark, next: dom.next }));
          const want = ff.forecast.slice(0, 3).filter((d) => d.date >= now.date).map((d) => { const l = T.dayLabels(d.date, now); return `${l.primary} ${l.secondary}`; });
          want.forEach((w, i) => { if (dom.labels[i] && dom.labels[i].replace(/\s/g, '') !== w.replace(/\s/g, '')) p.push(`day ${i} labelled "${dom.labels[i]}", lake says "${w}"`); });
          if (dom.labels.length !== want.length) p.push(`${dom.labels.length} days drawn, ${want.length} of the forecast's are today or later`);
          const todayOnForecast = ff.forecast.slice(0, 3).some((d) => d.date === now.date);
          const inStrip = now.hour >= 6 && now.hour <= 20 && todayOnForecast;
          if (inStrip && !dom.now) p.push(`no "this hour" marker at the lake's ${now.hour}:00`);
          if (!inStrip && dom.now) p.push(`"this hour" drawn at ${dom.now} while the lake's hour (${now.hour}:00) is off the strip`);
          if (inStrip && dom.now) {
            const want = ((now.hour - 6) / 14 * 100).toFixed(1);
            if (Math.abs(parseFloat(dom.now) - parseFloat(want)) > 0.6) p.push(`"this hour" at ${dom.now}, lake hour ${now.hour} → ${want}%`);
          }
          return p;
        }, { settle: 6000 });
      }

      // ── 4c. Know before you go: every fact sourced; a closed spot shows no score
      await checkPage(b.port, 'facts jenny', `${BASE}/paddlingout/forecast?id=jenny`, view, async (ev) => {
        const r = await ev(`({ rows: document.querySelectorAll('#kbg-facts .kbg-fact').length, sourced: document.querySelectorAll('#kbg-facts .kbg-fact .kbg-src a').length, season: !!document.querySelector('.kbg-closed.is-season'), score: !!document.querySelector('#ratingHeroContainer .score-mark'), heat: (document.getElementById('heatmapContainer') || {}).hidden })`);
        const p = [];
        // Jenny Lake is a cold-weather lake: from 1 Oct to 15 May it has no rating
        const md = new Date().toISOString().slice(5, 10);
        if (md >= '10-01' || md < '05-15') {
          if (!r.season) p.push('out of season but no season panel');
          if (r.score) p.push('a Paddle Score is shown out of season');
          if (!r.heat) p.push('the forecast strip is shown out of season');
        }
        // Since 14 Oct 2026 facts come only from approved official feeds, so the
        // count varies: the page must show exactly what the API serves.
        const api = await fetch(`${API}/paddlingOut/jenny`).then(x => x.json()).catch(() => null);
        const f = (api && api.facts) || {};
        const want = Object.keys(f).filter(k => k !== 'hazards' && f[k]).length + (Array.isArray(f.hazards) ? f.hazards.length : 0);
        if (!api) p.push('could not read the API to compare facts');
        else if (r.rows !== want) p.push(`${r.rows} facts shown, API serves ${want}`);
        if (want && !r.rows) p.push('facts served but none shown');
        if (r.sourced < r.rows) p.push(`${r.rows - r.sourced} facts without a source link`);
        return p;
      }, { settle: 6000 });
      await checkPage(b.port, 'closed antero', `${BASE}/paddlingout/forecast?id=antero`, view, async (ev) => {
        const r = await ev(`({ closed: !!document.querySelector('.kbg-closed'), score: !!document.querySelector('#ratingHeroContainer .score-mark'), heat: (document.getElementById('heatmapContainer') || {}).hidden, src: !!document.querySelector('.kbg-closed .kbg-src a') })`);
        const p = [];
        if (!r.closed) p.push('no closure shown');
        if (r.score) p.push('a Paddle Score is shown for a closed spot');
        if (!r.heat) p.push('the forecast strip is still shown');
        if (!r.src) p.push('the closure has no source link');
        return p;
      }, { settle: 6000, skip: far });

      if (far) continue;   // the far viewer only re-reads the lake pages

      // ── 4b. Search and Add: one page. The old add address forwards, filled in.
      //    Add a lake is screens (21 Oct 2026): photos → cross map → water → sent.
      await checkPage(b.port, 'find or add', `${BASE}/paddlingout/submitentry?name=Dillon%20Reservoir&lat=39.6175&lng=-106.0526`, view, async (ev) => {
        const r = await ev(`({ url: location.pathname + location.search, title: (document.getElementById('po-title') || {}).textContent, actions: document.querySelectorAll('.po-actions .po-btn').length, add: !document.getElementById('add-pane').hidden, find: !document.getElementById('find-pane').hidden, step: document.getElementById('al').dataset.step, next: document.getElementById('al-next').textContent })`);
        const p = [];
        if (!/^\/paddlingout\/search\?mode=add/.test(r.url)) p.push(`old add address landed on ${r.url}`);
        if (!r.add || r.find) p.push('the Add tab is not the one showing');
        if (r.title !== 'Add a spot') p.push(`header says "${r.title}"`);
        if (r.step !== 'photos' || r.next !== 'Add photos') p.push(`first screen is "${r.step}" with button "${r.next}"`);
        if (r.actions !== 3) p.push(`header has ${r.actions} actions, expected Search + Scouts + Settings`);
        // A photo moves it on; the map opens where Find left off (the hand-off).
        const pin = await ev(`(async () => {
          const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').fillRect(0, 0, 320, 240);
          const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
          const dt = new DataTransfer(); dt.items.add(new File([blob], 'launch.jpg', { type: 'image/jpeg' }));
          const input = document.getElementById('al-files'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(ok => setTimeout(ok, 1200));
          document.getElementById('al-next').click();
          await new Promise(ok => setTimeout(ok, 1500));
          return { step: document.getElementById('al').dataset.step, mapH: document.getElementById('al-map').offsetHeight, tiles: document.querySelectorAll('#al-map .leaflet-tile').length, sub: document.getElementById('al-pin-sub').textContent, next: document.getElementById('al-next').textContent };
        })()`);
        if (pin.step !== 'pin') p.push(`after a photo the flow is on "${pin.step}"`);
        if (pin.mapH < 280) p.push(`put-in map is ${pin.mapH}px tall`);
        if (!/shore where you put in/.test(pin.sub)) p.push('the Find hand-off (name + pin) did not reach the map');
        if (pin.next !== 'Put in here') p.push(`map button reads "${pin.next}"`);
        const back = await ev(`(document.getElementById('mode-find').click(), new Promise(ok => setTimeout(() => ok({ find: !document.getElementById('find-pane').hidden, mapH: document.getElementById('search-map').offsetHeight }), 600)))`);
        if (!back.find || back.mapH < 150) p.push(`back to Find: pane ${back.find ? 'shown' : 'hidden'}, map ${back.mapH}px`);
        return p;
      }, { settle: 5000 });

      // ── 4c. Suggest an edit: the spot's values, no Find/Add tabs.
      await checkPage(b.port, 'suggest an edit', `${BASE}/paddlingout/search?mode=add&edit=whiterock`, view, async (ev) => {
        const r = await ev(`({ title: (document.getElementById('po-title') || {}).textContent, tabs: document.querySelector('.lake-modes') ? getComputedStyle(document.querySelector('.lake-modes')).display : 'none', step: document.getElementById('al').dataset.step, name: document.getElementById('al-e-name').value, next: document.getElementById('al-next').textContent, disabled: document.getElementById('al-next').disabled })`);
        const p = [];
        if (r.title !== 'Suggest an edit') p.push(`header says "${r.title}"`);
        if (r.tabs !== 'none') p.push('the Find / Add tabs show on an edit');
        if (r.step !== 'edit') p.push(`screen is "${r.step}"`);
        if (r.name !== 'White Rock Lake') p.push(`name field holds "${r.name}"`);
        if (!r.disabled || r.next !== 'No changes yet') p.push(`unchanged edit button reads "${r.next}" (${r.disabled ? 'disabled' : 'enabled'})`);
        return p;
      }, { settle: 7000 });

      // ── 5. Stories
      // ── 4c. Kaayko Scouts (was Mapmakers; cut to the essentials 30 Oct 2026): the
      //    old address 301s here; the safety line sits above the first section; the
      //    photo loads; every "Add a spot" opens the plain form; the copy stays short
      //    and names no one market.
      await checkPage(b.port, 'scouts', `${BASE}/paddlingout/scouts`, view, async (ev) => {
        const r = await ev(`(() => { const safe = document.querySelector('.sc-safety'), h2 = document.querySelector('.sc-h2');
          return { hero: (document.querySelector('.sc-hero-img') || {}).naturalWidth || 0,
            adds: [...document.querySelectorAll('a.sc-btn')].map(a => a.getAttribute('href')),
            star: !!document.querySelector('.po-btn--scouts.is-current'),
            safetyFirst: !!(safe && h2 && (safe.compareDocumentPosition(h2) & Node.DOCUMENT_POSITION_FOLLOWING)),
            heads: [...document.querySelectorAll('.sc-h2')].map(h => h.textContent.trim()),
            rules: !!document.querySelector('a.sc-link[href="/paddlingout/scouts/rules"]'),
            text: document.querySelector('main').innerText }; })()`);
        const old = await fetch(`${BASE}/paddlingout/mapmakers`, { redirect: 'manual' }).catch(() => null);
        const p = [];
        if (!r.hero) p.push('the hero photo did not load');
        if (!r.adds.length || r.adds.some(h => h !== '/paddlingout/search?mode=add')) p.push(`Add buttons go to ${r.adds.join(', ')}`);
        if (!r.star) p.push('the header star is not marked current');
        if (!r.safetyFirst) p.push('the safety line is not above the first section');
        const order = ['How it works', 'What makes the cut', 'The deal'];
        if (r.heads.join('|') !== order.join('|')) p.push(`sections are ${r.heads.join(' / ')}`);
        if (!r.rules) p.push('no link to the rules page');
        const words = r.text.split(/\s+/).filter(Boolean).length;
        if (words > 180) p.push(`${words} words on the page; keep it under 180`);
        if (/India|Nagpur|Ambazari/.test(r.text)) p.push('the page names one market (India/Ambazari); it is for every paddler');
        if (!old || old.status !== 301 || !/\/paddlingout\/scouts$/.test(old.headers.get('location') || '')) p.push(`/paddlingout/mapmakers answered ${old ? old.status + ' ' + (old.headers.get('location') || '') : 'nothing'}, not a 301 to /paddlingout/scouts`);
        return p;
      }, { settle: 4000 });

      await checkPage(b.port, 'scouts rules', `${BASE}/paddlingout/scouts/rules`, view, async (ev) => {
        // 16 Nov 2026: the book's × could not be pressed, its last page went nowhere and its
        // "child's words" were the rules again. So this presses every control where a finger
        // would (elementFromPoint, not el.click()), turns every page, and reads the words.
        const r = await ev(`(async () => { const b = document.getElementById('sc-explain'); const n = document.querySelectorAll('.sc-doc h2').length;
          const words = document.querySelector('main').innerText.split(/\\s+/).filter(Boolean).length;
          if (!b) return { n, words, btn: false };
          const wait = (ms) => new Promise(r => setTimeout(r, ms));
          const press = (el) => { const q = el.getBoundingClientRect(); const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); const ok = !!t && (t === el || el.contains(t)); if (ok) t.click(); return ok; };
          const id = (x) => document.getElementById(x), walk = () => id('rt-walk');
          b.scrollIntoView({ block: 'center' }); await wait(200);
          const out = { n, words, btn: true, dead: [], pages: [] };
          if (!press(b)) out.dead.push('the Explain button');
          await wait(1900); const im = id('rt-img');
          out.open = !walk().hidden; out.count = (id('rt-count') || {}).textContent; out.pic = !!(im && im.complete && im.naturalWidth > 0);
          out.wide = document.documentElement.scrollWidth - innerWidth;
          if (!press(id('rt-close'))) out.dead.push('the close button'); await wait(150);
          out.closed = walk().hidden; press(b); await wait(300);
          for (let k = 0; k < 10; k++) { out.pages.push([id('rt-t').textContent, id('rt-s').textContent]); if (!press(id('rt-next'))) { out.dead.push('Next on page ' + (k + 1)); break; } await wait(120); }
          if (!press(id('rt-back'))) out.dead.push('Back'); await wait(120); out.backTo = (id('rt-count') || {}).textContent; press(id('rt-next')); await wait(120);
          const add = id('rt-add'); out.end = { shown: !id('rt-end').hidden, add: add && add.getAttribute('href'), addHit: (() => { const q = add.getBoundingClientRect(); const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return t === add; })() };
          if (!press(id('rt-read'))) out.dead.push('Read the rules'); await wait(150); out.readCloses = walk().hidden;
          return out; })()`);
        const p = [];
        if (r.n !== 10) p.push(`${r.n} rules, expected 10`);
        if (r.words > 480) p.push(`${r.words} words on the rules page; it was cut from 636 to under 480, keep it there`);
        if (!r.btn) { p.push('no "Explain me like I am a child" button'); return p; }
        if (!r.open) p.push('the button did not open the book');
        if (r.count !== '1 / 10') p.push(`the book counts "${r.count}", expected 1 / 10`);
        if (!r.pic) p.push('the first page has no picture');
        if (r.wide > 1) p.push(`the book makes the page ${r.wide}px wider than the screen`);
        if (r.dead.length) p.push(`cannot be pressed: ${r.dead.join(', ')}`);
        if (!r.closed) p.push('the close button did not close the book');
        if (r.pages.length !== 10) p.push(`the book turned ${r.pages.length} pages, expected 10`);
        for (const [t, line] of r.pages) {
          const longest = Math.max(...line.split(/(?<=[.?!])\s+/).map((x) => x.split(/\s+/).length));
          if (t.split(/\s+/).length > 4) p.push(`a child's title of more than four words: "${t}"`);
          if (longest > 8 || line.split(/\s+/).length > 18) p.push(`not a child's words (a sentence of ${longest} words): "${line}"`);
        }
        if (r.backTo !== '10 / 10') p.push(`Back from the last page went to "${r.backTo}"`);
        if (!r.end || !r.end.shown) p.push('the book has no last page');
        else { if (r.end.add !== '/paddlingout/search?mode=add') p.push(`the last page's Add a spot goes to ${r.end.add}`); if (!r.end.addHit) p.push('the last page\'s Add a spot cannot be pressed'); }
        if (!r.readCloses) p.push('Read the rules did not close the book');
        return p;
      }, { settle: 3000 });

      await checkPage(b.port, 'stories', `${BASE}/stories`, view, async (ev) =>
        (await ev('document.querySelectorAll(".cover-wrap").length')) >= 1 ? [] : ['no story covers on the shelf']);
      await checkPage(b.port, 'story', `${BASE}/stories/never-give-up`, view, async (ev) =>
        (await ev('document.querySelectorAll("h2.chapter").length')) >= 6 ? [] : ['chapters missing']);

      // ── 6. the home page (the card; it was /card): renders, and survives a full stop/start
      await checkPage(b.port, 'home (card)', `${BASE}/`, view, async (ev) => {
        const before = await ev('({ front: !!document.querySelector("#face-front svg"), marks: document.querySelectorAll("#marks .mark").length, api: !!window.KaaykoCard, coarse: matchMedia("(pointer: coarse)").matches })');
        const p = [];
        // The card has separate touch and mouse code paths; it once shipped blank on every phone
        // because only the mouse one was looked at. The phone run must really be a touch device.
        if (before.coarse !== view.mobile) p.push(`expected ${view.mobile ? 'a touch' : 'a mouse'} pointer, got ${before.coarse ? 'touch' : 'mouse'}`);
        if (!before.front) p.push('card front not drawn');
        if (!before.marks) p.push('no series marks');
        if (!before.api) { p.push('KaaykoCard.start/stop missing'); return p; }
        const after = await ev(`new Promise((ok) => { KaaykoCard.stop(); KaaykoCard.start(); setTimeout(() => ok({ front: !!document.querySelector("#face-front svg"), marks: document.querySelectorAll("#marks .mark").length }), 2500); })`);
        if (!after.front) p.push('card front missing after stop/start');
        if (after.marks !== before.marks) p.push(`series marks ${before.marks} → ${after.marks} after stop/start`);
        return p;
      }, { settle: 5000 });

      // ── 7. the store host
      await checkPage(b.port, 'kaay.store', `${STORE}/`, view, async (ev) => {
        const n = await ev('document.querySelectorAll(".product-card, [data-product-id], .card").length');
        return n >= 1 ? [] : ['no product tiles'];
      }, { settle: 5000 });
    }

    for (const view of [SMALL, LANDSCAPE]) {
      await checkPage(b.port, 'search, short screen', `${BASE}/paddlingout/search`, view, async (ev) => {
        const r = await ev(`(async () => {
          const o = document.getElementById('search-tour'); o.scrollTop = o.scrollHeight;
          await new Promise(ok => setTimeout(ok, 200));
          const g = document.getElementById('search-tour-go').getBoundingClientRect();
          return { tourOpen: o.classList.contains('visible'), goReachable: g.top >= 0 && g.bottom <= innerHeight,
                   panel: getComputedStyle(document.getElementById('search-panel')).position, hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
        })()`);
        const p = [];
        if (r.tourOpen && !r.goReachable) p.push('the tour\'s "Start exploring" cannot be reached');
        if (r.panel === 'sticky') p.push('search + map stay pinned on a short screen (one result visible)');
        if (r.hscroll) p.push('page scrolls sideways');
        return p;
      }, { settle: 3000 });
      await checkPage(b.port, 'add map, short screen', `${BASE}/paddlingout/search?mode=add&name=Lake%20Coleman&lat=32.0412&lng=-99.4733`, view, async (ev) => {
        const r = await ev(`(async () => {
          const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').fillRect(0, 0, 320, 240);
          const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
          const dt = new DataTransfer(); dt.items.add(new File([blob], 'launch.jpg', { type: 'image/jpeg' }));
          const input = document.getElementById('al-files'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(ok => setTimeout(ok, 1200));
          document.getElementById('al-next').click();
          await new Promise(ok => setTimeout(ok, 1500));
          const x = document.querySelector('.al-cross').getBoundingClientRect(), btn = document.getElementById('al-next').getBoundingClientRect();
          return { step: document.getElementById('al').dataset.step, crossTop: Math.round(x.top), crossBottom: Math.round(x.bottom), btnTop: Math.round(btn.top) };
        })()`);
        const p = [];
        if (r.step !== 'pin') p.push(`after a photo the flow is on "${r.step}"`);
        if (r.crossTop < 0 || r.crossBottom > r.btnTop) p.push(`the put-in cross (${r.crossTop}–${r.crossBottom}px) is not above the button (${r.btnTop}px)`);
        return p;
      }, { settle: 4000 });
    }
  } finally { await b.close(); }

  // ── report
  const w = Math.max(...results.map((r) => r.page.length));
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.page.padEnd(w)}  ${r.view.padEnd(7)}  ${r.detail}`);
  const bad = results.filter((r) => !r.ok).length;
  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ base: BASE, store: STORE, at: RUN, results }, null, 1));
  console.log(`\n${results.length - bad}/${results.length} passed · report + screenshots: ${OUT}`);
  process.exit(bad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
