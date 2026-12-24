#!/usr/bin/env node
/**
 * Keep the home page's built-in card words the same as the live ones.
 *
 * The words are edited in the admin (Firestore). The page draws the copy that
 * ships with it first, assets/cards/index.json, and swaps in the live words when
 * the API answers. When the two differ, every visitor watches the old line turn
 * into the new one; on 24 Dec 2026 that was every load.
 *
 *   npm run cards          write the live words into index.json and the JSON-LD
 *   npm run cards-check    exit 1 if they differ (firebase.json runs it before
 *                          every hosting deploy of kaayko.com and kaay.store)
 *
 * If the API cannot be reached the check warns and lets the deploy go: an API
 * outage must not stop a hosting fix. Reads the public feed; no credentials.
 */
const fs = require('node:fs');
const path = require('node:path');

const WRITE = process.argv.includes('--write');
const API = process.env.CARDS_API || 'https://api-vwcc5j4qda-uc.a.run.app/cards';
const INDEX = path.join(__dirname, '../src/assets/cards/index.json');
const PAGE = path.join(__dirname, '../src/index.html');
const FIELDS = ['n', 'slug', 'name', 'hook', 'host', 'url', 'accent', 'art', 'line', 'facts'];

const pick = (c) => Object.fromEntries(FIELDS.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));
const LD = /(<script type="application\/ld\+json">\s*)([\s\S]*?)(\s*<\/script>)/;
const LIST_ID = 'https://kaayko.com/#products';

/** The card list search engines read, as [name, line] pairs. */
function listed(html) {
  const list = JSON.parse(html.match(LD)[2])['@graph'].find((g) => g['@id'] === LIST_ID);
  return list.itemListElement.map((i) => [i.name, i.description]);
}

(async () => {
  let live;
  try {
    const r = await fetch(API, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    live = (await r.json()).cards.map(pick).sort((a, b) => a.n - b.n);
    if (!live.length) throw new Error('no cards in the answer');
  } catch (e) {
    console.warn(`cards: could not read the live words (${e.message}); not checked.`);
    process.exit(WRITE ? 1 : 0);
  }

  const index = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  const html = fs.readFileSync(PAGE, 'utf8');
  const wrong = [];
  const saved = new Map(index.cards.map((c) => [c.slug, c]));
  for (const c of live) {
    const s = saved.get(c.slug);
    if (!s) { wrong.push(`${c.slug}: live, but not in index.json`); continue; }
    for (const k of FIELDS) {
      if (JSON.stringify(s[k]) !== JSON.stringify(c[k])) wrong.push(`${c.slug}.${k}: saved ${JSON.stringify(s[k])}, live ${JSON.stringify(c[k])}`);
    }
  }
  for (const slug of saved.keys()) if (!live.some((c) => c.slug === slug)) wrong.push(`${slug}: in index.json, but not live`);
  const want = live.map((c) => [c.name, c.hook]);
  const have = listed(html);
  if (JSON.stringify(have) !== JSON.stringify(want)) wrong.push('index.html: the JSON-LD card list does not match');

  if (!wrong.length) return console.log(`cards: the ${live.length} built-in cards match the live ones.`);

  if (!WRITE) {
    console.error(`cards: the built-in words are out of date, so visitors would see them change on load.\n  ${wrong.join('\n  ')}\nRun: npm run cards, then npm test, commit, and deploy again.`);
    process.exit(1);
  }

  // A card added, removed or renamed also changes prose around the list, so the
  // JSON-LD is only rewritten when the same cards are in it.
  if (JSON.stringify(have.map((h) => h[0])) !== JSON.stringify(want.map((w) => w[0]))) {
    console.error('cards: the set of cards changed. Edit the JSON-LD, the .all-links list and the descriptions in index.html by hand.');
    process.exit(1);
  }
  let out = html;
  for (const c of live) {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`("@type": "ListItem",\\s*"position": \\d+,\\s*"name": ${esc(JSON.stringify(c.name))},\\s*"description": )"(?:[^"\\\\]|\\\\.)*"`);
    // "<" is escaped so no wording can close the script element.
    out = out.replace(re, (_m, head) => head + JSON.stringify(c.hook).replace(/</g, '\\u003c'));
  }
  if (JSON.stringify(listed(out)) !== JSON.stringify(want)) { console.error('cards: could not update the JSON-LD; nothing written.'); process.exit(1); }

  fs.writeFileSync(PAGE, out);
  fs.writeFileSync(INDEX, JSON.stringify({
    ...index,
    v: String(Date.now()),
    note: 'Built-in copy of the home page cards, drawn before the live words arrive. Refresh with: npm run cards',
    cards: live,
  }, null, 2) + '\n');
  console.log(`cards: updated.\n  ${wrong.join('\n  ')}`);
})();
