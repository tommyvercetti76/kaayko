// The forecast page, 24 Dec 2026: what the UX review found wrong, held in place.
// Real prefs.js, util.js, spotTime.js, RatingHero.js and KonditionsHeatmap.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

function sandbox(at) {
  let html = '';
  const node = { set innerHTML(v) { html = String(v); }, get innerHTML() { return html; },
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } }
  const ctx = { console, Intl, Date: at ? Clock : Date, requestAnimationFrame() {}, addEventListener() {}, dispatchEvent() {}, CustomEvent: function () {},
    localStorage: { getItem: () => null, setItem() {} }, location: { hostname: 'kaayko.com', origin: 'https://kaayko.com' },
    document: { createElement: () => node, getElementById: () => null, readyState: 'complete', addEventListener() {},
      head: { appendChild() {} }, documentElement: { appendChild() {} } } };
  ctx.window = ctx; ctx.KaaykoIcons = { get: () => '' };
  vm.createContext(ctx);
  for (const p of ['prefs.js', 'util.js', 'services/spotTime.js', 'components/RatingHero.js', 'components/KonditionsHeatmap.js'])
    vm.runInContext(read(`../src/js/${p}`), ctx, { filename: p });
  return { ctx, node, html: () => html };
}
const hero = (weather, rating = 3) => { const s = sandbox(); new s.ctx.RatingHero().render(rating, {}, weather); return s.html(); };

test('wind, its direction and its gusts are one reading, placed by name', () => {
  const h = hero({ temperature: 19, windSpeed: 5.8, windDirection: 'ENE', gustSpeed: 7.6, flow: { text: '267 cfs' } });
  assert.match(h, /cond-label">Wind<\/span>\s*<span class="cond-value">4 mph from ENE<\/span>\s*<span class="cond-sub">Gusts 5 mph</);
  assert.doesNotMatch(read('../src/js/pages/forecast.js'), /stat-compass|stats\[\d\]/, 'no reading is ever picked by its position again');
});

test('a direction nobody sent is left out, not called north', () => {
  const h = hero({ temperature: 19, windSpeed: 5.8 });
  assert.match(h, /cond-value">4 mph</);
  assert.doesNotMatch(h, /from N\b/);
});

test('UV and poor visibility come up from the details when they matter', () => {
  const split = (h) => h.split('<details');
  assert.match(split(hero({ windSpeed: 5, uvIndex: 2, visibility: 10 }))[1], /UV index[\s\S]*Visibility|Visibility[\s\S]*UV index/);
  const [first] = split(hero({ windSpeed: 5, uvIndex: 9, visibility: 4, cloudCover: 5 }));
  assert.match(first, /UV index/); assert.match(first, /Visibility/);
});

test('a missing score is "No score", never a zero or a Hard pass, and is not put to a vote', () => {
  const h = hero({ windSpeed: 5 }, null);
  assert.match(h, /No score/);
  assert.doesNotMatch(h, /Hard pass|0 of 5/);
  assert.match(h, /paddle-feedback"[^>]*hidden/);
});

test('at night the daytime label goes, and hidden really hides the vote', () => {
  const page = read('../src/js/pages/forecast.js');
  const gate = page.slice(page.indexOf('function applyNightGate'), page.indexOf('function getAmenityItems'));
  assert.match(gate, /removeAttribute\('aria-label'\)/);
  assert.match(gate, /removeAttribute\('role'\)/);
  assert.match(read('../src/css/forecast.css'), /\.paddle-feedback\[hidden\][^{]*\{ display: none !important/);
});

// 01:43 on 25 Dec in Nagpur; the cached forecast still opens with the 24th.
const NIGHT = Date.parse('2026-12-24T20:13:00Z');
const NAGPUR = { timeZone: 'Asia/Kolkata', coordinates: { latitude: 21.13, longitude: 79.05 } };
const strip = (hourly, dates = ['2026-12-24', '2026-12-25', '2026-12-26'], at = NIGHT) => {
  const s = sandbox(at);
  s.ctx.KonditionsHeatmap.render(s.node, { location: NAGPUR, forecast: dates.map((date) => ({ date, hourly })) }, null);
  return s.html();
};
const hours = (rate) => Object.fromEntries(Array.from({ length: 15 }, (_, i) => i + 6)
  .map((h) => [String(h), { rating: rate(h), isDay: h >= 7 && h < 18, windSpeed: 5 }]));

test('a day that has ended at the lake is not drawn, and the rest keep their index', () => {
  const h = strip(hours(() => 4.5));
  assert.doesNotMatch(h, /Yesterday/);
  assert.match(h, /2-day forecast/);
  assert.match(h, /class="khm-bar" data-day="1"[^>]*aria-label="Today, by the hour"/);
});

test('every hour says its day, time, source, band and score', () => {
  const h = strip(hours((x) => (x === 7 ? 3.5 : 4.5)));
  assert.match(h, /aria-label="Today, 7 AM, forecast, Careful, 3\.5 of 5"/);
  assert.match(h, /aria-label="Tomorrow, 6 AM, after dark, not scored"/);
  assert.equal((h.match(/tabindex="0"/g) || []).length, 2, 'one Tab stop a day');
});

test('an hour with no score says so', () => {
  assert.match(strip(hours((x) => (x === 9 ? null : 4))), /Today, 9 AM, forecast, no score"/);
  assert.match(read('../src/js/components/KonditionsHeatmap.js'), /sev \? VERDICT\[sev\] : 'No score'/);
});

test('best is a stretch, inside the score\'s own error and one band', () => {
  assert.match(strip(hours((x) => (x === 7 ? 3.5 : x === 9 ? 5 : 4.5))), /Best 8 AM to 5 PM/);
  assert.match(strip(hours((x) => (x === 10 ? 4 : 2))), /Best hour 10 AM/);
});

test('the best of a bad day is not a recommendation', () => {
  const h = strip(hours((x) => (x === 10 ? 2.5 : 1)));
  assert.doesNotMatch(h, /khm-best/);
  assert.match(h, /Nothing above Hard pass in the next 2 days/);
});

test('reports that fail to load are not the same as no reports', () => {
  assert.match(read('../src/js/components/SpotReports.js'), /Reports unavailable right now/);
});
