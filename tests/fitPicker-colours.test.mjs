/** Colour choice: which photo each colour owns, and what a store card pages through. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// fitPicker imports by site path; run just its pure functions.
const src = readFileSync(new URL('../src/js/fitPicker.js', import.meta.url), 'utf8');
const take = (name) => src.match(new RegExp(`export function ${name}\\([\\s\\S]*?\\n}`))[0].replace('export ', '');
const { coloursOf, cardPhotos, photoIndexOf } = new Function(`${['coloursOf', 'cardPhotos', 'photoIndexOf'].map(take).join('\n')}; return { coloursOf, cardPhotos, photoIndexOf };`)();

const tee = {
  imgSrc: ['bm', 'nm', 'bw', 'nw', 'old1', 'old2'],
  colorOptions: [{ name: 'Black', hex: '#1b1b1d', men: 0, women: 2 }, { name: 'Navy', hex: '#1c2439', men: 1, women: 3 }]
};

test('a colour shows its own photo for the fit chosen', () => {
  assert.equal(photoIndexOf(tee, 'Navy', 'Unisex'), 1);
  assert.equal(photoIndexOf(tee, 'Navy', 'Female'), 3);
  assert.equal(photoIndexOf(tee, 'Lime', 'Unisex'), null);
});

test('a card pages one photo per colour, then the photos that belong to none', () => {
  assert.deepEqual(cardPhotos(tee), [0, 1, 4, 5]);
});

test('youth, toddler and bib pictures stay off the store card and are never a fit', () => {
  const five = { imgSrc: [...'abcdefghij'], colorOptions: [{ name: 'Black', men: 0, women: 2, youth: 4, toddler: 6, bib: 8 }, { name: 'Navy', men: 1, women: 3, youth: 5, toddler: 7, bib: 9 }] };
  assert.deepEqual(cardPhotos(five), [0, 1]);
  assert.equal(photoIndexOf(five, 'Navy', 'Unisex'), 1);
});

test('a product with no colours is untouched', () => {
  const mug = { imgSrc: ['a', 'b'] };
  assert.deepEqual(coloursOf(mug), []);
  assert.deepEqual(cardPhotos(mug), [0, 1]);
  assert.deepEqual(cardPhotos({ ...mug, colorOptions: null }), [0, 1]);
});

test('a children\'s cut shows its own picture in the colour chosen', () => {
  const p = { imgSrc: [...'abcd'], kidsCuts: [{ wire: 'Toddler', view: 'toddler' }], colorOptions: [{ name: 'Black', men: 0, toddler: 2 }, { name: 'Navy', men: 1, toddler: 3 }] };
  assert.equal(photoIndexOf(p, 'Navy', 'Toddler'), 3);
  assert.equal(photoIndexOf(p, 'Navy', 'Unisex'), 1);
});
