/** kaay.link: one page in two places, and counts that come from the server's count, not from what is drawn. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('kaay.link and kaayko.com/kortex serve the same page, byte for byte', () => {
  assert.equal(read('link-site/index.html'), read('src/kortex.html'));
});

test('one form, one address, no public promise of when a reply comes', () => {
  const html = read('src/kortex.html');
  assert.equal(html.split('id="connect"').length, 2);
  assert.equal(html.split('id="request-form"').length, 2);
  assert.doesNotMatch(html, /working days|every scan/i);
  assert.match(html, /data-from="footer" data-biz hidden/);   // shown only once the server says it takes requests
});

function views() {
  const window = {};
  const document = { addEventListener() {}, createElement: () => ({ style: {}, classList: { add() {} } }), body: { appendChild() {} }, documentElement: {}, querySelector: () => null, querySelectorAll: () => [] };
  vm.runInNewContext(read('src/js/kortex-views.js'), { window, document, Intl, Date, Map, Set, Math, matchMedia: () => ({ matches: false }), addEventListener() {}, console });
  return window.KortexViews;
}
const box = () => ({ closest: () => null, dataset: {}, innerHTML: '', addEventListener() {}, querySelectorAll: () => [], querySelector: () => null });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tallies = (o = {}) => ({ useful: 2500, rescued: 40, lost: 501, lostBy: { capped: 501 }, days: { [today()]: 2500 }, hours: Array.from({ length: 24 }, (_, h) => (h === 9 ? 2500 : 0)), dows: [0, 0, 0, 0, 0, 0, 0], sources: { qr: 2500 }, phones: { 'ios|mobile': 2500 }, countries: { US: 2400, '': 100 }, refs: {}, sent: { day: 2460, night: 0 }, ...o });

test('2,500 visits read as 2,500 although only 2,000 points came with them', () => {
  const el = box();
  const point = [Date.now(), 'ios', 'mobile', 'US', 'qr', null, 'direct', 'delivered'];
  views().renderPlainScans(el, { tallies: tallies(), points: Array(2000).fill(point), outcomes: { points: Array(500).fill([Date.now(), 'capped']) }, window: { retentionDays: 7 } }, {});
  assert.match(el.innerHTML, /<b>2,500<\/b><span>scans in the last 7 days/);
  assert.match(el.innerHTML, /it had reached its limit.*?<b>501<\/b>/s);
  assert.match(el.innerHTML, /<b>2,460<\/b>/);
  assert.doesNotMatch(el.innerHTML, /2,000|a minimum/);
});

test('a cut-short count says it is a minimum; an answer without counts is not shown as zero', () => {
  const cut = box(), none = box(), all = box();
  views().renderPlainScans(cut, { tallies: tallies(), truncated: true }, {});
  assert.match(cut.innerHTML, /a minimum/);
  views().renderPlainScans(none, {}, {});
  assert.match(none.innerHTML, /could not be read/);
  views().renderPlainOverview(all, { tallies: tallies(), partial: true, links: [{ code: 'a', title: 'A', events: 2500, lost: 501, enabled: true }], window: { days: 7 } }, {});
  assert.match(all.innerHTML, /<b>2,500<\/b><span>scans in the last 7 days/);
  assert.match(all.innerHTML, /a minimum/);
});
