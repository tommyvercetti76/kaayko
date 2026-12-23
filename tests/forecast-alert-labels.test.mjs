// The forecast alert title names the hazard. Cold air was headed "Cold water"
// on lakes with no water sensor (22 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/js/pages/forecast.js', import.meta.url), 'utf8');
const fn = src.match(/function categorize\(text\) \{[\s\S]*?\n\}/)[0];
const categorize = new Function(`${fn}; return categorize;`)();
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
