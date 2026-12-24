/** Every admin page, phone and desktop: draws something, throws nothing, never wider than the screen. */
import { chrome, page, session, OWNER, PHONE, DESKTOP, sleep } from './browser.mjs';
const SITE = process.env.SITE || 'http://127.0.0.1:8790';
const VIEWS = ['store', 'products', 'orders', 'store-analytics', 'products/kaayko_african-elephant_mug', 'orders/A', 'dashboard', 'create', 'links', 'links/mug-card', 'campaigns', 'qrcodes', 'analytics', 'billing', 'ops', 'cards', 'kreators', 'submissions', 'spots', 'facts', 'accuracy', 'tenant-onboarding'];
const b = await chrome(); const s = await session('owner', OWNER); let bad = 0;
await Promise.all([DESKTOP, PHONE].map(async (view) => {
  const p = await page(b, view, s.script);
  for (const v of VIEWS) {
    p.errors.length = 0; const from = p.requests.length;
    await p.go(`${SITE}/admin/kortex#/${v}`); await sleep(1500);
    const r = await p.run(`(() => { const v = document.querySelector('.view:not(.hidden)'); const small = [...(v?.querySelectorAll('button, a.sk-btn, select') || [])].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 40).length; return { id: v?.id, chars: (v?.innerText || '').trim().length, wide: document.documentElement.scrollWidth - innerWidth, small, at: location.pathname + location.hash, stuck: /Loading|Reading the/.test(v?.innerText || '') }; })()`);
    const fails = p.requests.slice(from).filter((x) => x.status >= 400 && x.url.includes('127.0.0.1')).map((x) => `${x.status} ${x.method} ${x.url.replace(/^.*?:\d+(\/kaaykostore\/us-central1\/api)?/, '')}`);
    const wrong = !r.id || r.chars < 30 || r.wide > 1 || p.errors.length || fails.length || r.stuck; if (wrong) bad++;
    console.log(`${wrong ? '✗' : '✓'} ${view.name.padEnd(7)} ${v.padEnd(40)} ${r.id} chars=${r.chars} wide=${r.wide} small=${r.small}${r.stuck ? ' STUCK' : ''}${fails.length ? `\n     ${[...new Set(fails)].join('\n     ')}` : ''}${p.errors.length ? `\n     ${[...new Set(p.errors)].slice(0, 4).join('\n     ')}` : ''}`);
    await p.shot(v.replace(/\W/g, '_'));
  }
  p.close();
}));
console.log(`screens: ${b.out}`); await b.close(); process.exit(bad ? 1 : 0);
