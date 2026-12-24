// Run the production head script in separate documents sharing a single tab.
// The test clock lets us inspect intermediate crops, slow grids and BFCache.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = name => readFileSync(new URL('../src/js/' + name + '.js', import.meta.url), 'utf8');
const motion = script('pdp-motion');
const url = '/store/p/bottle';
const src = 'https://kaay.store/photo-2.webp';
const browse = { type: 'bottle', query: 'K2', themes: ['west'], tags: ['stamp'], sort: 'price-desc' };

function tab(width = 390, reduced = false, touch = false) {
  let time = 0;
  const storage = new Map();
  return function page(path, { state = {}, back = false, child = url } = {}) {
    const events = new Map(), raf = new Set(), timers = new Map();
    const addEventListener = (name, fn) => events.set(name, [...(events.get(name) || []), fn]);
    const emit = (name, event = {}) => events.get(name)?.forEach(fn => fn(event));
    const attrs = () => ({
      attrs: new Map(),
      setAttribute(k, v) { this.attrs.set(k, v); },
      removeAttribute(k) { this.attrs.delete(k); }
    });
    // A compositor animation on the shared test clock: paused until played.
    const moves = new Set();
    const animated = () => ({
      animate(keyframes, { duration }) {
        let held = null, began = time;
        const move = {
          keyframes, duration,
          get currentTime() { return held ?? Math.min(duration, time - began); },
          set currentTime(t) { if (held != null) held = t; else began = time - t; },
          pause() { held = move.currentTime; },
          play() { began = time - held; held = null; },
          cancel() { moves.delete(move); if (owner.move === move) owner.move = null; }
        };
        const owner = this;
        owner.move = move;
        moves.add(move);
        return move;
      }
    });
    class Layer {
      style = {}; children = [];
      constructor() { Object.assign(this, attrs(), animated()); }
      get src() { return this.children[0]?.src; }
      appendChild(node) { this.children.push(node); }
      remove() { flyers.delete(this); }
    }
    class Photo {
      style = { display: 'block' };
      naturalWidth = 1200;
      naturalHeight = 900;
      complete = true;
      constructor() { Object.assign(this, attrs(), animated()); }
      remove() { flyers.delete(this); }
    }
    const history = {
      state, length: 3, backs: 0,
      replaceState(next) { this.state = structuredClone(next); },
      back() { this.backs++; }
    };
    const flyers = new Set();
    const root = { ...attrs(), appendChild(f) { flyers.add(f); } };
    const body = {
      scrollTop: 0, scrollHeight: 4300, clientHeight: 800, parentElement: root,
      scrollTo({ top, behavior }) { assert.equal(behavior, 'instant'); this.scrollTop = top; },
      appendChild(f) { flyers.add(f); }
    };
    const image = Object.assign(new Photo(), { src, dataset: { frame: '4' } });
    const tile = {
      parentElement: body, isConnected: true, visible: true, top: 1580,
      querySelectorAll: s => s.startsWith('img') ? [image] : [],
      getBoundingClientRect: () => ({
        left: 18, top: tile.top - body.scrollTop, width: width < 900 ? 168 : 295,
        height: width < 900 ? 134 : 393
      })
    };
    const hero = {
      top: 120, querySelector: () => image,
      getBoundingClientRect: () => ({
        left: 20, top: hero.top, width: width < 900 ? 350 : 590, height: width < 900 ? 437.5 : 737.5
      })
    };
    const link = {
      ...attrs(), addEventListener() {},
      pathname: child, focused: 0, focus: opts => { assert.ok(opts.preventScroll); link.focused++; },
      closest: () => ({ getClientRects: () => tile.visible ? [1] : [], querySelector: () => tile })
    };
    const context = {
      document: {
        body, documentElement: root, addEventListener, createElement: () => new Layer(),
        querySelectorAll: s => s.includes('title-link') ? [link] : [],
        querySelector: s => s.startsWith('.product-gallery') ? hero : null
      },
      history, location: new URL(path, 'https://kaay.store'), Image: Photo, URL,
      sessionStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) },
      innerWidth: width, innerHeight: 844, getComputedStyle: el => ({ overflowY: 'auto', borderTopLeftRadius: el === hero ? '16px' : '8px' }),
      Date: { now: () => time }, performance: { now: () => time, getEntriesByType: () => [{ type: back ? 'back_forward' : 'navigate' }] },
      requestAnimationFrame: f => raf.add(f) && f, cancelAnimationFrame: f => raf.delete(f),
      setTimeout: (f, ms) => timers.set(f, time + ms) && f, clearTimeout: f => timers.delete(f),
      addEventListener, matchMedia: q => ({ matches: q.includes('coarse') ? touch : reduced }), btoa, atob,
    };
    context.window = context;
    runInNewContext(motion, context);
    // The retired store gate used to override the breadcrumb's history.back().
    runInNewContext(script('secretStore'), context);
    function frame(ms) {
      time += ms;
      for (const [fn, due] of timers) if (due <= time) { timers.delete(fn); fn(); }
      for (const fn of [...raf]) { raf.delete(fn); fn(time); }
    }
    return {
      history, context, link, body, tile, hero, image, root, emit, frame, api: context.kaaykoMotion,
      flight: () => [...flyers][0],
      open(top = 174) {
        body.scrollTop = tile.top - top;
        context.kaaykoMotion.leaveCard(tile, child, browse);
        emit('pageswap'); emit('pagehide');
      },
      close() {
        const target = { tagName: 'A', textContent: '← All products', getAttribute: () => '/store', closest: () => true };
        emit('click', { target, preventDefault() {} });
      },
      clean() {
        assert.equal(flyers.size, 0);
        assert.equal(root.attrs.size, 0);
        assert.equal(image.attrs.size, 0);
      }
    };
  };
}

for (const width of [390, 1440]) {
  test(`open the selected photo, then shrink to the original ${width}px grid after a cold Back`, () => {
    const page = tab(width);
    const store = page('/?type=bottle', { state: { unrelated: true } });
    store.open();
    const pdp = page(url);
    assert.equal(pdp.api.openingFrame(['cover', 'b', 'c', 'd', '/photo-2.webp']), 4);
    assert.equal(pdp.api.openingFrame(['cover']), null);
    pdp.emit('pagereveal');
    pdp.emit('DOMContentLoaded');
    const photo = pdp.flight();
    assert.equal(photo.src, src);
    assert.equal(photo._frame.y, 174);
    const w = photo._frame.w;
    pdp.frame(100);
    assert.ok(photo._frame.w > w && photo._frame.w < pdp.hero.getBoundingClientRect().width);
    // Transforms only, so the compositor can fly it. Whatever the crop does,
    // the two layers multiply back to one uniform scale: never a squeeze.
    const numbers = move => move.keyframes.map(k => {
      assert.deepEqual(Object.keys(k), ['transform']);
      return k.transform.match(/-?[\d.]+(?:e-?\d+)?(?=px|[,)])/g).map(Number);
    });
    const outer = numbers(photo.move), inner = numbers(photo.children[0].move);
    const shape = parseFloat(photo.children[0].style.width) / parseFloat(photo.children[0].style.height);
    assert.ok(Math.abs(shape - 1200 / 900) < 1e-6);
    outer.forEach((o, i) => {
      const [sx, sy] = o.slice(-2), [ix, iy] = inner[i].slice(-2);
      assert.ok(Math.abs(sx * ix - sy * iy) < 1e-6);
    });
    pdp.hero.top += 10;  // the skeleton was replaced
    const y = photo._frame.y;
    pdp.frame(1);
    assert.ok(Math.abs(photo._frame.y - y) < 1, 'bends to the new place without a step');
    pdp.frame(279);
    assert.equal(photo._frame.y, 130);
    assert.equal(photo._frame.radius, 16);
    pdp.clean();
    pdp.close();
    assert.equal(pdp.history.backs, 1);
    assert.equal(pdp.context.location.pathname, url);
    pdp.emit('pagehide'); // browsers without pageswap
    const grid = page('/?type=bottle', { state: store.history.state, back: true });
    assert.ok(grid.history.state.unrelated);
    assert.deepEqual(grid.api.returnBrowse(), browse);
    assert.equal(grid.api.returnFrame(url), 4);
    grid.api.gridReady();
    const returning = grid.flight();
    assert.equal(returning._frame.y, 130);
    grid.tile.top += 12; // the grid's first resize pass moves the tile
    grid.frame(80);
    grid.tile.top += 4;  // then late fonts do
    grid.frame(20);
    assert.equal(grid.tile.getBoundingClientRect().top, 174);
    grid.frame(220);
    assert.ok(Math.abs(returning._frame.w - w) < 1e-6);
    assert.ok(Math.abs(returning._frame.y - 174) < 1e-6);
    grid.clean();
  });
}

test('suggestion → Back twice keeps both card positions and survives a cached pageshow', () => {
  const page = tab();
  const store = page('/');
  store.api.gridReady(); store.open(208);
  const product = page(url, { child: '/store/p/second' });
  product.api.gridReady(); product.open(430);
  const second = page('/store/p/second');
  second.emit('pageswap');
  product.body.scrollTop = 0;
  product.emit('pageshow');
  assert.equal(product.tile.getBoundingClientRect().top, 430);
  product.frame(320);
  product.emit('pagehide');
  store.body.scrollTop = 0;
  store.emit('pagereveal'); store.emit('pageshow');
  store.frame(320);
  assert.equal(store.tile.getBoundingClientRect().top, 208);
  store.clean();
});

test('reduced motion still preserves the entry, refinements and breadcrumb', () => {
  const page = tab(390, true);
  const store = page('/kreator/example');
  store.open();
  const pdp = page(url);
  pdp.emit('pagereveal'); pdp.clean();
  pdp.close(); assert.equal(pdp.history.backs, 1);
  pdp.emit('pageswap');
  const home = page('/kreator/example', { state: store.history.state, back: true });
  assert.deepEqual(home.api.returnBrowse(), browse);
  home.api.gridReady(); home.clean();
  assert.equal(home.tile.getBoundingClientRect().top, 174);
});

test('a slow grid still restores position after the effect has expired', () => {
  const page = tab();
  const grid = page('/');
  grid.open(); page(url).emit('pagehide');
  const home = page('/', { state: grid.history.state, back: true });
  home.frame(1800); home.clean();
  home.api.gridReady(); home.clean();
  assert.equal(home.tile.getBoundingClientRect().top, 174);
});

test('no stale shrink on a different route, direct link or missing tile', () => {
  const page = tab();
  const direct = page(url);
  direct.close(); assert.equal(direct.history.backs, 0);
  const grid = page('/');
  grid.open(); page(url).emit('pagehide');
  const other = page('/store');
  other.api.gridReady(); other.clean();
  assert.equal(other.body.scrollTop, 0);
  const again = page('/');
  again.open(); page(url).emit('pagehide');
  const home = page('/', { state: again.history.state, back: true });
  home.tile.visible = false;
  home.api.gridReady(); home.clean();
});

test('interrupting an expansion reverses from the current frame and cleans both pages', () => {
  const page = tab();
  const store = page('/');
  store.open();
  const pdp = page(url);
  pdp.emit('pagereveal'); pdp.frame(70);
  const mid = pdp.flight()._frame;
  pdp.emit('pageswap'); pdp.clean();
  const home = page('/', { state: store.history.state, back: true });
  home.api.gridReady();
  assert.equal(home.flight()._frame.w, mid.w);
  home.frame(320); home.clean();
});

test('each card uses its own photo, route and column, then returns to the same rect', () => {
  for (const [width, x, id, right] of [
    [1440, 32, 'snow-leopard', false], [1440, 840, 'elephant', true],
    [390, 204, 'elephant', false], [900, 675, 'snow-leopard', false]
  ]) {
    const page = tab(width), href = '/store/p/' + id;
    const grid = page('/', { child: href });
    const tileRect = grid.tile.getBoundingClientRect;
    grid.tile.getBoundingClientRect = () => ({ ...tileRect(), left: x });
    const photo = 'https://kaay.store/' + id + '.webp';
    grid.image.src = photo;
    grid.api.gridReady(); grid.open(236);
    const pdp = page(href);
    pdp.image.src = photo;
    const heroRect = pdp.hero.getBoundingClientRect;
    pdp.hero.getBoundingClientRect = () => ({ ...heroRect(), left: right ? 802 : 24 });
    assert.equal(pdp.root.attrs.has('data-hero-right'), right);
    assert.equal(pdp.api.openingFrame(['wrong', photo]), 1);
    pdp.emit('pagereveal');
    const opening = pdp.flight();
    assert.equal(opening.src, photo);
    assert.equal(opening._frame.x, x);
    pdp.frame(380);
    assert.equal(opening._frame.x, right ? 802 : 24);
    pdp.close(); pdp.emit('pageswap');
    grid.emit('pagereveal');
    const closing = grid.flight();
    assert.equal(closing.src, photo);
    grid.frame(320);
    for (const [key, value] of [['x', x], ['y', 236], ['w', tileRect().width]]) assert.ok(Math.abs(closing._frame[key] - value) < 1e-6);
    grid.clean();
  }
});

test('exclude only the selected source from the backdrop and remove the viewport layer', async () => {
  const page = tab(1440), grid = page('/');
  let captured = false, skipped = 0, finish;
  const transition = { skipTransition() { skipped++; }, finished: new Promise(done => { finish = done; }) };
  grid.tile.setAttribute = name => { captured = name === 'data-hero-source'; };
  grid.tile.removeAttribute = () => { captured = false; };
  grid.api.gridReady();
  grid.body.scrollTop = grid.tile.top - 172;
  grid.api.leaveCard(grid.tile, url, browse);
  grid.emit('pageswap', { viewTransition: transition, activation: { entry: { url } } });
  assert.equal(captured, true);
  finish(); await transition.finished;
  assert.equal(captured, false);
  const pdp = page(url);
  pdp.context.onpagereveal = null;
  pdp.emit('DOMContentLoaded');          // the page is parsed before its first frame
  assert.equal(pdp.flight(), undefined);
  let ready, done;
  const arrival = {
    skipTransition() { skipped++; },
    ready: new Promise(go => { ready = go; }), finished: new Promise(go => { done = go; })
  };
  pdp.emit('pagereveal', { viewTransition: arrival });
  const layer = pdp.flight(), photo = layer.children[0];
  assert.equal(layer.className, 'hero-plane');
  assert.equal(photo.src, src);
  assert.ok(pdp.root.attrs.has('data-hero-hold'));
  pdp.frame(50);
  assert.equal(photo._frame.y, 172);     // neither leaves before the browser is ready
  ready(); await arrival.ready;
  pdp.frame(90);                         // the new page's first paint is slow
  assert.equal(photo._frame.y, 172);
  assert.ok(pdp.root.attrs.has('data-hero-hold'));
  pdp.frame(16); pdp.frame(16);
  assert.ok(!pdp.root.attrs.has('data-hero-hold'));
  assert.equal(photo._frame.y, 172);     // the page lifts first, then the photo goes
  pdp.frame(16);
  assert.ok(!pdp.root.attrs.has('data-hero-hold') && pdp.root.attrs.has('data-hero-flying'));
  pdp.frame(100); assert.ok(photo._frame.y < 172);
  pdp.frame(280);
  assert.ok(pdp.flight(), 'the photo covers its place until the backdrop is gone');
  done(); await arrival.finished; await null;
  pdp.frame(16);
  assert.equal(skipped, 0);
  pdp.clean();
  const unrelated = page('/store/p/direct');
  unrelated.emit('pagereveal', { viewTransition: transition });
  assert.equal(skipped, 1);
});

test('changing gallery photo on detail blends back to the entry photo without stale bag restoration', () => {
  const page = tab();
  const store = page('/');
  store.api.gridReady(); store.open();
  const pdp = page(url);
  pdp.emit('pagereveal'); pdp.frame(380);
  pdp.image.src = 'https://kaay.store/other.webp';
  pdp.emit('pagehide'); store.emit('pageshow');
  const photo = store.flight();
  assert.equal(photo.src, pdp.image.src);
  store.frame(240);
  assert.ok(Number(photo.style.opacity) > 0 && Number(photo.style.opacity) < 1);
  store.frame(80);
  assert.equal(store.image.src, src);
  store.body.scrollTop = 250;
  store.emit('pagehide'); store.emit('pageshow');
  assert.equal(store.body.scrollTop, 250);
  store.clean();
});

test('a held page gives up on time when its photo or its grid never comes', async () => {
  const page = tab(1440), grid = page('/');
  grid.open();
  const pdp = page(url);
  pdp.context.onpagereveal = null;
  pdp.context.document.querySelector = () => null;   // nothing to land on
  let skipped = 0;
  pdp.emit('pagereveal', { viewTransition: { skipTransition() { skipped++; }, ready: new Promise(() => {}), finished: new Promise(() => {}) } });
  assert.ok(pdp.root.attrs.has('data-hero-hold'));
  pdp.frame(450);
  assert.equal(skipped, 1);
  pdp.clean();
});

test('focus returns to the card with a mouse or keyboard, never after a tap', () => {
  for (const touch of [false, true]) {
    const page = tab(390, false, touch), store = page('/');
    store.api.gridReady(); store.open();
    page(url).emit('pagehide');
    store.emit('pageshow');
    assert.equal(store.link.focused, touch ? 0 : 1);
  }
});

test('a returning shopper who scrolls at once is never pulled back', () => {
  const page = tab(), store = page('/');
  store.api.gridReady(); store.open();
  page(url).emit('pagehide');
  store.emit('pageshow'); store.frame(50);
  store.emit('wheel');
  store.body.scrollTop += 90; store.frame(16);
  assert.equal(store.tile.getBoundingClientRect().top, 84);
});
