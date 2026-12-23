/** Channel tags: the address copied is the one counted, however the series is typed. */
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
// utils.escapeHtml writes textContent and reads innerHTML back, as a browser does.
globalThis.document ??= { createElement: () => ({ set textContent(t) { this.innerHTML = String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); } }) };
const { taggedUrl, campaignSlug, channelName, panelHtml } = await import('../src/admin/js/channels.js');

test('one spelling per series', () => {
  for (const typed of ['In Focus', ' in-focus ', 'IN  FOCUS!']) assert.equal(campaignSlug(typed), 'in-focus');
  assert.equal(taggedUrl('https://kaay.link/turquoise-lake', 'substack', 'In Focus'), 'https://kaay.link/turquoise-lake?src=substack&campaign=in-focus');
  assert.equal(taggedUrl('kaay.link/turquoise-lake', 'x', ''), 'https://kaay.link/turquoise-lake?src=x');
});

test('names, and untagged visits told apart from QR scans', () => {
  assert.equal(channelName({ source: 'youtube' }), 'YouTube');
  assert.equal(channelName({ source: 'newsletter' }), 'newsletter');
  assert.equal(channelName({ source: null, via: 'qr' }), 'QR code, no tag');
  assert.equal(channelName({ source: null, via: 'link' }), 'No tag');
});

test('a tag is anyone\'s text: it is escaped; tagged places come first; a gap is stated', () => {
  const row = (source, visits, campaign = null) => ({ source, via: source ? null : 'link', visits, lastDate: '2026-12-23', campaigns: [{ campaign, visits }] });
  const html = panelHtml({ days: 30, maxDays: 366, notSplit: 3, channels: [row(null, 9), row('<img src=x onerror=alert(1)>', 2, '<b>x</b>')] }, 30);
  assert.ok(!html.includes('<img') && !html.includes('<b>x</b>'));
  assert.ok(html.indexOf('&lt;img') < html.indexOf('No tag'));
  assert.match(html, /3 earlier visits/);
});
