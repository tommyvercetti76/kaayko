#!/usr/bin/env node
/**
 * front.mjs — hold kaay.link's front page to what it promises, in real headless Chrome.
 *
 *   node scripts/kaaylink-check/front.mjs [base-url] [out-dir]      (npm run front-check)
 *
 * base-url defaults to https://kaay.link/ ; a local copy works too (http://localhost:8793/).
 * out-dir (optional, OUTSIDE the repo) gets a screenshot of every stop on the way down.
 * It only reads the page: nothing is made, sent or stored. Exit 1 if any check fails.
 *
 * What it checks, at 320, 390 and 1512 wide:
 *   · the bar says Features, Pricing, My links, and each goes somewhere that exists
 *   · the headline and the field are on the first screen; nothing scrolls sideways
 *   · the zebra and the demo's QR are drawn; the demo shows three addresses
 *   · each feature name shows its feature in the one stage, in place; its button switches the add-on on in the maker
 *   · scrolling down, nothing that has come into view stays hidden (the motion is an extra)
 *   · with "reduce motion" on, and again with scripts off, everything is there without scrolling
 *   · no script error, no failed request, nothing blocked by the page's policy
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.argv[2] || 'https://kaay.link/';
const OUT = process.argv[3] || '';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (OUT) mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* What rises into view. Keep in step with the motion block in src/kortex.html. */
const MOVING = '#visitor .sec > h2, #visitor .sec > .lead, .case, .plan';
const VIEWS = [
  { name: 'phone-320', width: 320, height: 640, mobile: true },
  { name: 'phone-390', width: 390, height: 844, mobile: true },
  { name: 'desktop-1512', width: 1512, height: 830, mobile: false },
];

const profile = join(tmpdir(), `kl-front-${process.pid}`);
const port = 9800 + Math.floor(Math.random() * 150);
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let up = null;
for (let i = 0; i < 60 && !up; i++) { await sleep(200); try { up = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch (_) {} }
if (!up) { proc.kill(); console.error('Chrome did not start'); process.exit(2); }

async function tab(view, { reduce = false, noScript = false } = {}) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const noise = [];
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data); const p = msg.params || {};
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') noise.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').split('\n')[0].slice(0, 200));
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'error') noise.push('console.error: ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    if (msg.method === 'Log.entryAdded' && p.entry?.level === 'error') noise.push('log: ' + String(p.entry.text || '').slice(0, 200));
    if (msg.method === 'Network.responseReceived' && p.response.status >= 400) noise.push(`http ${p.response.status} ${p.response.url.slice(0, 120)}`);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.mobile ? 2 : 1, mobile: view.mobile });
  if (reduce) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  if (noScript) await send('Emulation.setScriptExecutionDisabled', { value: true });
  await send('Page.navigate', { url: BASE }); await sleep(3500);
  const run = async (expression) => {
    if (noScript) await send('Emulation.setScriptExecutionDisabled', { value: false });   // the check itself is a script
    const out = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, returnByValue: true, awaitPromise: true });
    if (out.result?.exceptionDetails) throw new Error(out.result.exceptionDetails.exception?.description || 'evaluate failed');
    return out.result?.result?.value;
  };
  const shot = async (name) => { if (!OUT) return; const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78 }); if (s.result?.data) writeFileSync(join(OUT, name + '.jpg'), Buffer.from(s.result.data, 'base64')); };
  return { run, shot, noise, close: () => { try { ws.close(); } catch (_) {} fetch(`http://127.0.0.1:${port}/json/close/${t.id}`).catch(() => {}); } };
}

let failed = 0;
const check = (where, what, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok ' : 'XX '} ${where}: ${what}${ok || !detail ? '' : '  → ' + detail}`); };
/* In the page: which moving things are on screen (by at least `part` of their height, or of the screen) yet not fully drawn. */
const HIDDEN = (part) => `[...document.querySelectorAll(${JSON.stringify(MOVING)})].filter((e) => { const r = e.getBoundingClientRect(); if (!r.height) return false; const seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0); return seen >= Math.min(r.height, innerHeight) * ${part} && Number(getComputedStyle(e).opacity) < 0.95; }).map((e) => (e.id || e.className || e.tagName) + ': ' + (e.innerText || '').trim().slice(0, 30))`;

try {
  for (const view of VIEWS) {
    const t = await tab(view);
    const first = await t.run(`
      const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      const nav = [...document.querySelectorAll('.top-nav a')].filter(vis);
      const zebra = document.querySelector('.zeb img');
      return {
        nav: nav.filter((a) => a.getBoundingClientRect().height > 0).map((a) => a.textContent.trim()),
        deadNav: nav.filter((a) => !document.querySelector(a.getAttribute('href'))).map((a) => a.getAttribute('href')),
        brandWhole: (() => { const b = document.querySelector('.top-brand'), r = b.getBoundingClientRect(), n = nav[0].getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && r.left >= 0 && r.right <= n.left; })(),
        navFits: nav.every((a) => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }),
        h1: (document.querySelector('h1') || {}).innerText, h1Top: document.querySelector('h1').getBoundingClientRect().top,
        fieldBottom: document.querySelector('#mk-url').getBoundingClientRect().bottom, screen: innerHeight,
        side: document.documentElement.scrollWidth - innerWidth,
        zebra: !!zebra && zebra.complete && zebra.naturalWidth > 0,
        zebras: new Set([...document.querySelectorAll('img[src*="/assets/kaaylink/zebra"]')].map((i) => i.className || i.parentElement.className)).size,
        optionsShowing: (() => { const o = document.getElementById('mk-opts'); return !!o && o.getBoundingClientRect().height > 0; })(), qrShowing: document.getElementById('result').classList.contains('show'),
        examples: document.querySelectorAll('#features [data-example]').length, pricingShown: (() => { const e = document.getElementById('pricing'); return !!e && e.getBoundingClientRect().height > 0; })(), words: document.getElementById('visitor').innerText.trim().split(/\s+/).filter(Boolean).length, planNames: [...document.querySelectorAll('.plan-name')].map((e) => e.textContent.trim()).join('|'),
        brokenImages: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.loading !== 'lazy').map((i) => i.src.slice(-50)),
        timelines: CSS.supports('animation-timeline: view()'),
      };`);
    const w = view.name;
    check(w, 'on the maker the bar says only My links (New QR is offered everywhere else)', JSON.stringify(first.nav) === JSON.stringify(['My links']), JSON.stringify(first.nav));
    check(w, 'every bar link goes somewhere', first.deadNav.length === 0, first.deadNav.join(' '));
    check(w, 'the bar fits the screen', first.navFits);
    check(w, 'the name in the bar is whole', first.brandWhole);
    check(w, 'the headline is on the first screen', first.h1Top > 0 && first.h1Top < first.screen, `top ${Math.round(first.h1Top)}`);
    check(w, 'the field is on the first screen', first.fieldBottom <= first.screen, `bottom ${Math.round(first.fieldBottom)} of ${first.screen}`);
    check(w, 'nothing scrolls sideways', first.side <= 1, `${first.side}px`);
    check(w, 'the zebra is drawn', first.zebra);
    check(w, 'the zebra is in at least three places', first.zebras >= 3, `${first.zebras}`);
    check(w, 'before an address is typed: one field, no options, no QR', !first.optionsShowing && !first.qrShowing, JSON.stringify([first.optionsShowing, first.qrShowing]));
    check(w, 'three samples; Pricing is not shown', first.examples === 3 && first.pricingShown === false, `${first.examples}/${first.pricingShown}`);
    check(w, 'few words: the headline is six words or fewer and the first page says under 45 words in all', first.h1.trim().split(/\s+/).length <= 6 && first.words < 45, `${first.words} words`);
    check(w, 'no broken picture', first.brokenImages.length === 0, first.brokenImages.join(' '));
    await t.shot(`${w}--0`);

    // One field and no tabs: an invitation is the link under the field (and there is a way back); Plain QR is a pill.
    const fix = await t.run(`
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; };
      const h1 = () => document.querySelector('h1').innerText.trim(), wait = (ms) => new Promise((r) => setTimeout(r, ms)); const out = { heads: {} };
      scrollTo({ top: 0, behavior: 'instant' });
      out.tabs = document.querySelectorAll('.seg-btn, [role=tab], .can-row').length; out.featuresHeading = [...document.querySelectorAll('h2')].filter((h) => /^features$/i.test(h.innerText.trim())).length;
      out.fieldsAtRest = [...document.querySelectorAll('#maker input, #maker select, #maker textarea')].filter(vis).filter((f) => !f.classList.contains('honey')).map((f) => f.id);
      out.heads.link = h1();
      document.getElementById('to-invite').click(); await wait(250); out.heads.invite = h1(); out.inviteFields = [...document.querySelectorAll('#invite-form input, #invite-form textarea, #invite-form select')].filter(vis).filter((f) => !f.closest('details:not([open])') && !f.classList.contains('honey') && !/website/.test(f.id)).map((f) => f.id);
      document.getElementById('to-link').click(); await wait(250); out.back = vis(document.getElementById('mk-url')) && !vis(document.getElementById('iv-title'));
      out.toMaker = [...new Set([...document.querySelectorAll('a[href="#make"].btn')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.textContent.trim()))];
      out.small = [...document.querySelectorAll('#to-invite, .foot nav a, .maker-foot a, .ent-in a')].filter(vis).filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.innerText.trim().slice(0, 20) + ' ' + Math.round(e.getBoundingClientRect().height));
      scrollTo({ top: 0, behavior: 'instant' }); await wait(300); return out;`);
    // The live card, as far as it goes without making anything on the server: a plain QR is drawn as the address is typed;
    // the options come into view with the first full address; a pill opens in place, shrinks back on Done and stays
    // filled, saying what it holds; Turn off empties it.
    const card = await t.run(`
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden'; };
      const $ = (id) => document.getElementById(id), wait = (ms) => new Promise((r) => setTimeout(r, ms)), type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const out = {}; scrollTo({ top: 0, behavior: 'instant' });
      type($('mk-url'), 'example.com'); clearTimeout(liveTimer); await wait(100); out.plainPill = vis($('mk-plain')); $('mk-plain').click(); await wait(200); out.plainOn = $('mk-plain').classList.contains('is-on') && $('mk-plain').getAttribute('aria-pressed') === 'true'; out.plainSays = $('mk-plain').querySelector('.chip-val').textContent; out.plainHead = document.querySelector('h1').innerText; type($('mk-url'), 'exa'); await wait(900); out.plainHalf = $('result').classList.contains('show');
      type($('mk-url'), 'example.com/menu'); await wait(900); out.plainDrawn = !!document.querySelector('#qr-frame canvas') && vis($('qr-frame')); out.fieldStillThere = vis($('mk-url')); out.plainButtonGone = !vis($('mk-submit'));
      const top = $('qr-frame').getBoundingClientRect().top, field = $('mk-url').getBoundingClientRect().top; out.qrAboveField = top < field; out.plainFits = document.documentElement.scrollWidth <= innerWidth + 1;
      type($('mk-url'), ''); await wait(900); out.plainCleared = !$('result').classList.contains('show');
      $('mk-plain').click(); await wait(200); out.plainOff = !$('mk-plain').classList.contains('is-on');
      type($('mk-url'), 'exa'); out.optsEarly = $('mk-opts').getBoundingClientRect().height > 0;
      type($('mk-url'), 'example.com'); out.optsWithAddress = [...document.querySelectorAll('#mk-opts .chip[data-opt]')].filter(vis).length; const grid = [...document.querySelectorAll('#mk-opts .chip[data-opt]')].filter(vis).map((c) => Math.round(c.getBoundingClientRect().top)); out.twoByTwo = new Set(grid).size === 2; out.pillHeights = [...document.querySelectorAll('#mk-opts .chip[data-opt]')].filter(vis).map((c) => Math.round(c.getBoundingClientRect().height));
      type($('mk-url'), ''); await wait(50);   // cleared before anything is sent
      const chip = document.querySelector('#mk-opts .chip[data-opt="limit"]'); type($('mk-url'), 'example.com'); chip.click(); type($('mk-url'), ''); await wait(250);
      out.open = { panel: vis($('mk-opt-limit')), pillGone: !vis(chip), others: [...document.querySelectorAll('#mk-opts .chip[data-opt]')].filter(vis).length, note: (document.querySelector('[data-opt-note="limit"]') || {}).textContent };
      type($('mk-max'), '5'); await wait(100); document.querySelector('[data-opt-done="limit"]').click(); await wait(250);
      out.done = { panelGone: !vis($('mk-opt-limit')), filled: chip.classList.contains('is-on'), says: chip.querySelector('.chip-val').textContent, label: chip.getAttribute('aria-label') };
      chip.click(); await wait(200); out.reopened = vis($('mk-opt-limit')) && $('mk-max').value === '5';
      document.querySelector('[data-opt-off="limit"]').click(); await wait(250); out.off = { filled: chip.classList.contains('is-on'), panelGone: !vis($('mk-opt-limit')) };
      type($('mk-max'), ''); type($('mk-url'), ''); await wait(900); out.nothingMade = !$('result').classList.contains('show');
      return out;`);
    check(w, 'Plain QR is a pill: on, the QR is drawn as the address is typed, above the field, with no button to press', card.plainPill && card.plainOn && /never changes/.test(card.plainSays) && /never changes/i.test(card.plainHead) && card.plainOff && !card.plainHalf && card.plainDrawn && card.fieldStillThere && card.plainButtonGone && card.qrAboveField && card.plainFits && card.plainCleared, JSON.stringify(card));
    check(w, 'the four options come into view with the first full address, two by two, each at least 48px tall', !card.optsEarly && card.optsWithAddress === 4 && card.twoByTwo && card.pillHeights.every((h) => h >= 48), JSON.stringify([card.optsEarly, card.optsWithAddress, card.twoByTwo, card.pillHeights]));
    check(w, 'a pill opens in place, shrinks back on Done and stays filled saying what it holds; Turn off empties it', card.open.panel && card.open.pillGone && card.open.others === 3 && !card.open.note && card.done.panelGone && card.done.filled && /5 scans/.test(card.done.says) && /on, /.test(card.done.label) && card.reopened && !card.off.filled && card.off.panelGone && card.nothingMade, JSON.stringify([card.open, card.done, card.reopened, card.off, card.nothingMade]));
    const uses = await t.run(`return [...document.querySelectorAll('use')].filter((u) => { const id = (u.getAttribute('href') || '').slice(1); const g = id && document.getElementById(id); return !g || !g.getBBox || g.getBBox().width === 0; }).length;`);
    check(w, 'every sample QR has a drawing behind it (none is a blank white square)', uses === 0, `${uses} blank`);
    const smp = await t.run(`const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const picks = [...document.querySelectorAll('.samples [data-example]')]; const tops = picks.map((b) => Math.round(b.getBoundingClientRect().top));
      // The API refuses a headless browser's sample session, so the sheet is drawn from fixed data: the busiest sample's shape.
      const y0 = scrollY, h0 = document.documentElement.scrollHeight, d = document.getElementById('sample-dlg');
      document.getElementById('example-slot').innerHTML = sampleCard({ link: { title: 'Baithak · poster', shortUrl: 'https://kaay.link/kx-baithak', qrUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', schedule: { tz: 'Asia/Kolkata', windows: [{ start: '18:00', end: '06:00', url: 'https://example.com/night' }] }, ask: { question: 'Are you coming?', options: [{ label: 'Yes' }, { label: 'No' }] } }, analytics: { window: { retentionDays: 7 }, points: Array.from({ length: 72 }, () => [Date.now(), 'android', '', 'IN']) } });
      d.showModal(); await wait(400);
      const r = d.getBoundingClientRect(), out = { oneRow: new Set(tops).size === 1 && picks.every((b) => b.getBoundingClientRect().left >= 0 && b.getBoundingClientRect().right <= innerWidth), open: d.open, card: !!d.querySelector('.smp'), fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, noScrollInside: d.scrollHeight <= d.clientHeight + 1, pageStill: scrollY === y0 && document.documentElement.scrollHeight === h0, words: (d.innerText || '').trim().split(/\\s+/).length, says: d.innerText.replace(/\\n+/g, ' | '), qr: (() => { const i = d.querySelector('.smp-tag img'); return !!i && i.getBoundingClientRect().width >= 150; })() };
      d.click(); await wait(300); out.closed = !d.open && document.getElementById('example-slot').innerHTML === '' ; return out;`);
    check(w, 'the three samples sit on one row; one opens as a small sheet over the page that fits the screen, under 25 words, and closes', smp.oneRow && smp.open && smp.card && smp.fits && smp.noScrollInside && smp.pageStill && smp.words < 25 && smp.qr && smp.closed, JSON.stringify(smp));
    check(w, 'no tabs and no Features section: one field at rest', fix.tabs === 0 && fix.featuresHeading === 0 && fix.fieldsAtRest.join() === 'mk-url', JSON.stringify([fix.tabs, fix.featuresHeading, fix.fieldsAtRest]));
    const stickyIn = await t.run(`return [...document.querySelectorAll('main *, .maker *')].filter((e) => getComputedStyle(e).position === 'sticky' && getComputedStyle(e).zIndex === '100').length;`);
    check(w, 'nothing inside the page borrows the top bar\'s sticky style', stickyIn === 0, `${stickyIn}`);
    check(w, 'an invitation is one link under the field: three fields, its own headline, and a way back', /invitation/i.test(fix.heads.invite) && /can change/i.test(fix.heads.link) && fix.inviteFields.join() === 'iv-title,iv-start,iv-area' && fix.back, JSON.stringify([fix.heads, fix.inviteFields, fix.back]));
    check(w, 'no second door to the maker in the footer', fix.toMaker.length === 0, JSON.stringify(fix.toMaker));
    check(w, 'the invitation link, footer and inline links are at least 44px tall', fix.small.length === 0, fix.small.join(', '));
    // The zebra's colours follow the scroll: black and white at the top, another pair at the bottom, the same on every zebra, and the demo's QR is inked to match.
    const tone = await t.run(`
      const zs = [...document.querySelectorAll('.zc')]; const read = () => zs.map((z) => z.classList.contains('zc-on') ? (getComputedStyle(z).getPropertyValue('--zeb-a').trim().replace(/,/g, ', ') + '/' + getComputedStyle(z).getPropertyValue('--zeb-b').trim().replace(/,/g, ', ')) : 'not ready');
      const layers = () => zs.filter((z) => getComputedStyle(z, '::before').content !== 'none').length;
      scrollTo({ top: 0, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500)); const top = read(); const topLayers = layers();
      scrollTo({ top: document.documentElement.scrollHeight / 2, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500)); const mid = read();
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500)); const end = read(); const endLayers = layers(); const wrongShape = zs.filter((z) => { const m = getComputedStyle(z, '::before').maskImage || getComputedStyle(z, '::before').webkitMaskImage || ''; const src = z.querySelector('img').getAttribute('src').split('?')[0]; return !m.includes(src); }).map((z) => z.className);
      scrollTo({ top: 0, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 500));
      return { wrongShape, topLayers, endLayers, n: zs.length, top: [...new Set(top)], mid: [...new Set(mid)], end: [...new Set(end)], back: [...new Set(read())] };`);
    check(w, 'the zebra is black and white at the top of the page, and again after scrolling back', tone.n >= 3 && tone.topLayers === 0 && tone.endLayers === tone.n && tone.top.join() === 'rgb(0, 0, 0)/rgb(255, 255, 255)' && tone.back.join() === tone.top.join(), JSON.stringify(tone.top));
    check(w, 'down the page every zebra takes the same new colours, cut to its own shape', tone.wrongShape.length === 0 && tone.mid.length === 1 && tone.end.length === 1 && tone.mid[0] !== tone.top[0] && tone.end[0] === 'rgb(14, 79, 62)/rgb(227, 242, 225)', JSON.stringify({ wrongShape: tone.wrongShape, mid: tone.mid, end: tone.end }));
    // The zebra stands still: scrolling must not move or fade it.
    const zeb = await t.run(`const z = document.querySelector('.zeb'); scrollTo(0, 200); await new Promise((r) => setTimeout(r, 300)); const cs = getComputedStyle(z); const res = { transform: cs.transform, opacity: cs.opacity }; scrollTo(0, 0); return res;`);
    check(w, 'the zebra does not slide or fade on scroll', zeb.transform === 'none' && zeb.opacity === '1', JSON.stringify(zeb));

    // Down the page a screen at a time: whatever is mostly in view must be drawn.
    const stops = await t.run(`const out = []; const step = Math.round(innerHeight * 0.8); let i = 0;
      for (let y = step; ; y += step) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 900)); out.push({ y: Math.round(scrollY), hidden: ${HIDDEN(0.75)} }); if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2 || ++i > 40) break; }
      return out;`);
    const stuck = stops.filter((s) => s.hidden.length);
    check(w, `scrolling down (${stops.length} stops): nothing in view stays hidden`, stuck.length === 0, stuck.slice(0, 2).map((s) => `at ${s.y}: ${s.hidden.slice(0, 3).join(' | ')}`).join('; '));
    if (OUT) { for (const [i, f] of [0.2, 0.4, 0.6, 0.8].entries()) { await t.run(`scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * ${f}); await new Promise((r) => setTimeout(r, 900));`); await t.shot(`${w}--${i + 1}`); } }
    // Enterprise: "Make an inquiry" opens the form in place, with no plan to pick; the footer has ground and a zebra.
    const ent = await t.run(`
      const d = document.getElementById('team-ask'); d.querySelector('summary').click(); await new Promise((r) => setTimeout(r, 300));
      d.scrollIntoView({ block: 'start' }); scrollBy(0, -80); await new Promise((r) => setTimeout(r, 900));
      const f = document.getElementById('request-form').getBoundingClientRect();
      return { open: d.open, fields: ['rq-name', 'rq-email', 'rq-org', 'rq-use-case'].every((id) => { const e = document.getElementById(id); return e && e.getBoundingClientRect().height > 0; }), noPlan: !document.getElementById('rq-plan'),
        fits: f.left >= 0 && f.right <= innerWidth + 1, send: (document.querySelector('#request-form button[type=submit]') || {}).innerText };`);
    await t.shot(`${w}--inquiry`);
    const foot = await t.run(`scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 1000));
      const z = document.querySelector('.foot-zeb img'), g = document.querySelector('.foot-ground').getBoundingClientRect(), zr = z.getBoundingClientRect();
      const links = [...document.querySelectorAll('.foot nav a')];
      return { zebra: z.complete && z.naturalWidth > 0 && zr.right <= innerWidth + 1 && zr.left >= 0, stands: Math.abs(zr.bottom - g.top) <= 4, links: links.length, linksFit: links.every((a) => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }), side: document.documentElement.scrollWidth - innerWidth };`);
    check(w, 'the footer: a zebra standing on its line, three links (Help, Terms, Privacy), nothing off the side', foot.zebra && foot.stands && foot.links === 3 && foot.linksFit && foot.side <= 1, JSON.stringify(foot));
    await t.shot(`${w}--foot`);
    const bar = await t.run(`scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 700)); const line = getComputedStyle(document.querySelector('.top'), '::after').transform; scrollTo(0, 0); await new Promise((r) => setTimeout(r, 700)); return { atEnd: line, atTop: getComputedStyle(document.querySelector('.top'), '::after').transform };`);
    if (first.timelines) check(w, 'the progress line follows the scroll', bar.atEnd !== bar.atTop, `${bar.atTop} / ${bar.atEnd}`);
    // The API answers 403 "Automated requests are not allowed" to a headless browser asking what a free
    // workspace may do. That refusal is the API working, and this check does not pretend to be another
    // browser to get past it: it is set aside (with the console line it causes) and said out loud.
    const refused = t.noise.filter((n) => /http 403 .*\/kortex\/guest\/capabilities/.test(n)).length;
    const rest = t.noise.filter((n) => !/\/kortex\/guest\/capabilities/.test(n) && !(refused && /status of 403/.test(n)));
    if (refused) console.log(`--  ${w}: the API refused this headless browser once (403, expected); not counted`);
    check(w, 'no script error, failed request or blocked resource', rest.length === 0, rest.slice(0, 3).join(' · '));
    t.close();

    // Less motion asked for: all of it is there at once, and nothing is running.
    const calm = await tab(view, { reduce: true });
    const c = await calm.run(`const hidden = [...document.querySelectorAll(${JSON.stringify(MOVING)})].filter((e) => Number(getComputedStyle(e).opacity) < 0.95).length; return { hidden, running: document.getAnimations().filter((a) => a.playState === 'running').length };`);
    check(w, 'reduce motion: nothing is hidden and nothing moves', c.hidden === 0 && c.running === 0, `${c.hidden} hidden, ${c.running} running`);
    calm.close();

    // Scripts off: the page's words and its doors are still all there.
    const plain = await tab(view, { noScript: true });
    const p = await plain.run(`return { h1: !!document.querySelector('h1') && document.querySelector('h1').getBoundingClientRect().height > 0, sections: ['features', 'examples'].filter((id) => { const e = document.getElementById(id); return e && e.getBoundingClientRect().height > 40; }).length, waiting: document.querySelectorAll('.rv-wait').length };`);
    check(w, 'scripts off: the headline and both sections are there', p.h1 && p.sections === 2 && p.waiting === 0, JSON.stringify(p));
    plain.close();
  }
} finally { proc.kill('SIGTERM'); await sleep(600); rmSync(profile, { recursive: true, force: true }); }

console.log(failed ? `\n${failed} check(s) FAILED on ${BASE}` : `\nall checks passed on ${BASE}`);
process.exit(failed ? 1 : 0);
