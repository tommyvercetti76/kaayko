#!/usr/bin/env node
/**
 * Parses every first-party script under src/js with `node --check`.
 * Node ≥ 22.7 detects ES-module syntax, so page modules and classic scripts
 * both parse without a package.json "type". Vendor bundles are skipped.
 * Also src/admin, where an import carrying ?v= would load a second copy of a
 * module, with its own state and its own listeners.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const roots = ['js', 'admin'].map((d) => path.join(__dirname, '..', 'src', d));
const files = [];
roots.forEach(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'vendor') walk(full); continue; }
    if (entry.name.endsWith('.js')) files.push(full);
  }
});

let failed = 0;
for (const file of files) {
  // Told that an admin view is a module, Node also finds an `await` in a function that is not async;
  // left to guess, it called one such file fine and the whole Billing tab would not have opened.
  const esm = file.startsWith(roots[1]) && /^(import|export)\s/m.test(fs.readFileSync(file, 'utf8'));
  const r = esm ? spawnSync(process.execPath, ['--input-type=module', '--check'], { encoding: 'utf8', input: fs.readFileSync(file) }) : spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) { failed++; console.error(`✗ ${path.relative(process.cwd(), file)}\n${r.stderr.trim()}`); }
}
for (const file of files.filter((f) => f.startsWith(roots[1]))) {
  const twice = fs.readFileSync(file, 'utf8').match(/(?:from|import\()\s*['"`][^'"`]+\.js\?v=/);
  if (twice) { failed++; console.error(`✗ ${path.relative(process.cwd(), file)}: ${twice[0]} loads a second copy`); }
}
for (const file of files.filter((f) => f.startsWith(roots[1]) && !f.includes('/roots'))) {
  const pop = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').match(/(?:^|[^\w.])(?:window\.)?(?:alert|confirm|prompt)\(/m);
  if (pop) { failed++; console.error(`✗ ${path.relative(process.cwd(), file)}: a browser pop-up; use js/ask.js`); }
}
console.log(`${files.length - failed}/${files.length} scripts parse${failed ? '' : ' — ok'}`);
process.exit(failed ? 1 : 0);
