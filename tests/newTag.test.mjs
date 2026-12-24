import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNew, newTagHtml, NEW_DAYS } from '../src/js/newTag.js';

const now = Date.parse('2026-12-24T12:00:00Z');
const ago = (days) => new Date(now - days * 864e5).toISOString();

test('a piece is new for its first NEW_DAYS days, then stops on its own', () => {
  assert.equal(isNew({ createdAt: ago(0) }, now), true);
  assert.equal(isNew({ createdAt: ago(NEW_DAYS - 1) }, now), true);
  assert.equal(isNew({ createdAt: ago(NEW_DAYS) }, now), false);
});

test('a piece with no date, or a date nobody can read, is never called new', () => {
  for (const createdAt of [undefined, null, '', 'soon']) assert.equal(isNew({ createdAt }, now), false);
  assert.equal(isNew(null, now), false);
});

test('Firestore timestamps count the same as text dates', () => {
  assert.equal(isNew({ createdAt: { _seconds: now / 1000 - 60 } }, now), true);
  assert.equal(isNew({ createdAt: { seconds: now / 1000 - 90 * 86400 } }, now), false);
});

test('the markup is empty when there is nothing to say', () => {
  assert.equal(newTagHtml({ createdAt: null }), '');
  assert.match(newTagHtml({ createdAt: new Date().toISOString() }, true), /new-tag is-inline.*New/);
});
