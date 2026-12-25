/** Business inquiries, end to end on the private copy: sent by the public form's request, read and answered in Operate; and Billing sells nothing by itself.
 *  SCRIPT=inquiries.mjs sh scripts/admin-check/run.sh */
import { chrome, page, session, OWNER, TENANT, PHONE, DESKTOP } from './browser.mjs';
const SITE = 'http://127.0.0.1:8790', API = 'http://127.0.0.1:5001/kaaykostore/us-central1/api';
const b = await chrome(); const [own, second, ten] = await Promise.all([session('owner', OWNER), session('second', { ...OWNER, role: 'admin' }), session('tenant', TENANT)]);
const call = async (path, o = {}, who) => { const r = await fetch(API + path, { ...o, headers: { 'Content-Type': 'application/json', Origin: SITE, 'User-Agent': 'Mozilla/5.0 Chrome/159.0', ...(who ? { Authorization: `Bearer ${who.token}` } : {}) }, body: o.body && JSON.stringify(o.body) }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
let bad = 0; const yes = (v, what) => { if (!v) throw new Error(what); };
const check = async (name, fn) => { try { await fn(); console.log(`✓ ${name}`); } catch (e) { bad++; console.log(`✗ ${name}\n    ${e.message}`); } };
const send = (organization, useCase, requestId = crypto.randomUUID()) => call('/kortex/tenants/register', { method: 'POST', body: { name: 'Sam Lee', email: 'sam@example.test', organization, useCase, intent: 'business_inquiry', entryPoint: 'history', requestId } });

await check('two requests from one address are both kept; the same one sent twice is one', async () => {
  const id = crypto.randomUUID(); for (const r of [await send('Harbor Cafe', 'Longer history', id), await send('Harbor Cafe', 'Longer history', id), await send('Quarry Print', 'Teams')]) yes(r.status === 200 && r.data.success, JSON.stringify(r));
  const q = await call('/kortex/ops/inquiries?status=pending', {}, own); yes(q.data.total === 2, `${q.status} ${JSON.stringify(q.data).slice(0, 300)}`);
});
await check('only the owner can read them', async () => { for (const who of [second, ten, null]) { const r = await call('/kortex/ops/inquiries', {}, who); yes(r.status === 401 || r.status === 403, String(r.status)); } });
await check('the owner answers, closes and deletes', async () => {
  const p = await page(b, DESKTOP, own.script), card = '[data-card="inquiries"]', row = (n) => `[...document.querySelectorAll('${card} .ops-row')].find((r) => r.innerText.includes('${n}'))`;
  const press = async (name, act) => { const id = await p.until(`${row(name)}?.querySelector('[data-act="${act}"]')?.dataset.id`, `${name} ${act}`); await p.click(`${card} [data-act="${act}"][data-id="${id}"]`); };
  await p.go(`${SITE}/admin/kortex#/ops`); await p.until(row('Harbor Cafe'), 'the request'); yes(!/sam@/.test(await p.text(card)), 'the email shows before it is asked for');
  await press('Harbor Cafe', 'inq-show'); await p.until(`/Sam Lee.*sam@example.test/.test(document.querySelector('${card}').innerText)`, 'contact'); await p.shot('inquiries', true);
  await press('Harbor Cafe', 'inq-contacted'); await p.fill('dialog.ask textarea', 'Sent a quote'); await p.agree(); await p.seen('/moved to Answered/'); await p.until(`!${row('Harbor Cafe')}`, 'gone from Waiting');
  await p.click(`${card} [data-act="inq-tab"][data-id="contacted"]`); await p.until(`${row('Harbor Cafe')}?.innerText.includes('Sent a quote')`, 'the note'); await press('Harbor Cafe', 'inq-close'); await p.shot('inquiry-close'); await p.agree(); await p.seen('/closed/');
  await p.click(`${card} [data-act="inq-tab"][data-id="closed"]`); await p.until(row('Harbor Cafe'), 'closed'); await press('Harbor Cafe', 'inq-delete'); await p.agree(); await p.seen('/deleted/');
  yes((await call('/kortex/ops/inquiries?status=closed', {}, own)).data.total === 0, 'still stored'); yes(!p.dialogs.length && !p.errors.length, [...p.dialogs, ...p.errors].join(' | ')); p.close();
  const f = await page(b, PHONE, own.script); await f.go(`${SITE}/admin/kortex#/ops`); await f.until(`document.querySelector('${card} .ops-row')`); yes(await f.run('document.documentElement.scrollWidth <= innerWidth'), 'wider than the phone'); await f.shot('inquiries', true); f.close();
});
await check('Billing: every way up is Contact us, and the server refuses a checkout', async () => {
  const p = await page(b, DESKTOP, ten.script); await p.go(`${SITE}/admin/kortex#/billing`); await p.until(`document.querySelector('.plan-btn[data-plan="pro"]')?.innerText.trim() === 'Contact us'`, 'Contact us'); await p.until(`!/loading/i.test(document.querySelector('#plan-name')?.innerText || '')`);
  yes(!/upgrade/i.test(await p.text('#billing-view')), 'still says upgrade'); await p.run(`window.open = (u) => { window.__went = u; }`); await p.click('.plan-btn[data-plan="pro"]'); yes(await p.run('window.__went') === 'https://kaay.link/?from=billing#connect', await p.run('String(window.__went)')); await p.shot('billing', true); p.close();
  const r = await call('/billing/create-checkout', { method: 'POST', body: { planId: 'pro' } }, ten); yes(r.status === 403 && r.data.code === 'CONTACT_REQUIRED', JSON.stringify(r));
});
console.log(`screens: ${b.out}`); await b.close(); process.exit(bad ? 1 : 0);
