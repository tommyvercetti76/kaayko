#!/usr/bin/env node
/**
 * A private copy of Kaayko on this computer, for proving the admin end to end:
 * the real Express app (every middleware) and the real pages, over the Firebase
 * emulators. Nothing here can reach production data: the project is "demo-kaayko",
 * which Firebase refuses to connect to anything live, and no secret is loaded.
 *
 *   node scripts/admin-check/stack.cjs            121 products
 *   SIZE=1000 node scripts/admin-check/stack.cjs  1,000
 *
 * The catalogue starts from the public product list (what any shopper can read), so
 * photos and shapes are real. People, orders and hidden products are made up here.
 */
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { spawn } = require('child_process');

const SITE = path.resolve(process.env.SITE_DIR || path.join(__dirname, '..', '..', 'src'));      // SITE_DIR: another version of the pages, to compare
const API_DIR = process.env.KAAYKO_API || path.join(__dirname, '..', '..', '..', 'kaayko-api');
const FN = path.join(API_DIR, 'functions');
const PORT = Number(process.env.PORT || 8790); const API_PORT = 5001; const SIZE = Number(process.env.SIZE || 121);
const PROJECT = 'demo-kaayko';
Object.assign(process.env, {
  GCLOUD_PROJECT: PROJECT, GOOGLE_CLOUD_PROJECT: PROJECT, FIREBASE_CONFIG: JSON.stringify({ projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` }),
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8081', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199', STORAGE_EMULATOR_HOST: 'http://127.0.0.1:9199', FUNCTIONS_EMULATOR: 'true'
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PASS = 'local-only-pass';               // exists only in the emulator started below

let emu;
async function emulators() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaayko-stack-'));      // the CLI writes its logs where it runs
  const conf = JSON.parse(fs.readFileSync(path.join(API_DIR, 'firebase.json'), 'utf8'));
  for (const f of ['firestore.rules', 'firestore.indexes.json', 'storage.rules']) fs.copyFileSync(path.join(API_DIR, f), path.join(dir, f));
  const { functions, ui, ...rest } = conf.emulators;
  fs.writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ firestore: conf.firestore, storage: conf.storage, emulators: { ...rest, ui: { enabled: false } } }));
  emu = spawn('firebase', ['emulators:start', '--only', 'firestore,auth,storage', '--project', PROJECT], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; emu.stdout.on('data', (b) => { out += b; }); emu.stderr.on('data', (b) => { out += b; });
  for (let i = 0; i < 240; i++) { if (/All emulators ready/.test(out)) return; if (emu.exitCode !== null) break; await sleep(250); }
  throw new Error(`The emulators did not start:\n${out.slice(-1500)}`);
}

async function seed(admin) {
  const db = admin.firestore(); const T = (daysAgo, h = 16) => { const d = new Date(Date.now() - daysAgo * 864e5); d.setUTCHours(h, 0, 0, 0); return admin.firestore.Timestamp.fromDate(d > new Date() ? new Date(Date.now() - 36e5) : d); };
  const people = { owner: { scope: 'platform', role: 'super-admin', tenantId: 'kaayko-default' }, second: { scope: 'platform', role: 'admin', tenantId: 'kaayko-default' }, tenant: { scope: 'tenant', role: 'admin', tenantId: 'g_local01', tenantIds: ['g_local01'] } };
  for (const [uid, p] of Object.entries(people)) {
    await admin.auth().createUser({ uid, email: `${uid}@example.test`, password: PASS, emailVerified: true });
    await db.doc(`admin_users/${uid}`).set({ uid, email: `${uid}@example.test`, displayName: uid, enabled: true, permissions: ['*'], ...p });
  }
  const pub = await (await fetch('https://api-vwcc5j4qda-uc.a.run.app/products')).json();
  const live = (Array.isArray(pub) ? pub : pub.products).filter((p) => !p.storeSlug);
  const w = db.bulkWriter(); const doc = ({ id, rating, storeName, storeSlug, storeBio, byMaker, sellerTeam, kidsCuts, ...p }) => ({ ...p, colorOptions: p.colorOptions || null, createdAt: T(60), updatedAt: T(3) });
  const mug = live.find((p) => p.productType === 'mug'); const magnet = live.find((p) => p.productType === 'magnet'); const tote = live.find((p) => p.productType === 'tote'); const shirt = live.find((p) => p.colorOptions?.length > 1);
  live.forEach((p) => w.set(db.doc(`kaaykoproducts/${p.id}`), doc(p)));
  const odd = [
    ['quoted', { title: `Rohan's "Big" Mug & <b>Tray</b>` }], ['twin-a', { title: 'Twin' }], ['twin-b', { title: 'Twin' }],
    ['fallback', { title: 'No price of its own', actualPrice: null }], ['broken', { title: 'Broken photo', imgSrc: ['https://127.0.0.1:1/gone.webp'], previewSrc: [] }]
  ];
  odd.forEach(([id, x]) => w.set(db.doc(`kaaykoproducts/${id}`), { ...doc(mug), productID: id, storyCopy: '', fileRows: [], ...x }));
  for (let i = live.length + odd.length; i < SIZE; i++) w.set(db.doc(`kaaykoproducts/hidden-${i}`), { ...doc(live[i % live.length]), productID: `hidden-${i}`, title: `Hidden piece ${i}`, isAvailable: false });

  const mk = (id, o, lines) => {
    const paidAt = T(o.ago); const { ago, status = 'pending', ...rest } = o;
    w.set(db.doc(`payment_intents/${id}`), { paidAt, createdAt: paidAt, currency: 'usd', livemode: true, paymentStatus: 'succeeded', status: 'succeeded', taxCents: 0, refundedCents: 0, orderNumber: `KAAY-${id}`, itemCount: lines.length, customerEmail: `buyer-${id.toLowerCase()}@example.test`, shippingAddress: { name: 'Test Buyer', line1: '1 Test St', city: 'Dallas', state: 'TX', postal_code: '75201', country: 'US' }, ...rest });
    lines.forEach((l, i) => w.set(db.doc(`orders/${id}_item${i + 1}`), { orderId: `${id}_item${i + 1}`, parentOrderId: id, orderNumber: `KAAY-${id}`, itemIndex: i + 1, quantity: 1, discountShareCents: 0, refundedCents: 0, kreatorId: null, productType: 'mug', orderStatus: status, fulfillmentStatus: status, paymentStatus: 'paid', createdAt: paidAt, paidAt, currency: 'usd', customerEmail: `buyer-${id.toLowerCase()}@example.test`, productImage: mug.imgSrc[0], ...l }));
  };
  // The brief's fixture, product for product. See tests in kaayko-api/__tests__/store-reports.test.js.
  mk('A', { ago: 10, totalCents: 6804, taxCents: 504, refundedCents: 900 }, [
    { productId: shirt.id, productTitle: shirt.title, productType: 'tshirt', quantity: 2, lineTotalCents: 5000, discountShareCents: 500, refundedCents: 900, size: 'M', gender: 'Unisex', color: shirt.colorOptions[0].name },
    { productId: 'seller-mug', productTitle: 'Seller mug', lineTotalCents: 2000, discountShareCents: 200, kreatorId: 'seller', storeName: 'Clay' }]);
  mk('B', { ago: 4, totalCents: 3000 }, [{ productId: tote.id, productTitle: tote.title, productType: 'tote', lineTotalCents: 3000 }]);
  mk('C', { ago: 2, totalCents: 0, source: 'mapmaker_pick' }, [{ productId: shirt.id, productTitle: shirt.title, productType: 'tshirt', source: 'mapmaker_pick', lineTotalCents: 2499, discountShareCents: 2499 }]);
  // Older than the last 30 days, so it is the comparison period and never this one.
  for (let i = 0; i < 70; i++) mk(`OLD${i}`, { ago: 40 + (i % 15), totalCents: 2500, status: 'delivered' }, [{ productId: magnet.id, productTitle: magnet.title, productType: 'magnet', lineTotalCents: 2500 }]);

  const link = (code, o = {}) => w.set(db.doc(`short_links/${code}`), { code, codeLower: code, enabled: true, status: 'active', tenantId: 'kaayko-default', title: code, clickCount: 0, shortUrl: `https://kaay.link/${code}`, destinations: { web: `https://kaayko.com/store/p/${mug.id}` }, createdAt: T(20), updatedAt: T(20), createdBy: 'owner', ...o });
  link('mug-card', { title: 'Mug card', clickCount: 12 }); link('hidden-piece', { title: 'Hidden piece link', destinations: { web: 'https://kaayko.com/store/p/hidden-110' } });
  link('shared-one', { title: 'Spring launch' }); link('shared-two', { title: 'Spring launch', tenantId: 'g_local01', tenantName: 'Local tenant' });
  w.set(db.doc('tenants/g_local01'), { id: 'g_local01', name: 'Local tenant', enabled: true });
  w.set(db.doc('campaigns/camp1'), { campaignId: 'camp1', tenantId: 'kaayko-default', name: 'Local campaign', slug: 'local', type: 'marketing', status: 'active', createdAt: T(9), updatedAt: T(9), createdBy: 'owner' });
  w.set(db.doc('paddlingSpots/lake'), { lakeName: 'Local lake', title: 'Local lake', text: 'Saved words', location: { latitude: 32.8, longitude: -96.8 }, waterType: 'reservoir', city: 'Dallas', region: 'Texas', country: 'United States', parkingAvl: 'Y', restroomsAvl: 'Y', imgSrc: [], isPublic: true, facts: { fees: { summary: 'Free to park and launch.', source: 'https://example.org/fees', official: true, evidence: 'No fee', checked: '2026-10-01', free: true }, hazards: [] } });
  // The cards anyone can read on the site, plus one hidden one. Two share a place, as they once did.
  const deck = await (await fetch('https://api-vwcc5j4qda-uc.a.run.app/cards')).json();
  deck.cards.forEach(({ slug, updatedAt, ...c }) => w.set(db.doc(`kaaykocards/${slug}`), c));
  w.set(db.doc('kaaykocards/stories'), { ...deck.cards[0], n: 2, name: 'Stories', hook: 'The lake was the easy part.', art: 'stories', accent: '#5B3A8C', url: 'https://kaayko.com/stories', host: 'kaayko.com/stories', live: false });
  w.set(db.doc('kaaykosettings/cards'), deck.brand);
  w.set(db.doc('kreator_applications/app1'), { status: 'pending', email: 'maker@example.test', firstName: 'Asha', lastName: 'Rao', businessName: 'Clay and Co', brandName: 'Clay and Co', submittedAt: new Date(), createdAt: new Date() });
  w.set(db.doc('kreators/k1'), { uid: 'k1', status: 'active', deletedAt: null, email: 'teach@example.test', businessName: 'Paper Boat', brandName: 'Paper Boat', firstName: 'Mina', lastName: 'Das', storeSlug: 'paper-boat', createdAt: new Date() });
  await w.close();
  return { mug: mug.id, magnet: magnet.id, tote: tote.id, shirt: shirt.id, live: live.length };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const faults = [];                             // {match, method, kind: 'reject'|'drop'|'after'|'slow', times}
function serve(handler) {
  const api = http.createServer((req, res) => {
    const at = req.url.replace(/^\/kaaykostore\/us-central1\/api/, '') || '/';
    const fault = req.method !== 'OPTIONS' && faults.find((f) => f.times > 0 && at.includes(f.match) && (!f.method || f.method === req.method));
    if (fault) fault.times--;
    if (fault?.kind === 'drop') { req.socket.destroy(); return; }              // never reached the server
    if (fault?.kind === 'ok') { res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': req.headers.origin || '*' }); res.end('{"success":true}'); return; }      // stands in for a service this copy does not have (weather)
    if (fault?.kind === 'reject') { res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': req.headers.origin || '*' }); res.end('{"success":false,"error":"Test refusal","code":"SERVER_ERROR"}'); return; }
    req.url = at; req.originalUrl = at;
    if (/^\/(qr|l)\//.test(at)) req.headers.host = 'kaayko.com';                                // campaign addresses fail closed on a host nobody owns
    if (fault?.kind === 'after') res.end = () => { req.socket.destroy(); return res; };        // saved, answer lost
    const go = () => handler(req, res);
    if (!/json/.test(req.headers['content-type'] || '') && !/multipart/.test(req.headers['content-type'] || '')) { setTimeout(go, fault?.kind === 'slow' ? 2500 : 0); return; }
    // Firebase hands the function a request whose body is already read, with the bytes in rawBody.
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      req.rawBody = Buffer.concat(chunks);
      if (/json/.test(req.headers['content-type'])) { try { req.body = req.rawBody.length ? JSON.parse(req.rawBody) : {}; } catch (_) { res.writeHead(400); res.end(); return; } req._body = true; }
      setTimeout(go, fault?.kind === 'slow' ? 2500 : 0);
    });
  });
  const site = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/__fault') { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { faults.length = 0; faults.push(...JSON.parse(b || '[]')); res.end('ok'); }); return; }
    if (u.pathname.startsWith('/api/')) { const p = http.request({ port: API_PORT, host: '127.0.0.1', path: req.url.slice(4), method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }); p.on('error', () => res.destroy()); req.pipe(p); return; }
    const alias = { '/admin/kortex': '/admin/kortex.html', '/kortex/signin': '/kortex-signin.html', '/': '/index.html' }[u.pathname] || (/^\/store\/p\//.test(u.pathname) ? '/product.html' : u.pathname);
    const file = [alias, `${alias}.html`, path.join(alias, 'index.html')].map((x) => path.join(SITE, x)).find((x) => x.startsWith(SITE) && fs.existsSync(x) && fs.statSync(x).isFile());
    if (!file) { res.writeHead(404); res.end('not found'); return; }
    let body = fs.readFileSync(file); const ext = path.extname(file);
    // The page's own policy, with this computer added; the files on disk are not touched.
    if (ext === '.html') body = body.toString().replace(/connect-src /g, 'connect-src http://127.0.0.1:5001 ').replace(/img-src /g, 'img-src http://127.0.0.1:9199 http://127.0.0.1:5001 blob: ');
    res.writeHead(200, { 'Content-Type': `${TYPES[ext] || 'application/octet-stream'}`, 'Cache-Control': 'no-cache' }); res.end(body);
  });
  return Promise.all([new Promise((r) => api.listen(API_PORT, '127.0.0.1', r)), new Promise((r) => site.listen(PORT, '127.0.0.1', r))]);
}

(async () => {
  await emulators();
  process.chdir(FN);
  const { api } = require(path.join(FN, 'index.js'));
  const admin = require(path.join(FN, 'node_modules', 'firebase-admin'));
  const ids = await seed(admin);
  await serve(api);
  console.log(`READY ${JSON.stringify({ site: `http://127.0.0.1:${PORT}`, size: SIZE, ...ids })}`);
})().catch((e) => { console.error(e); if (emu) emu.kill('SIGINT'); process.exit(1); });
const stop = () => { if (emu) emu.kill('SIGINT'); setTimeout(() => process.exit(0), 1500); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
