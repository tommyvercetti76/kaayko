/**
 * Smart Links Enterprise - Core Application
 * Main app initialization, routing, and state management
 * 
 * Version: 6.0 Modular Architecture
 */

import { CONFIG, AUTH, rememberRoute } from './config.js';
import * as router from './router.js';
import * as utils from './utils.js';
import * as ui from './ui.js';
import { askYes } from './ask.js';

// ============================================================================
// GLOBAL STATE
// ============================================================================
// One instance, always: every module imports './js/kortex-core.js' by its bare name.
// kortex.html once loaded it as kortex-core.js?v=…, which is a different module to a
// browser, so views wrote to one STATE and the shell read another (23 Dec 2026).

export const STATE = {
  links: [],
  currentView: null,
  routeParam: null,
  routeQuery: {},
  apiStatus: 'checking',
  editingCode: null,
  viewModules: {} // Store loaded view modules
};

// ============================================================================
// VIEW LOADER - Dynamic Module Loading
// ============================================================================
// css, scripts and html load on the first visit. A view's own css is switched off when
// you leave it: several of these files style bare class names (.modal, .badge), and the
// last one loaded used to restyle every tab after it.

const view = (dir, { id = dir, css = [], scripts = [], html = null } = {}) => ({
  module: `../views/${dir}/${dir}.js`, css: [`views/${dir}/${dir}.css`, ...css], scripts, html, container: `#${id}-view`
});
const REPORT = { css: ['/css/kortex-views.css'], scripts: ['/js/kortex-views.js'] };
const QUEUE_CSS = ['views/submissions/submissions.css'];   // the shared tabs and rows

const VIEW_CONFIGS = {
  store: { ...view('store'), css: ['css/store.css'] },
  'store-analytics': { ...view('store-analytics'), css: ['css/store.css'] },
  products: { ...view('products'), css: ['css/store.css', 'views/products/products.css'] },
  product: { ...view('products', { id: 'product' }), module: '../views/products/product.js', css: ['css/store.css', 'views/products/products.css'] },
  orders: { ...view('orders'), css: ['css/store.css', 'views/orders/orders.css'] },
  order: { ...view('orders', { id: 'order' }), module: '../views/orders/orders.js', css: ['css/store.css', 'views/orders/orders.css'] },

  dashboard: view('dashboard', REPORT),
  create: view('create-link', { id: 'create', html: 'views/create-link/create-link.html', scripts: ['/js/kortex-utm.js'] }),
  links: view('all-links', { id: 'links', css: ['views/create-link/create-link.css'] }),
  qrcodes: view('qr-codes', { id: 'qrcodes' }),
  campaigns: view('campaigns'),
  'link-detail': view('link-detail', REPORT),
  analytics: view('analytics', REPORT),
  billing: view('billing'),

  ops: view('ops'),
  kreators: view('kreators'),
  cards: view('cards'),
  submissions: view('submissions'),
  spots: view('spots', { css: QUEUE_CSS }),
  facts: view('facts', { css: QUEUE_CSS }),
  accuracy: view('accuracy', { css: QUEUE_CSS }),
  'tenant-onboarding': view('tenant-onboarding')
};

const WORKSPACE = {
  store: ['store', 'store-analytics', 'products', 'product', 'orders', 'order'],
  operate: ['ops', 'kreators', 'cards', 'submissions', 'spots', 'facts', 'accuracy', 'tenant-onboarding']
};
const workspaceOf = (name) => Object.keys(WORKSPACE).find((w) => WORKSPACE[w].includes(name)) || 'links';

/** The people the server's requirePlatformAdmin lets in. The server decides; this only decides what to draw. */
export const isPlatformAdmin = () => AUTH.user?.role === 'super-admin' || (AUTH.user?.role === 'admin' && AUTH.user?.scope === 'platform');

const loadedScripts = new Map();
function loadScript(src) {
  if (!loadedScripts.has(src)) {
    loadedScripts.set(src, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src; el.onload = resolve;
      el.onerror = () => { loadedScripts.delete(src); el.remove(); reject(new Error('part of this page did not load')); };
      document.head.appendChild(el);
    }));
  }
  return loadedScripts.get(src);
}

function useStyles(wanted) {
  document.querySelectorAll('link[data-view-css]').forEach((l) => { l.disabled = !wanted.includes(l.dataset.viewCss); });
  return Promise.all(wanted.map((href) => {
    if (document.querySelector(`link[data-view-css="${href}"]`)) return null;
    return new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = href; link.dataset.viewCss = href;
      link.onload = resolve; link.onerror = resolve;          // a missing stylesheet must not blank a working page
      document.head.appendChild(link);
    });
  }));
}

/**
 * Public navigation entry point. It writes a URL instead of touching the page, so
 * history, refresh and sharing all behave.
 */
async function switchView(viewName, param = null, query = undefined) {
  router.navigate(viewName, param, { query });
}

let visit = 0;
/** Render a route. Called only by the router. */
async function renderView(viewName, param = null, query = {}) {
  const config = VIEW_CONFIGS[viewName];
  if (!config) return;
  if (workspaceOf(viewName) !== 'links' && !isPlatformAdmin()) {      // the API refuses too; this is only manners
    router.navigate('dashboard', null, { replace: true });
    return;
  }
  const mine = ++visit;
  const leaving = STATE.viewModules[STATE.currentView];
  if (leaving?.leave) { try { leaving.leave(); } catch (err) { console.error('leave failed:', err); } }

  const ws = workspaceOf(viewName);
  document.body.dataset.workspace = ws;
  document.querySelectorAll('[data-ws]').forEach((el) => {
    if (el.closest('#ws-switch')) { if (el.dataset.ws === ws) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); }
    else el.hidden = el.dataset.ws !== ws;
  });
  const bar = document.getElementById('store-bar');
  if (bar) bar.hidden = ws !== 'store';
  const tenant = document.getElementById('tenant-switcher');           // it filters links, never the store
  if (tenant) tenant.hidden = ws !== 'links';
  const navTarget = router.NAV_PARENT[viewName] || viewName;
  document.querySelectorAll('.nav-item, .store-bar a').forEach((item) => {
    const on = item.dataset.view === navTarget;
    item.classList.toggle('active', on);
    if (on) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
  });

  document.querySelectorAll('.view').forEach((el) => el.classList.add('hidden'));
  const container = document.querySelector(config.container);
  const y = window.history.state?.y || 0;                              // where this page was, on Back or reload

  // A record's back link returns to the page that opened it, filters included.
  const RETURN = { store: 'Store', 'store-analytics': 'Analytics', products: 'Products', orders: 'Orders' };
  const before = router.cameFrom() ? router.parseHash(router.cameFrom()) : null;
  if (['product', 'order'].includes(viewName) && before && RETURN[before.view]) { STATE.previousHash = router.cameFrom(); STATE.previousName = RETURN[before.view]; }
  else if (!['product', 'order'].includes(viewName)) { STATE.previousHash = null; }
  if (STATE.currentView && STATE.currentView !== viewName) document.getElementById('toast-container')?.replaceChildren();   // it was about the page you left
  STATE.currentView = viewName;
  STATE.routeParam = param;
  STATE.routeQuery = query;
  showVerificationBanner();

  try {
    await Promise.all([
      useStyles(config.css), ...config.scripts.map(loadScript),
      config.html && !container.childElementCount ? fetch(config.html).then((r) => { if (!r.ok) throw new Error('part of this page did not load'); return r.text(); }).then((t) => { if (!container.childElementCount) container.innerHTML = t; }) : null,
      STATE.viewModules[viewName] ? null : import(config.module).then((m) => { STATE.viewModules[viewName] = m; })
    ]);
    if (mine !== visit) return;                                        // another tab was chosen while this one loaded
    container.classList.remove('hidden');
    initCollapsibles(container);
    if (!y) window.scrollTo(0, 0);
    await STATE.viewModules[viewName].init?.(STATE);
    if (mine === visit && y) window.scrollTo(0, y);
  } catch (error) {
    console.error(`Failed to load view ${viewName}:`, error);
    if (mine !== visit) return;
    container.classList.remove('hidden');
    utils.showError(`This page did not load: ${error.message}. Check your connection and try again.`);
  }
}

// ============================================================================
// NAVIGATION
// ============================================================================

function initNavigation() {
  // Sidebar and store bar are plain links to #/…, so they open in a new tab and work
  // with a keyboard. Choosing the page you are on re-renders it.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#/"]');
    if (a && a.getAttribute('href') === window.location.hash && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      return;
    }
    const target = e.target.closest('[data-view]');
    if (target && !target.getAttribute('href')?.startsWith('#/') && VIEW_CONFIGS[target.dataset.view]) {
      e.preventDefault();
      switchView(target.dataset.view);
    }
  });

  // Views request navigation by event (e.g. the Analytics upgrade prompt).
  window.addEventListener('kortex-navigate', (e) => {
    const { view: name, param } = e.detail || {};
    if (name && VIEW_CONFIGS[name]) switchView(name, param || null);
  });

  let timer = null;
  window.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = setTimeout(() => window.history.replaceState({ ...(window.history.state || {}), y: Math.round(window.scrollY) }, ''), 150);
  }, { passive: true });
}

// ============================================================================
// COLLAPSIBLES
// ============================================================================

function initCollapsibles(root) {
  root.querySelectorAll('.collapsible-header:not([data-wired])').forEach(header => {
    header.dataset.wired = '1';
    header.addEventListener('click', () => {
      const collapsible = header.parentElement;
      const isOpen = collapsible.classList.toggle('active');
      
      // Update toggle icon
      const toggle = header.querySelector('.collapsible-toggle');
      if (toggle) {
        toggle.textContent = isOpen ? '▲' : '▼';
      }
    });
  });
}

// ============================================================================
// USER MENU
// ============================================================================

function initUserMenu() {

  const emailEl = document.getElementById('user-email');
  const roleEl = document.getElementById('user-role');
  const tenantEl = document.getElementById('user-tenant');
  const initialEl = document.getElementById('user-initial');
  const logoutBtn = document.getElementById('logout-btn');
  const tenantSwitcher = document.getElementById('tenant-switcher');
  const tenantSelect = document.getElementById('tenant-select');
  
  if (AUTH.user && AUTH.user.email) {
    if (emailEl) {
      emailEl.textContent = AUTH.user.email;
    }
    if (roleEl) {
      roleEl.textContent = AUTH.user.role || 'user';
    }
    if (tenantEl) {
      const tenantName = AUTH.user.tenantName || localStorage.getItem('kaayko_tenant_id') || 'Default';
      tenantEl.textContent = `Tenant: ${tenantName}`;
    }
    if (initialEl) {
      initialEl.textContent = (AUTH.user.email || '?')[0].toUpperCase();
    }
    
    // Show tenant switcher for super-admins
    if (AUTH.user.role === 'super-admin' && tenantSwitcher && tenantSelect) {
      tenantSwitcher.style.display = '';
      initTenantSwitcher(tenantSelect);
    }
  } else {
    console.error('   ❌ AUTH.user is missing or invalid');
    // Set fallback values
    if (emailEl) emailEl.textContent = 'Unknown User';
    if (roleEl) roleEl.textContent = 'N/A';
    if (tenantEl) tenantEl.textContent = 'Tenant: N/A';
    if (initialEl) initialEl.textContent = '?';
  }
  
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (await askYes('Log out?', { ok: 'Log out' })) {
        await AUTH.logout();
      }
    });
  }
}

async function initTenantSwitcher(tenantSelect) {
  try {
    // Fetch all tenants through the canonical Kortex namespace.
    const response = await fetch(`${CONFIG.API_BASE}/kortex/tenants`, {
      headers: { 'Authorization': `Bearer ${AUTH.token}` }
    });
    
    if (!response.ok) {
      console.warn('Tenant switcher unavailable (single tenant mode)');
      // Hide tenant switcher if tenants endpoint not available
      tenantSelect.closest('.tenant-switcher')?.classList.add('hidden');
      return;
    }
    
    const data = await response.json();
    const tenants = data.tenants || [];
    
    // Clear and populate dropdown
    tenantSelect.innerHTML = '';
    const currentTenantId = localStorage.getItem('kaayko_tenant_id') || 'kaayko-default';
    
    tenants.forEach(tenant => {
      const option = document.createElement('option');
      option.value = tenant.id;
      option.textContent = tenant.name;
      if (tenant.id === currentTenantId) {
        option.selected = true;
      }
      tenantSelect.appendChild(option);
    });
    
    // Handle tenant switch
    tenantSelect.addEventListener('change', async (e) => {
      const newTenantId = e.target.value;
      if (!newTenantId) return;
      
      if (await askYes(`Show links for ${e.target.options[e.target.selectedIndex].text}?`, { body: 'The page reloads.', ok: 'Switch' })) {
        // Update localStorage
        localStorage.setItem('kaayko_tenant_id', newTenantId);
        
        // Update user object
        const user = JSON.parse(localStorage.getItem('kaayko_user'));
        user.tenantId = newTenantId;
        user.tenantName = e.target.options[e.target.selectedIndex].text;
        localStorage.setItem('kaayko_user', JSON.stringify(user));
        
        // Reload page to apply new tenant context
        window.location.reload();
      } else {
        // Revert selection
        tenantSelect.value = currentTenantId;
      }
    });
  } catch (error) {
    console.error('Error initializing tenant switcher:', error);
  }
}

// ============================================================================
// API HEALTH CHECK
// ============================================================================

async function checkHealth() {
  try {
    const res = await fetch(`${CONFIG.API_BASE}/kortex/health`, {
      headers: { 'Authorization': `Bearer ${AUTH.token}` }
    });
    const data = await res.json();
    
    STATE.apiStatus = data.success ? 'connected' : 'error';
    updateAPIStatus();
    
  } catch (err) {
    console.error('Health check failed:', err);
    STATE.apiStatus = 'error';
    updateAPIStatus();
  }
}

function updateAPIStatus() {
  const statusEl = document.querySelector('.api-status');
  if (!statusEl) return;
  
  const dot = statusEl.querySelector('.status-dot');
  const text = statusEl.querySelector('span:last-child');
  
  if (STATE.apiStatus === 'connected') {
    dot.style.background = 'var(--success)';
    text.textContent = 'API Connected';
  } else if (STATE.apiStatus === 'error') {
    dot.style.background = 'var(--error)';
    text.textContent = 'API Error';
  } else {
    dot.style.background = 'var(--warning)';
    text.textContent = 'Checking...';
  }
}

window.closeModal = ui.closeModal;

// ============================================================================
// INITIALIZATION
// ============================================================================

// ============================================================================
// ROLE-BASED VISIBILITY
// ============================================================================

function applyRoleVisibility() {
  if (isPlatformAdmin()) return;
  // Removed, not hidden: a link customer never sees a menu for rooms they cannot enter.
  document.querySelectorAll('.sidebar [data-ws="store"], .sidebar [data-ws="operate"], #ws-switch, #store-bar').forEach((el) => el.remove());
  document.getElementById('user-tenant')?.classList.add('tenant-prominent');
}

// ============================================================================
// EMAIL VERIFICATION BANNER (self-serve accounts)
// ============================================================================
// The API refuses link writes for self-serve accounts until the address is
// verified (403 EMAIL_NOT_VERIFIED). The banner lets the user resend the mail
// and, once verified, refresh the ID token so the API sees email_verified=true.

let verifyBannerAuth = null;

async function getFirebaseAuthUser() {
  if (verifyBannerAuth) return verifyBannerAuth;
  const firebaseConfig = {
    apiKey: 'AIzaSyC59ECKLt3rowOoavF76hV_djb--W4jekA',
    authDomain: 'kaaykostore.firebaseapp.com',
    projectId: 'kaaykostore',
    appId: '1:87383373015:web:ee1ce56d4f5192ec67ec92',
    storageBucket: 'kaaykostore.firebasestorage.app',
    messagingSenderId: '87383373015'
  };
  const { initializeApp, getApps } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js');
  const authMod = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  const user = await new Promise((resolve) => {
    const stop = authMod.onAuthStateChanged(auth, (u) => { stop(); resolve(u); });
  });
  verifyBannerAuth = { auth, user, authMod };
  return verifyBannerAuth;
}

/** Only for a link account known to be unverified, on the pages where links are made. */
function showVerificationBanner() {
  const banner = document.getElementById('verify-banner');
  const user = AUTH.user || {};
  if (!banner) return;
  banner.hidden = !(user.requireEmailVerification === true && user.emailVerified === false && user.email && !isPlatformAdmin() && workspaceOf(STATE.currentView) === 'links');
  document.getElementById('verify-banner-email').textContent = user.email || '';
}

function initVerificationBanner() {
  const banner = document.getElementById('verify-banner');
  const note = document.getElementById('verify-banner-note');
  if (!banner) return;

  document.getElementById('verify-banner-resend')?.addEventListener('click', async () => {
    note.textContent = 'Sending…';
    try {
      const { user: fbUser, authMod } = await getFirebaseAuthUser();
      if (!fbUser) throw new Error('Sign in again to resend the email.');
      await authMod.sendEmailVerification(fbUser, { url: 'https://kaayko.com/kortex?verified=1' });
      note.textContent = 'Sent. Check your inbox (and spam) for the verification link.';
    } catch (err) {
      note.textContent = err.message || 'Could not send the email right now.';
    }
  });

  document.getElementById('verify-banner-check')?.addEventListener('click', async () => {
    note.textContent = 'Checking…';
    try {
      const { user: fbUser } = await getFirebaseAuthUser();
      if (!fbUser) throw new Error('Sign in again to continue.');
      await fbUser.reload();
      if (!fbUser.emailVerified) {
        note.textContent = 'Not verified yet. Open the link in the email, then try again.';
        return;
      }
      const token = await fbUser.getIdToken(true);
      localStorage.setItem('kaayko_auth_token', token);
      AUTH.token = token;
      const stored = { ...(AUTH.user || {}), emailVerified: true };
      localStorage.setItem('kaayko_user', JSON.stringify(stored));
      AUTH.user = stored;
      banner.hidden = true;
      utils.showSuccess('Email verified. You can create links now.');
    } catch (err) {
      note.textContent = err.message || 'Could not confirm verification.';
    }
  });
}

/** Where this person was when their session ended, if it was this person. */
function intendedRoute() {
  try {
    const raw = sessionStorage.getItem('kortex_intended_route');
    sessionStorage.removeItem('kortex_intended_route');
    if (!raw) return null;
    if (raw.startsWith('#')) return raw;                     // written before 23 Dec 2026
    const { hash, who } = JSON.parse(raw);
    const me = [AUTH.user?.uid, AUTH.user?.email];
    return typeof hash === 'string' && hash.startsWith('#/') && (!who || me.includes(who)) ? hash : null;
  } catch (_) { return null; }
}

function boot() {
  AUTH.init();
  if (!AUTH.isAuthenticated()) {
    if (window.location.hash && window.location.hash !== '#/') rememberRoute(null);
    window.location.href = '/kortex/signin';
    return;
  }
  initNavigation();
  initUserMenu();
  applyRoleVisibility();
  initVerificationBanner();
  checkHealth();
  const online = () => { document.body.classList.toggle('is-offline', !navigator.onLine); };
  window.addEventListener('online', online); window.addEventListener('offline', online); online();

  if (isPlatformAdmin()) router.setDefaultView('store');
  const intended = intendedRoute();
  if (intended && (!window.location.hash || window.location.hash === '#/')) window.history.replaceState(null, '', intended);

  router.start((name, param, query) => { renderView(name, param, query); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

// Export for use by view modules
export { CONFIG, AUTH, utils, ui, switchView };
