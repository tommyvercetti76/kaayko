/** How long until each page is usable, and what it costs to get there. Median of 3, cold (empty cache) and warm. */
import { chrome, page, session, OWNER, PHONE, DESKTOP, sleep } from './browser.mjs';
const b = await chrome(); const s = await session('owner', OWNER);
const READY = { products: `document.querySelectorAll('#products-view:not(.hidden) .pl-row, #products-view:not(.hidden) .prod-row, #products-view:not(.hidden) [data-id]').length`, store: `document.querySelector('#store-view .sk-sums')`, create: `document.querySelector('#create-view input[type=text], #create-view input:not([type=hidden])')?.getClientRects().length`, dashboard: `(document.querySelector('#dashboard-view:not(.hidden)')?.innerText || '').length > 200` };
for (const view of [DESKTOP, PHONE]) for (const v of (process.env.PAGES || 'store,products,create').split(',')) {
  const runs = { cold: [], warm: [] };
  for (let i = 0; i < 3; i++) for (const mode of ['cold', 'warm']) {
    const p = await page(b, view, s.script); if (mode === 'cold') await p.send('Network.clearBrowserCache'); if (view.mobile) await p.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t = Date.now(); await p.send('Page.navigate', { url: `http://127.0.0.1:8790/admin/kortex#/${v}` }); await p.until(READY[v], v, 20000); const ms = Date.now() - t; await sleep(900);
    const own = p.requests.filter((r) => r.url.startsWith('http://127.0.0.1')); const pages = own.filter((r) => r.url.includes(':8790')); const api = own.filter((r) => r.url.includes(':5001') && r.method !== 'OPTIONS');
    runs[mode].push({ ms, files: pages.length, kb: Math.round(pages.reduce((n, r) => n + r.bytes, 0) / 1024), api: api.length, apiKb: Math.round(api.reduce((n, r) => n + r.bytes, 0) / 1024), nodes: await p.run('document.querySelectorAll("*").length') }); p.close();
  }
  for (const mode of ['cold', 'warm']) { const m = runs[mode].sort((x, y) => x.ms - y.ms)[1]; console.log(`${view.name.padEnd(8)}${v.padEnd(10)}${mode}  ${String(m.ms).padStart(5)} ms  ${String(m.files).padStart(3)} files ${String(m.kb).padStart(5)} KB  ${m.api} API calls ${String(m.apiKb).padStart(5)} KB  ${m.nodes} elements`); }
}
await b.close();
