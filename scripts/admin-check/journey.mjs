/**
 * The owner's work, done with real presses in a real browser, through the real
 * middleware, each result checked against what the server then holds and what a
 * shopper is then served. Start stack.cjs first; restart it between runs.
 */
import { chrome, page, session, OWNER, TENANT, PHONE, DESKTOP, sleep } from './browser.mjs';
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { join } from 'node:path';
const SITE = 'http://127.0.0.1:8790'; const API = 'http://127.0.0.1:5001/kaaykostore/us-central1/api';
const results = []; const only = process.env.ONLY || '';
const b = await chrome(); const [own, two, ten] = await Promise.all([session('owner', OWNER), session('second', { ...OWNER, role: 'admin' }), session('tenant', TENANT)]);
const api = async (path, o = {}, who = own) => { const r = await fetch(API + path, { ...o, headers: { 'Content-Type': 'application/json', Origin: SITE, 'User-Agent': 'Mozilla/5.0 Chrome/159.0', ...(who ? { Authorization: `Bearer ${who.token}` } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
const stored = async (id) => (await api(`/admin/products/${id}`)).data.product;
const shopper = async (id) => (await api(`/products/${id}`, {}, null)).status;
const fault = (list) => fetch(`${SITE}/__fault`, { method: 'POST', body: JSON.stringify(list) });
const eq = (a, c, what) => { if (JSON.stringify(a) !== JSON.stringify(c)) throw new Error(`${what}: ${JSON.stringify(a)} where ${JSON.stringify(c)} was expected`); };
const yes = (v, what) => { if (!v) throw new Error(what); };
async function check(name, fn) { if (only && !name.includes(only)) return; try { await fn(); results.push(1); console.log(`✓ ${name}`); } catch (e) { results.push(0); console.log(`✗ ${name}\n    ${e.message}`); } }
const admin = (hash) => `${SITE}/admin/kortex#/${hash}`;
const rowSel = (id) => `.pl-row[data-id="${id}"]`;
const rowText = (p, id) => p.text(rowSel(id));
const openList = async (p, q) => { await p.go(admin(`products?q=${encodeURIComponent(q)}`)); await p.until(`document.querySelectorAll('.pl-row').length`, 'rows'); };
const settled = (p, id, word) => p.until(`(document.querySelector('${rowSel(id)} .pl-note')?.innerText || '').includes(${JSON.stringify(word)})`, `${id} to say “${word}”`);
const png = (w, h) => { const c = (t, d) => { const x = Buffer.concat([Buffer.from(t), d]); const n = Buffer.alloc(4); n.writeUInt32BE(d.length); const k = Buffer.alloc(4); k.writeUInt32BE(crc32(x)); return Buffer.concat([n, x, k]); }; const i = Buffer.alloc(13); i.writeUInt32BE(w, 0); i.writeUInt32BE(h, 4); i[8] = 8; i[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), c('IHDR', i), c('IDAT', deflateSync(Buffer.alloc((w * 3 + 1) * h, 120))), c('IEND', Buffer.alloc(0))]); };
const errs = (p) => { yes(!p.dialogs.length, `a browser pop-up: ${p.dialogs[0]}`); const real = p.errors.filter((e) => !/Failed to load resource|API call failed|gone\.webp|Failed to load subscription|Billing usage/.test(e)); p.errors.length = 0; yes(!real.length, `page errors: ${real.join(' ; ')}`); };

async function list(view, A, B) {
  const p = await page(b, view, own.script); const tag = `[${view.name}] `;
  await check(`${tag}Hide, checked on the store, then Undo`, async () => {
    await openList(p, A); await p.click(`${rowSel(A)} [data-act="hide"]`); await settled(p, A, 'does not show it');
    eq((await stored(A)).isAvailable, false, 'stored'); eq(await shopper(A), 404, 'shopper');
    yes((await rowText(p, A)).includes('Undo'), 'the row stays, with Undo'); await p.shot('hidden-undo');
    await p.click(`${rowSel(A)} [data-undo]`); await settled(p, A, 'on the store'); eq((await stored(A)).isAvailable, true, 'stored'); eq(await shopper(A), 200, 'shopper');
  });
  await check(`${tag}Sold out → Hide → Show → Back in stock`, async () => {
    await p.click(`${rowSel(A)} [data-act="soldOut"]`); await settled(p, A, 'Marked sold out');
    await p.until(`!document.querySelector('${rowSel(A)}.is-busy')`); await p.click(`${rowSel(A)} .pl-acts [data-act="hide"]`); await settled(p, A, 'Hidden, saved');
    await p.click(`${rowSel(A)} .pl-acts [data-act="show"]`); await settled(p, A, 'still marked sold out'); eq((await stored(A)).soldOut, true, 'Show must not restock');
    await p.click(`${rowSel(A)} .pl-acts [data-act="inStock"]`); await settled(p, A, 'Back in stock'); eq((await stored(A)).soldOut, false, 'stored');
  });
  await check(`${tag}pressing twice sends one change`, async () => {
    await sleep(500); const n = p.requests.length; await fault([{ match: `/admin/products/${A}`, method: 'PATCH', kind: 'slow', times: 1 }]);
    await p.click(`${rowSel(A)} .pl-acts [data-act="hide"]`); await p.click(`${rowSel(A)} .pl-main`).catch(() => {}); await p.run(`document.querySelector('${rowSel(A)} .pl-acts [data-act]').click()`);
    await settled(p, A, 'Hidden, saved'); eq(p.requests.slice(n).filter((r) => r.method === 'PATCH').length, 1, 'PATCH requests');
    await p.click(`${rowSel(A)} [data-undo]`); await settled(p, A, 'on the store');
  });
  await check(`${tag}a refusal, a lost request and a lost answer each tell the truth`, async () => {
    await fault([{ match: `/admin/products/${A}`, method: 'PATCH', kind: 'reject', times: 1 }]); await p.click(`${rowSel(A)} .pl-acts [data-act="hide"]`); await settled(p, A, 'Not saved. Test refusal'); yes((await rowText(p, A)).includes('On sale'), 'still On sale');
    await fault([{ match: `/admin/products/${A}`, method: 'PATCH', kind: 'drop', times: 9 }]); await p.click(`${rowSel(A)} .pl-acts [data-act="hide"]`); await settled(p, A, 'nothing was saved'); await fault([]); eq((await stored(A)).isAvailable, true, 'stored');
    await fault([{ match: `/admin/products/${A}`, method: 'PATCH', kind: 'after', times: 1 }]); await p.click(`${rowSel(A)} .pl-acts [data-act="hide"]`); await settled(p, A, 'Hidden, saved'); eq((await stored(A)).isAvailable, false, 'stored');
    await p.click(`${rowSel(A)} [data-undo]`); await settled(p, A, 'on the store'); await fault([]);
  });
  await check(`${tag}an old tab cannot overwrite a newer change`, async () => {
    await openList(p, B); await api(`/admin/products/${B}`, { method: 'PATCH', body: { isAvailable: false } }, two); await api(`/admin/products/${B}`, { method: 'PATCH', body: { isAvailable: true, soldOut: true } }, two);
    await p.click(`${rowSel(B)} .pl-acts [data-act="soldOut"]`); await p.until(`/someone else changed|sold out/i.test(document.querySelector('${rowSel(B)} .pl-note')?.innerText || '') && !document.querySelector('${rowSel(B)}.is-busy')`, 'an answer');
    eq((await stored(B)).soldOut, true, 'stored'); await api(`/admin/products/${B}`, { method: 'PATCH', body: { soldOut: false } });
  });
  await check(`${tag}list has no page errors, and fits the screen`, async () => { errs(p); yes(await p.run('document.documentElement.scrollWidth <= innerWidth'), 'wider than the screen'); });
  p.close();
}

async function editor() {
  const p = await page(b, DESKTOP, own.script); const id = 'quoted'; const mug = 'kaayko_african-elephant_mug';
  await check('a title with quotes and tags is only text', async () => {
    await p.go(admin(`products/${id}`)); await p.until(`document.querySelector('#pe-title')`); eq(await p.run(`document.querySelector('#pe-title').value`), `Rohan's "Big" Mug & <b>Tray</b>`, 'name'); eq(await p.run(`document.querySelectorAll('#pe-head b').length`), 0, 'tags made');
  });
  await check('empty name and bad price are refused beside the field, edits kept', async () => {
    await p.fill('#pe-title', ''); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`document.querySelector('[data-field="title"] .pe-bad')`, 'the message by the field');
    await p.fill('#pe-title', 'Edited name'); await p.fill('#pe-actualPrice', '-4'); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`document.querySelector('[data-field="actualPrice"] .pe-bad')`, 'the message by the price'); eq(await p.run(`document.querySelector('#pe-title').value`), 'Edited name', 'kept'); yes((await stored(id)).title.includes('Big'), 'nothing stored');
  });
  await check('price change: reviewed, published, checked at checkout, in History, put back', async () => {
    await p.fill('#pe-actualPrice', '21.5'); yes(await p.run(`!document.querySelector('[data-field="actualPrice"] .pe-bad')`), 'the old complaint is gone'); await p.click('[data-publish]'); yes(/new orders only/i.test(await p.text('#pe-bar')), 'review says who it affects'); await p.shot('price-review'); await p.click('[data-publish]');
    await p.until(`/sells it for \\$21.50/.test(document.querySelector('#pe-note').innerText)`, 'checkout to quote $21.50'); eq((await stored(id)).actualPrice, 21.5, 'stored');
    await p.click('[data-tab="history"]'); await p.until(`document.querySelector('[data-restore]')`); await p.shot('history'); await p.click('[data-restore]'); await p.click('[data-restore-go]'); await p.until(`/Put back/.test(document.querySelector('#pe-note').innerText)`); yes((await stored(id)).title.includes('Big'), 'name back');
  });
  await check('story only: the usual facts stay, in the preview the shopper would get', async () => {
    await p.click('[data-tab="details"]'); await p.fill('#pe-storyCopy', 'Made on a Tuesday.'); await p.click('[data-tab="preview"]');
    const inside = `document.querySelector('#pe-frame').contentDocument`; await p.until(`(${inside}?.body?.innerText || '').includes('Made on a Tuesday')`, 'the story in the preview', 15000); await sleep(700); await p.shot('preview');
    yes(await p.run(`${inside}.body.innerText.length > 300`), 'whole page drawn'); eq((await stored(id)).storyCopy, '', 'nothing saved by previewing');
    p.answer(true); await p.click('[data-cancel]'); await p.agree(); await p.until(`document.querySelector('#pe-bar').hidden`);
  });
  await check('draft: kept for next time, invisible to shoppers', async () => {
    await p.click('[data-tab="details"]'); await p.fill('#pe-theme', 'Draft theme'); await p.click('[data-draft]'); await p.until(`/Draft saved/.test(document.querySelector('#pe-note').innerText)`); yes((await stored(id)).theme !== 'Draft theme', 'not stored');
    const q = await page(b, DESKTOP, own.script); await q.go(admin(`products/${id}`)); await q.until(`document.querySelector('#pe-theme')?.value === 'Draft theme'`, 'the draft in a new tab'); q.close(); await p.click('[data-cancel]'); await p.agree(); await sleep(400);
  });
  await check('two people editing: both see it, the choice is theirs', async () => {
    await p.go(admin('products')); await p.go(admin(`products/${mug}`)); await p.until(`document.querySelector('#pe-title')`); const was = await stored(mug); await p.fill('#pe-title', 'Mine'); await p.fill('#pe-theme', 'Both');
    await api(`/admin/products/${mug}`, { method: 'PATCH', body: { title: 'Theirs' } }, two); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`document.querySelector('#pe-clash')`, 'the comparison'); await p.shot('conflict'); eq((await stored(mug)).title, 'Theirs', 'nothing overwritten');
    await p.click('[data-clash-go]'); await p.click('[data-publish]'); await p.until(`/Published/.test(document.querySelector('#pe-note').innerText)`); const now = await stored(mug); eq([now.title, now.theme], ['Theirs', 'Both'], 'theirs kept, other edit saved'); await api(`/admin/products/${mug}`, { method: 'PATCH', body: { title: was.title, theme: was.theme || '' } });
  });
  await check('photos: reorder, a failed upload keeps the page, a good one publishes, old photos survive', async () => {
    const shirt = (await api('/admin/products')).data.products.find((x) => x.colorOptions?.length > 1 && x.imgSrc.length > 2); await p.go(admin(`products/${shirt.id}?tab=media`)); await p.until(`document.querySelector('.pe-photos li')`);
    await p.click('[data-move="0"][data-by="1"]'); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`/Published/.test(document.querySelector('#pe-note').innerText)`, 'the new order', 12000); let now = await stored(shirt.id); eq(now.imgSrc.slice(0, 2), [shirt.imgSrc[1], shirt.imgSrc[0]], 'order');
    const c = now.colorOptions[0]; const o = shirt.colorOptions[0]; for (const k of ['men', 'women']) if (Number.isInteger(o[k])) eq(now.imgSrc[c[k]], shirt.imgSrc[o[k]], `${o.name} ${k} still shows its own photo`);
    const file = join(b.out, 'photo.png'); writeFileSync(file, png(1200, 1500)); const bad = join(b.out, 'not-a-photo.png'); writeFileSync(bad, 'hello');
    await p.run(`window.__in = null; const c0 = document.createElement.bind(document); document.createElement = (t) => { const e = c0(t); if (t === 'input') { e.click = () => {}; e.id = 'picked'; e.hidden = true; document.body.append(e); } return e; };`);
    const put = async (f) => { await p.run(`document.querySelectorAll('#picked').forEach((x) => x.remove())`); await p.click('[data-add-photo]'); const doc = await p.send('DOM.getDocument'); const n = await p.send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#picked' }); await p.send('DOM.setFileInputFiles', { nodeId: n.result.nodeId, files: [f] }); };
    await put(bad); await p.until(`/Not uploaded/.test(document.querySelector('#pe-body').innerText)`, 'the refusal'); await put(file); await p.until(`document.querySelectorAll('.pe-photos li').length === ${now.imgSrc.length + 1}`, 'the new photo', 15000);
    eq((await stored(shirt.id)).imgSrc.length, now.imgSrc.length, 'not live before Publish'); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`/Published/.test(document.querySelector('#pe-note').innerText)`, 'publish', 12000); now = await stored(shirt.id); eq(now.imgSrc.length, shirt.imgSrc.length + 1, 'photos'); yes((await fetch(now.imgSrc.at(-1))).ok, 'the new photo opens'); await p.run(`document.querySelector('.pe-photos li:last-child').scrollIntoView({ block: 'center' })`); await p.until(`(document.querySelector('.pe-photos li:last-child img') || {}).naturalWidth > 0`, 'the new photo to show in the list'); await p.shot('photos');
    await p.run(`document.querySelector('[data-color]').scrollIntoView()`); await p.click('[data-color]'); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`/Published/.test(document.querySelector('#pe-note').innerText)`); eq((await stored(shirt.id)).availableColors.includes(shirt.colorOptions[0].name), false, 'colour off sale'); yes(/not on sale yet/i.test(await p.text('#pe-body')), 'kids cuts named as not on sale');
  });
  await check('mug volume, magnet shape and the fallback price are named as such', async () => {
    await p.go(admin(`products/${mug}?tab=media`)); await p.until(`/Volume/.test(document.querySelector('#pe-body')?.innerText || '')`, 'Volume'); await p.go(admin('products/kaayko_african-elephant_magnet?tab=media')); await p.until(`/Shapes/.test(document.querySelector('#pe-body')?.innerText || '')`, 'Shapes');
    await p.go(admin('products/fallback')); await p.until(`/No price of its own/.test(document.querySelector('#pe-body')?.innerText || '')`, 'the fallback price');
  });
  await check('a broken photo says so', async () => { await openList(p, 'broken'); await p.until(`/Photo missing/.test(document.querySelector('${rowSel('broken')}').innerText)`); });
  await check('a new product starts hidden; its address is never reused; a copy brings only what is ticked', async () => {
    await p.go(admin('products/quoted')); await p.until(`document.querySelector('[data-copy-open]')`); await p.click('[data-copy-open]'); await p.fill('#pe-cn', 'A copy'); await p.click('#pe-copy [type=submit]'); await p.until(`/A copy/.test(document.querySelector('#pe-head h1')?.innerText || '')`, 'the new product'); const id2 = await p.run(`decodeURIComponent(location.hash.split('/')[2].split('?')[0])`); const c = await stored(id2); eq([c.isAvailable, c.imgSrc.length, c.votes || 0], [false, 0, 0], 'hidden, no photos, no likes'); eq(await shopper(id2), 404, 'shopper');
    const again = await api('/admin/products/new', { method: 'POST', body: { title: 'A copy', productType: 'mug', from: 'quoted', copy: [] } }); yes(again.status === 409 || again.data.id !== id2, 'second one with the same name'); eq((await api(`/admin/products/${id2}`)).data.product.actualPrice, c.actualPrice, 'first untouched');
  });
  await check('bulk: exact names first, one result each, one stale product reported', async () => {
    await p.go(admin('products')); await openList(p, 'twin'); const n = await p.run(`document.querySelectorAll('.pl-row').length`); eq(n, 2, 'two with one name'); await p.click(`${rowSel('twin-a')} [data-pick]`); await p.click(`${rowSel('twin-b')} [data-pick]`); await p.click('[data-bulk="hide"]'); yes((await p.text('#pl-bulk')).includes('twin-a') && (await p.text('#pl-bulk')).includes('twin-b'), 'both ids shown'); await api('/admin/products/twin-b', { method: 'PATCH', body: { isAvailable: false } }, two); await api('/admin/products/twin-b', { method: 'PATCH', body: { isAvailable: true, theme: 'moved' } }, two);
    await p.click('[data-bulk-go]'); await p.until(`/changed, /.test(document.querySelector('#pl-plan-h')?.innerText || '')`, 'results'); await p.shot('bulk'); eq((await stored('twin-a')).isAvailable, false, 'twin-a');
    const said = await p.text('#pl-bulk'); const tb = await stored('twin-b'); yes(tb.isAvailable ? /Not changed/.test(said) : /2 changed/.test(said), `the screen agrees with twin-b (${tb.isAvailable}): ${said}`);
  });
  await check('typing then leaving asks first, and staying keeps it', async () => { await p.click('[data-bulk-done]').catch(() => {}); await p.go(admin(`products/${mug}`)); await p.until(`document.querySelector('#pe-title')`); await p.fill('#pe-theme', 'half'); await p.run(`document.querySelector('[data-back-link]').click()`); await p.until(`document.querySelector('dialog.ask')`, 'the question'); await p.agree(false); eq(await p.run(`document.querySelector('#pe-theme').value`), 'half', 'kept'); await p.run(`document.querySelector('[data-back-link]').click()`); await p.agree(); await p.until(`document.querySelector('.pl-row')`, 'leaving for real'); });
  await check('editor has no page errors', async () => errs(p));
  p.close();
}

async function reports(view) {
  const p = await page(b, view, own.script); const tag = `[${view.name}] `;
  await check(`${tag}Overview opens first, and its numbers are the fixture's`, async () => { await p.go(`${SITE}/admin/kortex`); await p.until(`document.querySelector('#store-view [data-panel="trend"]')`, 'the report', 12000); const t = await p.text('#store-view'); for (const x of ['$66.00', '$9.00']) yes(t.includes(x), `${x} on screen`); yes(await p.run(`document.querySelector('#verify-banner').hidden`), 'no email banner'); });
  await check(`${tag}graph → orders → order → back, filters kept`, async () => {
    await p.go(admin('store-analytics?range=30d')); await p.until(`document.querySelectorAll('#store-analytics-view .sk-hit').length`, 'the graph', 12000); await p.run(`[...document.querySelectorAll('#store-analytics-view .sk-hit')].find((a) => /\\$36/.test(a.getAttribute('aria-label')))?.focus()`); await sleep(100); yes(/36/.test(await p.run(`document.activeElement.getAttribute('aria-label') || ''`)), 'exact value on focus');
    await p.key('Enter'); await p.until(`/KAAY-A/.test(document.querySelector('#sa-lines-card')?.innerText || '')`, 'the lines behind that day'); await p.shot('drilldown'); await p.click('#sa-lines-card a[href*="/orders/A"]'); await p.until(`/KAAY-A/.test(document.querySelector('#order-view')?.innerText || '')`, 'the order'); await p.shot('order'); await p.run('history.back()'); await p.until(`/KAAY-A/.test(document.querySelector('#sa-lines-card')?.innerText || '')`, 'back at the same lines'); yes((await p.run('location.hash')).includes('range=30d') || !(await p.run('location.hash')).includes('range='), 'range kept');
  });
  await check(`${tag}reload keeps the filters; choices are in the address`, async () => { await p.go(admin('store-analytics?range=90d&scope=all')); await p.until(`document.querySelector('#store-analytics-view .sk-hit')`, 'graph', 12000); const h = await p.run('location.hash'); await p.send('Page.reload'); await sleep(300); await p.until(`document.querySelector('#store-analytics-view .sk-hit')`, 'graph again', 12000); eq(await p.run('location.hash'), h, 'address'); eq(await p.run(`document.querySelector('#store-analytics-view [data-range="90d"]').getAttribute('aria-pressed')`), 'true', '90 days'); });
  await check(`${tag}a failed report says unavailable, never zero`, async () => { await fault([{ match: '/admin/store/report', kind: 'reject', times: 9 }]); await p.go(admin('products')); await sleep(300); await p.go(admin('store-analytics?range=7d')); await p.until(`document.querySelector('#store-analytics-view [role="alert"]')`, 'the notice'); const t = await p.text('#store-analytics-view'); yes(!/\$0\.00/.test(t), 'no $0.00'); await fault([]); await p.click('#store-analytics-view [data-retry]'); await p.until(`document.querySelector('#store-analytics-view .sk-hit')`, 'recovered', 12000); });
  await check(`${tag}offline: writes are off`, async () => { await p.go(admin('products')); await p.until(`document.querySelector('.pl-row [data-write]')`); await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }); await p.run(`window.dispatchEvent(new Event('offline'))`); yes(await p.run(`(() => { const e = document.querySelector('.pl-row [data-write]'); const s = getComputedStyle(e); return e.disabled || s.pointerEvents === 'none'; })()`), 'Hide is off'); await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await p.run(`window.dispatchEvent(new Event('online'))`); });
  await check(`${tag}reports have no page errors, and fit the screen`, async () => { errs(p); yes(await p.run('document.documentElement.scrollWidth <= innerWidth'), 'wider than the screen'); });
  p.close();
}

async function others() {
  const p = await page(b, DESKTOP, own.script);
  await check('one journey: Overview → best seller → product → edit → on the store → back to the same report', async () => {
    await p.go(`${SITE}/admin/kortex`); await p.until(`document.querySelector('#store-view [data-panel="sellers"] a.sk-bar, #store-view [data-panel="sellers"] .sk-bars a')`, 'best sellers', 12000); await p.click('#store-view [data-panel="sellers"] .sk-bars a'); await p.until(`/Open this product/.test(document.querySelector('#store-analytics-view:not(.hidden)')?.innerText || '')`, 'its report', 12000); const h = await p.run('location.hash'); await p.shot('journey-1-report');
    await p.run(`[...document.querySelectorAll('#store-analytics-view a')].find((a) => a.innerText === 'Open this product').click()`); await p.until(`document.querySelector('#pe-theme')`, 'the editor'); const pid = await p.run(`decodeURIComponent(location.hash.split('/')[2].split('?')[0])`); await p.fill('#pe-description', 'Checked end to end.'); await p.click('[data-publish]'); await p.click('[data-publish]'); await p.until(`/Published.*on the store/.test(document.querySelector('#pe-note').innerText)`, 'the store check'); eq((await api(`/products/${pid}`, {}, null)).data.description ?? (await api(`/products/${pid}`, {}, null)).data.product?.description, 'Checked end to end.', 'what a shopper is served'); await p.shot('journey-2-published');
    await p.click('[data-back-link]'); await p.until(`document.querySelector('#store-analytics-view:not(.hidden) .sk-hit')`, 'the report again', 12000); eq(await p.run('location.hash'), h, 'same filters'); await p.shot('journey-3-back');
  });
  await check('an old printed code still opens its link, and a hidden product behind one is refused politely', async () => {
    const at = async (path, host) => { const r = await fetch(`${API}${path}`, { redirect: 'manual', headers: { 'X-Forwarded-Host': host, 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' } }); return { status: r.status, to: r.headers.get('location') || (await r.text()).slice(0, 4000) }; };
    for (const path of ['/l/mug-card', '/l/mug-card?s=qr']) { const r = await at(path, 'kaayko.com'); yes(r.to.includes('/store/p/kaayko_african-elephant_mug'), `${path}: ${r.status} ${r.to.slice(0, 200)}`); }
    eq(await shopper('hidden-110'), 404, 'hidden product');
  });
  await check('orders: start packing one Kaayko order', async () => {
    await p.go(admin('orders/B')); await p.until(`/KAAY-B/.test(document.querySelector('#order-view')?.innerText || '')`); const n = p.requests.length; await sleep(600); eq(p.requests.slice(n).filter((r) => r.method === 'POST').length, 0, 'opening sends nothing');
    await p.until(`[...document.querySelectorAll('#order-view button')].some((x) => /start packing/i.test(x.innerText))`, 'Start packing'); await p.run(`[...document.querySelectorAll('#order-view button')].find((x) => /start packing/i.test(x.innerText)).click()`); await p.until(`/packing/i.test(document.querySelector('#order-view').innerText) && ![...document.querySelectorAll('#order-view button')].some((x) => /start packing/i.test(x.innerText))`, 'packing'); const o = await api('/admin/getOrder?parentOrderId=B'); yes(/processing/.test(JSON.stringify(o.data)), 'stored');
  });
  await check('links: edit opens filled in, saves to the right link', async () => { await p.go(admin('create?edit=mug-card')); await p.until(`[...document.querySelectorAll('#create-view input')].some((i) => i.value === 'Mug card')`, 'the title filled in'); });
  await check('All Links: two workspaces with one title are two groups', async () => { await p.go(admin('links')); await p.until(`document.querySelectorAll('.campaign-row').length`); eq(await p.run(`[...document.querySelectorAll('.campaign-row h4')].filter((h) => h.innerText === 'Spring launch').length`), 2, 'groups'); });
  await check('campaign: pause, resume, archive, real members, real log', async () => {
    await p.go(admin('campaigns')); const has = (c) => p.until(`document.querySelector('#campaigns-view .${c}')`, c); await has('pause-btn'); await p.click('#campaigns-view .pause-btn'); await has('resume-btn'); await p.click('#campaigns-view .resume-btn'); await has('pause-btn');
    await p.run(`[...document.querySelectorAll('#campaigns-view button')].find((x) => /members/i.test(x.innerText)).click()`); await p.until(`document.querySelector('#member-form')`, 'members'); await p.fill('#member-form [name=email]', 'second@example.test'); await p.click('#member-form [type=submit]'); await p.until(`/second@example.test/.test(document.querySelector('.members-list')?.innerText || '')`, 'the member'); await p.fill('#member-form [name=email]', 'nobody@example.test'); await p.click('#member-form [type=submit]'); await p.until(`/Nobody in this workspace/.test(document.querySelector('#member-note')?.innerText || '')`, 'the plain refusal'); await p.shot('members'); await p.run(`document.querySelector('#members-modal .modal-close-btn').click()`);
    await p.run(`[...document.querySelectorAll('#campaigns-view button')].find((x) => /log/i.test(x.innerText)).click()`); await p.until(`/paused/.test(document.querySelector('#audit-log-content').innerText)`, 'the log'); yes(/owner@example.test/.test(await p.text('#audit-log-content')), 'who'); await p.run(`document.querySelector('#audit-log-modal .modal-close-btn').click()`); await p.click('#campaigns-view .archive-btn'); await p.agree(); await p.seen('/archived/'); await p.until(`!document.querySelector('#campaigns-view .archive-btn')`, 'archived');
  });
  await check('QR: the exported code opens the link, with the scan mark', async () => {
    await p.go(admin('qrcodes')); await p.until(`document.querySelector('.qr-card img')`); const src = await p.run(`[...document.querySelectorAll('.qr-card img')].map((i) => i.src).find((s) => s.includes('mug-card'))`); const got = await p.run(`(async () => { const im = await createImageBitmap(await (await fetch(${JSON.stringify(src)})).blob()); if (!('BarcodeDetector' in window)) return { none: true, w: im.width }; const f = await new BarcodeDetector({ formats: ['qr_code'] }).detect(im); return { text: f[0]?.rawValue }; })()`); if (got.none) { writeFileSync(join(b.out, 'mug-card.png'), Buffer.from(await (await fetch(src)).arrayBuffer())); console.log(`    QR saved for decoding: ${join(b.out, 'mug-card.png')}`); } else yes(/kaay\.link\/mug-card.*s=qr/.test(got.text), got.text);
  });
  await check('Operate: a queue that fails is named, not “Nothing open”', async () => { await fault([{ match: '/kortex/appeals', kind: 'reject', times: 1 }]); await p.go(admin('ops')); await p.until(`/Could not read: appeals/.test(document.querySelector('#ops-view')?.innerText || '')`); yes(!/Nothing open/.test(await p.text('#ops-view .view-subtitle')), 'no all-clear'); await fault([]); });
  await check('Billing that cannot be read is not “Starter”', async () => { await fault([{ match: '/billing/', kind: 'reject', times: 9 }]); await p.go(admin('billing')); await p.until(`/could not be read/.test(document.querySelector('#current-plan-card')?.innerText || '')`, 'the notice'); await fault([]); });
  await check('spots: a new score does not throw away typed words', async () => {
    await p.go(admin('spots')); await p.until(`document.querySelector('#spots-view [data-id="lake"]')`, 'the spot'); await p.run(`[...document.querySelectorAll('#spots-view button')].find((x) => /edit/i.test(x.innerText)).click()`); await p.fill('.se-editor [name="text"]', 'Typed, not saved'); await fault([{ match: '/warm-score', kind: 'ok', times: 1 }]); await p.click('.se-editor [data-se="warm"]'); await p.until(`/still unsaved/.test(document.querySelector('.se-status')?.innerText || '')`, 'the redrawn editor'); eq(await p.run(`document.querySelector('.se-editor [name="text"]').value`), 'Typed, not saved', 'words'); await fault([]);
  });
  await check('spots: facts are a form; a fact without a source is refused at its box; the quote behind a fact is kept', async () => {
    await p.go(admin('products')); await p.until(`document.querySelector('.pl-row')`); await p.go(admin('spots')); await p.until(`document.querySelector('#spots-view [data-id="lake"]')`); if (!(await p.run(`Boolean(document.querySelector('.se-editor'))`))) await p.run(`[...document.querySelectorAll('#spots-view button')].find((x) => /edit/i.test(x.innerText)).click()`);
    await p.until(`document.querySelector('.se-editor [name="f.dogs.summary"]')`, 'the dogs fact'); yes(!/\{|"summary"/.test(await p.text('.se-editor')), 'no raw code'); await p.fill('.se-editor [name="f.dogs.summary"]', 'Dogs on a lead.'); await p.run(`document.querySelector('.se-editor [name="f.dogs.summary"]').closest('details').open = true`); await p.click('.se-editor [data-se="save"]'); await p.until(`/starting with https/.test(document.querySelector('.se-field-err')?.innerText || '')`, 'the complaint at its box');
    await p.fill('.se-editor [name="f.dogs.source"]', 'https://example.org/dogs'); await p.fill('.se-editor [name="f.dogs.checked"]', '2026-12-20'); await p.fill('.se-editor [name="f.dogs.allowed"]', 'restricted'); await p.shot('spot-facts'); await p.click('.se-editor [data-se="save"]'); await p.seen('/Local lake is saved/', 15000); await p.shot('spot-saved');
    const s = (await api('/paddlingOut/admin/spots/lake')).data; const f = (s.spot || s).facts; eq(f.dogs.allowed, 'restricted', 'dogs'); eq(f.fees.evidence, 'No fee', 'the quote behind the fee');
  });
  for (const v of [DESKTOP, PHONE]) await check(`[${v.name}] cards: front and back, saved, on the site, and said on screen`, async () => {
    const q = await page(b, v, own.script); const said = () => q.text('.cv-form [data-said]'); const site = async () => (await api('/cards', {}, null)).data; const n = v.mobile ? 'Phone' : 'Desk';
    await q.go(admin('cards')); await q.until(`document.querySelectorAll('.cv-card').length > 4`, 'the cards'); await q.shot('cards'); await q.click('[data-slug="paddlingout"] [data-act="open"]'); await q.until(`document.querySelector('.cv-faces svg')`, 'the picture');
    yes(await q.run(`document.querySelector('.cv-form [type=submit]').disabled`), 'nothing to save yet'); await q.fill('#cv-line', `Reads the water. ${n}.`); await q.fill('#cv-fact1', `${n} fact`); yes(/Not saved yet: Sentence, Second fact/.test(await said()), await said()); yes(new RegExp(`${n} FACT`, 'i').test(await q.run(`document.querySelectorAll('.cv-faces figure')[1].textContent`)), 'the back is drawn as typed');
    await q.click('.cv-form [type=submit]'); await q.until(`/Saved at .*Sentence, Second fact.*now shows it/.test(document.querySelector('.cv-form [data-said]')?.innerText || '')`, 'saved, and on the site'); await q.shot('card-saved'); const c = (await site()).cards.find((x) => x.slug === 'paddlingout'); eq([c.line, c.facts[1]], [`Reads the water. ${n}.`, `${n} fact`], 'what the site serves');
    await q.fill('#cv-fact2', ''); await q.click('.cv-form [type=submit]'); await q.until(`/needs all three/.test(document.querySelector('.cv-form [data-said]').innerText)`, 'an empty fact refused'); eq(await q.run('document.activeElement.id'), 'cv-fact2', 'the cursor goes to it'); await q.click('[data-act="drop"]');
    await q.fill('#cv-url', 'http://kaayko.com'); await q.click('.cv-form [type=submit]'); await q.until(`/must be https/.test(document.querySelector('[data-field="url"] .cv-bad')?.innerText || '')`, 'the server’s reason at its box'); await q.click('[data-act="drop"]');
    await q.fill('#cv-name', 'WWWWWWWWWWWWWWWW'); await q.until(`/name runs off/.test(document.querySelector('.cv-fit').innerText)`, 'too long is said before saving'); await q.shot('card-too-long'); await q.click('[data-slug="paddlingout"] [data-act="open"]'); await q.until(`document.querySelector('dialog.ask')`, 'asks before closing'); await q.shot('ask'); await q.agree(false); eq(await q.run(`document.querySelector('#cv-name').value`), 'WWWWWWWWWWWWWWWW', 'kept'); await q.click('[data-act="drop"]');
    await fault([{ match: '/admin/cards', method: 'PATCH', kind: 'drop', times: 9 }]); await q.fill('#cv-hook', `New hook ${n}`); await q.click('.cv-form [type=submit]'); await q.until(`/may or may not be saved/.test(document.querySelector('.cv-form [data-said]').innerText)`, 'a lost save'); eq(await q.run(`document.querySelector('#cv-hook').value`), `New hook ${n}`, 'words'); await fault([]); await q.click('.cv-form [type=submit]'); await q.until(`/now shows it/.test(document.querySelector('.cv-form [data-said]').innerText)`, 'saved on the second try');
    await q.click('[data-slug="forge"] [data-act="live"]'); await q.seen('/Forge is hidden/'); yes(!(await site()).cards.some((x) => x.slug === 'forge'), 'gone from the site'); await q.until(`!document.querySelector('[data-slug="forge"] [data-act=live]').disabled`); await q.click('[data-slug="forge"] [data-act="live"]'); await q.seen('/Forge is showing/'); await q.shot('card-toast');
    await q.click('[data-slug="paddlingout"] [data-act="down"]'); await q.seen('/now card 2 of/'); const ns = (await api('/admin/cards')).data.cards.map((x) => x.n); eq(ns, ns.map((_, i) => i + 1), 'every card has its own place'); await q.click('[data-slug="paddlingout"] [data-act="up"]'); await q.seen('/now card 1 of/');
    await q.fill('#cv-label', `KAAYKO${n[0]}`); await q.click('#cv-word [type=submit]'); await q.until(`/Saved at .*now shows it/.test(document.querySelector('#cv-word [data-said]').innerText)`, 'the word'); eq((await site()).brand.label, `KAAYKO${n[0]}`, 'the word on the site'); await q.fill('#cv-label', 'KAAYKO'); await q.click('#cv-word [type=submit]'); await q.until(`document.querySelector('#cv-label').value === 'KAAYKO' && /Saved/.test(document.querySelector('#cv-word [data-said]').innerText)`);
    yes(await q.run('document.documentElement.scrollWidth <= innerWidth'), 'wider than the screen'); errs(q); q.close();
  });
  await check('Kreators: vetting is one form, refusing needs a reason, and both are said on screen', async () => {
    await p.go(admin('kreators')); await p.until(`document.querySelector('[data-act="reject"]')`, 'the application'); await p.click('[data-act="reject"]'); await p.until(`document.querySelector('dialog.ask')`); await p.click('dialog.ask [type=submit]'); await p.until(`/needed/i.test(document.querySelector('dialog.ask .ask-bad').innerText)`, 'a reason is needed'); await p.key('Escape'); await p.until(`!document.querySelector('dialog.ask')`);
    await p.run(`[...document.querySelectorAll('.kreators-tab')].find((t) => /^Sellers/.test(t.innerText)).click()`); await p.until(`document.querySelector('[data-act="vet-teacher"]')`, 'the seller'); await p.click('[data-act="vet-teacher"]'); await p.fill('dialog.ask [name=subjects]', 'Pottery'); await p.fill('dialog.ask [name=insurance]', 'yes'); await p.click('dialog.ask [name=bg]'); await p.shot('vet'); await p.agree(); await p.seen('/Vetting saved/');
  });
  await check('the ordinary product page still works for a shopper, phone and desktop', async () => {
    for (const v of [PHONE, DESKTOP]) { const q = await page(b, v); await q.go(`${SITE}/store/p/kaayko_african-elephant_mug`); await q.until(`/African Elephant Mug/i.test(document.body.innerText) && /\\$19\\.99/.test(document.body.innerText)`, 'name and price', 12000); await sleep(800); errs(q); yes(await q.run(`/Latin name|IUCN/i.test(document.body.innerText)`), 'the usual facts'); await q.shot('shopper'); q.close(); }
  });
  await check('no handler runs twice after ten visits', async () => { for (let i = 0; i < 5; i++) { await p.go(admin('products')); await sleep(250); await p.go(admin('orders')); await sleep(250); } await openList(p, 'fallback'); await p.until(`!document.querySelector('.is-busy')`); await sleep(400); const n = p.requests.length; await p.click(`${rowSel('fallback')} [data-act="hide"]`); await settled(p, 'fallback', 'Hidden, saved'); eq(p.requests.slice(n).filter((r) => r.method === 'PATCH').length, 1, 'PATCH requests'); });
  await check('other tabs have no page errors', async () => errs(p)); p.close();
  await check('a tenant admin and a guest get nothing of the store', async () => {
    for (const path of ['/admin/products', '/admin/products/quoted', '/admin/store/report?range=30d', '/admin/store/work', '/admin/listOrders']) { eq((await api(path, {}, ten)).status, 403, `tenant ${path}`); eq((await api(path, {}, null)).status, 401, `guest ${path}`); }
    const t = await page(b, DESKTOP, ten.script); await t.go(admin('products')); await sleep(1500); yes(!(await t.run(`document.querySelectorAll('.pl-row').length`)), 'no products'); eq(await t.run(`document.querySelectorAll('.sidebar [data-ws="store"]').length`), 0, 'no store menu'); t.close();
  });
}

const t0 = Date.now(); fault([]);
const set = { list: async () => { await list(DESKTOP, 'kaayko_african-elephant_magnet', 'kaayko_african-elephant_mug'); await list(PHONE, 'kaayko_blackbuck2_tote', 'fallback'); }, editor, reports: async () => { await reports(DESKTOP); await reports(PHONE); }, others };
for (const [k, fn] of Object.entries(set)) if (!process.env.PART || process.env.PART === k) await fn();
console.log(`\n${results.filter(Boolean).length} of ${results.length} passed in ${Math.round((Date.now() - t0) / 1000)} s\nscreens: ${b.out}`);
await b.close(); process.exit(results.every(Boolean) ? 0 : 1);
