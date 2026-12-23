// The forecast alert title names the hazard. Cold air was headed "Cold water"
// on lakes with no water sensor (22 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/js/pages/forecast.js', import.meta.url), 'utf8');
const grab = (name) => src.match(new RegExp(`function ${name}\\(\\w+\\) \\{[\\s\\S]*?\\n\\}`))[0];
const { categorize, collapseAlerts } = new Function(
  `${grab('categorize')}; ${grab('collapseAlerts')}; return { categorize, collapseAlerts };`)();
const label = (t) => categorize(t).label;

test('cold air is never called cold water', () => {
  for (const t of [
    'Very cold air - dress warmly and limit exposure',
    'Extreme cold - hypothermia risk',
    'Freezing conditions - ice formation possible',
  ]) assert.equal(label(t), 'Cold air', t);
});

test('measured cold water keeps its own label and its own line', () => {
  for (const t of [
    'Extremely cold water - hypothermia risk within minutes',
    'Very cold water - cold water shock and rapid heat loss risk',
    'Cold water - hypothermia possible with prolonged exposure',
    'Cold water (4.0°C)',
  ]) assert.equal(label(t), 'Cold water', t);
  assert.notEqual(categorize('Very cold air').key, categorize('Very cold water').key);
});

test('other hazards are unchanged', () => {
  assert.equal(label('Fog formation likely - visibility may deteriorate rapidly'), 'Visibility');
  assert.equal(label('High winds - small craft advisory conditions'), 'Wind');
});

test('cool air joins a cold-air line, in either order, and keeps the advice', () => {
  const cold = 'Very cold air - dress warmly and limit exposure', cool = 'Cool air (0.6°C)';
  for (const items of [[cold, cool], [cool, cold]]) {
    const out = collapseAlerts(items);
    assert.deepEqual(out.map(a => [a.cat.label, a.text]), [['Cold air', cold]]);
  }
});

test('cool air alone is called cool, and a cold-water line is never merged away', () => {
  assert.equal(collapseAlerts(['Cool air (12.0°C)'])[0].cat.label, 'Cool air');
  assert.deepEqual(collapseAlerts(['Very cold air', 'Very cold water', 'Cool air (1.0°C)']).map(a => a.cat.label),
    ['Cold air', 'Cold water']);
});

test('a numbered line still wins within a category', () => {
  assert.equal(collapseAlerts(['Extreme heat - risk of heat exhaustion', 'Extreme heat (42.5°C)'])[0].text, 'Extreme heat (42.5°C)');
});

test('the winter line is named for what it warns about', () => {
  assert.equal(label('Winter conditions - daylight limited, inform others of plans'), 'Short daylight');
});
