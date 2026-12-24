/**
 * Hash router for the Kortex admin panel.
 *
 * The panel previously swapped divs with no URL involvement, which meant the
 * browser Back button left the app, a refresh always dumped you on Dashboard,
 * and no screen could be bookmarked or shared. Every view now owns a URL.
 *
 * Hash routing (rather than the History API) is deliberate: the panel is served
 * as a static file from Firebase Hosting with no server-side rewrite for
 * /admin/kortex/*, so a real path would 404 on refresh. A hash survives.
 *
 * Contract:
 *   navigate('links')            → #/links
 *   navigate('link-detail','colo') → #/links/colo
 *   navigate('products', null, { query: { q: 'abe' } }) → #/products?q=abe
 *   start(render)                → renders the current URL, then on every change
 *
 * @module js/router
 */
import { askYes } from './ask.js';


// view name → hash pattern. `:param` marks the single dynamic segment.
export const ROUTES = {
  dashboard: '/dashboard',
  campaigns: '/campaigns',
  create: '/create',
  links: '/links',
  'link-detail': '/links/:code',
  qrcodes: '/qrcodes',
  analytics: '/analytics',
  billing: '/billing',
  'tenant-onboarding': '/tenant-onboarding',
  submissions: '/submissions',
  spots: '/spots',
  facts: '/facts',
  accuracy: '/accuracy',
  store: '/store',
  'store-analytics': '/store-analytics',
  orders: '/orders',
  order: '/orders/:id',
  products: '/products',
  product: '/products/:id',
  kreators: '/kreators',
  cards: '/cards',
  ops: '/ops',
};

export let DEFAULT_VIEW = 'dashboard';
/** The owner starts in Store; everyone else in their links. Set once, before start(). */
export function setDefaultView(view) { if (ROUTES[view]) DEFAULT_VIEW = view; }

// Views that are a drill-down of another view keep that parent's nav item lit,
// so the sidebar never goes blank while you are somewhere legitimate.
export const NAV_PARENT = {
  'link-detail': 'links',
  product: 'products',
  order: 'orders',
};

/**
 * Filters live after a `?` inside the hash, so Back, reload and a bookmark all restore
 * them. The page's own query string (Stripe's ?billing=success) is separate and untouched.
 * Order numbers and filters only: never a customer's name, email or a token.
 */
export function buildQuery(query) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Build the hash for a view. */
export function buildHash(view, param, query) {
  const pattern = ROUTES[view];
  if (!pattern) return `#${ROUTES[DEFAULT_VIEW]}`;
  if (pattern.includes(':')) {
    if (!param) return `#${ROUTES[DEFAULT_VIEW]}`;
    return `#${pattern.replace(/:[^/]+/, encodeURIComponent(param))}${buildQuery(query)}`;
  }
  return `#${pattern}${buildQuery(query)}`;
}

const decode = (s) => { try { return decodeURIComponent(s); } catch (_) { return s; } };

/**
 * Resolve a hash to a view. Unknown or malformed hashes resolve to the default
 * rather than leaving the panel on a blank screen.
 * @returns {{view: string, param: string|null, query: object, matched: boolean}}
 */
export function parseHash(rawHash) {
  const hash = String(rawHash || '').replace(/^#/, '');
  const at = hash.indexOf('?');
  const path = at === -1 ? hash : hash.slice(0, at);
  const query = at === -1 ? {} : Object.fromEntries(new URLSearchParams(hash.slice(at + 1)));
  const segments = path.split('/').filter(Boolean).map(decode);

  if (!segments.length) return { view: DEFAULT_VIEW, param: null, query: {}, matched: false };

  // Two-segment dynamic routes first (/links/colo before /links).
  if (segments.length >= 2) {
    for (const [view, pattern] of Object.entries(ROUTES)) {
      const parts = pattern.split('/').filter(Boolean);
      if (parts.length === 2 && parts[1].startsWith(':') && parts[0] === segments[0]) {
        return { view, param: segments[1], query, matched: true };
      }
    }
  }

  for (const [view, pattern] of Object.entries(ROUTES)) {
    const parts = pattern.split('/').filter(Boolean);
    if (parts.length === 1 && parts[0] === segments[0]) {
      return { view, param: null, query, matched: true };
    }
  }

  return { view: DEFAULT_VIEW, param: null, query: {}, matched: false };
}

/* A view with unsaved work asks before it is left: { unsaved(), drop(), body }. */
let guard = null;
export function setLeaveGuard(g) { guard = g; }
let from = null;
/** The page before this one, filters included. */
export const cameFrom = () => from;
let shownHash = null;      // the hash on screen, so a refused Back can be put back

/**
 * Navigate to a view. Writing the hash is the only way views change, so history
 * stays truthful and Back/Forward work without any extra bookkeeping.
 *
 * @param {string} view
 * @param {string|null} param
 * @param {{replace?: boolean, query?: object}} options `replace` swaps the current entry rather
 *   than pushing a new one — used for redirects, so Back doesn't land on a URL
 *   that immediately redirects again.
 */
export function navigate(view, param = null, options = {}) {
  const target = buildHash(view, param, options.query);
  if (window.location.hash === target) {
    // Same URL: hashchange will not fire, so dispatch directly. Re-selecting the
    // current nav item should still re-render rather than appear broken.
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  if (options.replace) {
    window.history.replaceState(window.history.state, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

/** Record a filter in the URL without re-rendering the view that just applied it. */
export function setQuery(query, { push = false } = {}) {
  const r = current();
  const target = buildHash(r.view, r.param, query);
  if (window.location.hash === target) return;
  window.history[push ? 'pushState' : 'replaceState'](push ? {} : window.history.state, '', target);
  shownHash = target;
}

/** Current route. */
export function current() {
  return parseHash(window.location.hash);
}

/**
 * Begin routing. Calls `onRoute(view, param, query)` for the current URL and on every
 * subsequent change, including Back and Forward.
 *
 * @param {(view: string, param: string|null, query: object) => any} onRoute
 */
export function start(onRoute) {
  const dispatch = () => {
    if (guard && shownHash && window.location.hash !== shownHash && guard.unsaved()) {
      const wanted = window.location.hash, g = guard;
      window.history.pushState({}, '', shownHash);
      askYes('Leave without saving?', { body: g.body, ok: 'Leave without saving', danger: true }).then((yes) => { if (yes && guard === g) { g.drop(); guard = null; window.location.hash = wanted; } });
      return;
    }
    guard = null;
    from = shownHash;
    const route = current();
    // Normalise the bar so an empty or bogus hash becomes a real URL, without
    // adding a history entry the user did not create.
    const canonical = buildHash(route.view, route.param, route.query);
    if (window.location.hash !== canonical) {
      window.history.replaceState(window.history.state, '', canonical);
    }
    shownHash = canonical;
    onRoute(route.view, route.param, route.query);
  };

  window.addEventListener('hashchange', dispatch);
  dispatch();
}
