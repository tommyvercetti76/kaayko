// Searching for a lake we cover finds ours, and our spots never wait for the
// slow USGS lookup (23 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/js/pages/search.js', import.meta.url), 'utf8');
const fn = src.match(/ {2}function namedCovered\(q\) \{[\s\S]*?\n {2}\}/)[0];
const covered = [
  { name: 'Turquoise Lake', subtitle: 'Leadville North, Colorado' },
  { name: 'Colorado River', subtitle: 'Moab, Utah' },
  { name: 'Lake Union', subtitle: 'Seattle, Washington' },
];
const named = new Function('state', `${fn}; return namedCovered;`)({ covered });
const hit = (q) => (named(q) || {}).name;

test('a lake we cover is found by name, with or without its place', () => {
  for (const q of ['Turquoise Lake', 'turquoise lake', 'Turquoise Lake, Colorado', 'Turquoise Lake CO', 'Turquoise Lake Leadville'])
    assert.equal(hit(q), 'Turquoise Lake', q);
  assert.equal(hit('Colorado River Moab'), 'Colorado River');
});

test('places and other people\'s lakes still go to the geocoder', () => {
  for (const q of ['Colorado', 'Leadville, Colorado', 'Turquoise', 'Lake', 'Turquoise Lake Banff', 'Colorado River Texas', 'Union Lake Michigan', ''])
    assert.equal(hit(q), undefined, q);
});

test('our spots are painted before the nearby-water request', () => {
  const body = src.slice(src.indexOf('function searchAt('), src.indexOf('function fetchScores('));
  const paint = body.indexOf('if (state.coveredNear.length) { render(); renderPins(); }');
  assert.ok(paint > 0 && paint < body.indexOf('U.fetchJson(url'));
});
