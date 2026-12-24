/**
 * Orders View Module
 * Fulfilment queue for the Kaayko store — one person, one box at a time.
 *
 * Wires the admin order endpoints into the Kortex admin SPA:
 *   GET  /admin/listOrders?groupByOrder=true&limit=N  → one shipment per payment intent
 *   POST /admin/updateOrderStatus                     → advance a whole order
 *
 * WHY SHIPMENTS, NOT ORDERS: the `orders` collection stores ONE DOCUMENT PER
 * LINE ITEM (`{paymentIntentId}_item{n}`), carrying per-item money only. The
 * order-level total lives exactly once, on `payment_intents/{id}` — summing
 * line items would be a different number and is deliberately not done here.
 * `groupByOrder=true` does that join server-side and hands back a packing list:
 * address + every item + `orderTotalCents`. That is what this view renders.
 *
 * WHY WHOLE-ORDER ACTIONS: everything bought in one payment goes in one box
 * with one tracking number, so every action posts `parentOrderId` and the API
 * updates all line items at once. Partial shipments are a per-item operation
 * the API supports but this screen deliberately does not offer.
 *
 * SECURITY: customer email, customer name, shipping address, product titles,
 * sizes, genders, tracking numbers and carrier names are ALL UNTRUSTED — they
 * come from Stripe Checkout and from whatever a shopper typed. Every displayed
 * value goes through escapeHtml; every value placed in an HTML attribute goes
 * through jsAttr. Card actions use data-attributes plus a single delegated
 * listener — no onclick string is ever built from order data. Shipping
 * addresses are never written to the console.
 */

import { apiFetch } from '../../js/config.js';
import { call, clock, keepFresh } from '../../js/store-kit.js';
import * as router from '../../js/router.js';
import { escapeHtml, jsAttr, showSuccess, showError, copyToClipboard } from '../../js/utils.js';
import { askText, askYes } from '../../js/ask.js';
// ---------------------------------------------------------------------------
// Vocabulary — mirrors ORDER_STATUSES in api/admin/updateOrderStatus.js.
// Sending anything outside this list is rejected by the API with a 400, and
// that message is surfaced verbatim rather than swallowed.
// ---------------------------------------------------------------------------

const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'returned', 'cancelled'];

// The API's fulfillmentStatus vocabulary is separate and narrower; we only send
// the values that have an unambiguous orderStatus counterpart.
const FULFILLMENT_FOR = {
  processing: 'processing',
  shipped: 'shipped',
  delivered: 'delivered',
  cancelled: 'cancelled'
};

// Carriers whose tracking URL the API can build. Anything else is accepted but
// produces a bare tracking number with no link.
const CARRIERS = ['USPS', 'UPS', 'FEDEX', 'DHL'];

const FILTERS = [
  { key: 'needs_action', label: 'Needs action', match: (s, o) => needsAction(o, s) },
  { key: 'pending',      label: 'New',          match: (s) => s === 'pending' },
  { key: 'processing',   label: 'Packing',      match: (s) => s === 'processing' },
  { key: 'shipped',      label: 'Shipped',      match: (s) => s === 'shipped' },
  { key: 'delivered',    label: 'Delivered',    match: (s) => s === 'delivered' },
  { key: 'returned',     label: 'Returned',     match: (s) => s === 'returned' },
  { key: 'cancelled',    label: 'Cancelled',    match: (s) => s === 'cancelled' },
  // Booked lessons (27 Oct 2026): nothing to pack, so never under Needs action.
  { key: 'booked',       label: 'Lessons',      match: (s) => s === 'booked' },
  // Orders a maker ships themselves (Seller Terms 7): Kaayko acts only when one is late.
  { key: 'maker',        label: 'Makers ship',  match: (s) => s === 'maker' || s === 'maker_late' },
  { key: 'all',          label: 'All',          match: () => true }
];

// What an order is waiting on, worked out by the server (services/storeReports.js) the same
// way for this page, the Overview and its graph, so the three counts always agree.
const WORK = { held: 'On hold: disputed', no_address: 'Shipping details missing', mixed: 'Mixed: check each piece', ready: 'Ready to pack', reward: 'Scout reward', maker: 'With a maker', lesson: 'Lesson booked' };
const workOf = (s) => s && s.work ? s.work.state : null;
const needsAction = (s, status = statusOf(s)) => ['held', 'no_address', 'mixed', 'ready', 'reward'].includes(workOf(s)) || status === 'maker_late';

const STATUS_LABELS = {
  pending: 'New — not packed',
  processing: 'Packing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  returned: 'Returned',
  cancelled: 'Cancelled',
  mixed: 'Part-shipped',
  booked: 'Lesson booked',
  maker: 'Maker ships',
  maker_late: 'Maker late'
};

const PAGE_SIZE = 100;

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let shipments = [];
let currentFilter = 'needs_action';
let hasMore = false;
let cursor = null;
let work = '';               // ?work=: one state from the Overview
let scope = '';
let single = null;           // #/orders/<id>: one whole order on its own page
let back = null;
let seq = 0;
let stopFresh = null;

// Live DOM references, re-bound on every init() (the module is cached but
// init runs on each navigation and replaces the container's contents).
let listEl = null;
let tabsEl = null;
let countEl = null;
let searchQuery = '';

function matchesSearch(s) {
  if (!searchQuery) return true;
  const hay = [s.orderNumber, s.customerEmail, s.parentOrderId, ...(s.items || []).map((i) => i.productTitle), ...(s.items || []).map((i) => i.storeName)]
    .filter(Boolean).join(' ').toLowerCase();
  return hay.includes(searchQuery);
}
let moreEl = null;

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

export async function init(STATE) {
  single = STATE.currentView === 'order' ? STATE.routeParam : null;
  back = STATE.previousHash ? { href: STATE.previousHash, name: STATE.previousName } : { href: '#/orders', name: 'Orders' };
  const container = document.getElementById(single ? 'order-view' : 'orders-view');
  if (!container) return;

  const q = STATE.routeQuery || {};
  if (!single) { currentFilter = FILTERS.some((f) => f.key === q.status) ? q.status : (q.work ? 'all' : 'needs_action'); work = WORK[q.work] ? q.work : ''; scope = q.scope || ''; }
  shipments = [];
  hasMore = false; cursor = null;

  container.innerHTML = single ? `
    <div class="sk"><p><a class="sk-link" href="${escapeHtml(back.href)}">← ${escapeHtml(back.name)}</a></p>
    <div class="sk-head"><h1 id="order-h">Order</h1><button type="button" class="sk-btn" data-refresh>Refresh</button></div>
    <div class="orders-list" data-list></div></div>` : `
    <div class="sk"><div class="sk-head"><h1>Orders</h1><div class="sk-fresh"><span data-fresh></span><button type="button" class="sk-btn" data-refresh>Refresh</button></div></div>
    <div class="sk-notice is-warn" id="mail-health" hidden></div>
    <div class="orders-tabs" data-tabs></div>
    <div data-chips></div>
    <div class="orders-find"><input type="search" class="orders-search" id="orders-search" placeholder="Order number, email or product" aria-label="Find an order" autocomplete="off" spellcheck="false"></div>
    <div class="orders-count" data-count role="status"></div>
    <div class="orders-list" data-list></div>
    <div class="orders-more" data-more></div></div>`;

  const el = (s) => container.querySelector(s);
  tabsEl = el('[data-tabs]'); countEl = el('[data-count]'); listEl = el('[data-list]'); moreEl = el('[data-more]');

  // Find by the number the customer quotes, their email, or what they bought. Never put in
  // the address bar: it is often somebody's email.
  const searchEl = el('#orders-search');
  if (searchEl) { searchEl.value = searchQuery; searchEl.addEventListener('input', () => { searchQuery = searchEl.value.trim().toLowerCase(); renderList(); }); }

  const setView = (next) => { ({ currentFilter = currentFilter, work = '', scope = scope } = next); router.setQuery({ status: currentFilter === 'needs_action' || (work && currentFilter === 'all') ? '' : currentFilter, work, scope }, { push: true }); renderTabs(); renderList(); };
  if (tabsEl) tabsEl.addEventListener('click', (e) => { const tab = e.target.closest('[data-filter]'); if (tab) setView({ currentFilter: tab.dataset.filter }); });
  el('[data-chips]')?.addEventListener('click', (e) => { const c = e.target.closest('[data-clear]'); if (c) setView(c.dataset.clear === 'work' ? { currentFilter: 'needs_action' } : { work, scope: '' }); });
  listEl.addEventListener('click', onListClick);
  moreEl?.addEventListener('click', (e) => { const b = e.target.closest('[data-action="load-more"]'); if (b && !b.disabled) { b.disabled = true; loadMore().then(refreshUI, (err) => { b.disabled = false; showError(err.message); }); } });
  el('[data-refresh]').addEventListener('click', () => load());

  renderTabs();
  leave(); stopFresh = keepFresh(() => { if (!listEl.querySelector('.order-ship-form:not([hidden]), .is-busy')) load({ quiet: true }); }, 60000);   // never under a half-filled form
  await load();
}
export function leave() { if (stopFresh) stopFresh(); stopFresh = null; }

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

/**
 * Undelivered mail is invisible from the order list — an order reads "shipped"
 * whether or not the confirmation ever reached the buyer. Nothing re-drives a
 * failed mail document automatically, so surface it where fulfilment happens.
 * Counts and ids only; mail bodies stay server-side.
 */
async function loadMailHealth() {
  const el = document.getElementById('mail-health');
  if (!el) return;
  try {
    const res = await apiFetch('/admin/mailHealth');
    if (!res || !res.ok) return;
    const h = await res.json();
    const stuck = (h.error || 0) + (h.staleRetry || 0) + (h.processingStuck || 0);
    if (!stuck) { el.hidden = true; return; }

    el.innerHTML = `<span><strong>${stuck} email${stuck === 1 ? '' : 's'} did not go out.</strong> Some may be receipts or shipping notes; the count includes Kaayko’s own notices. They are not retried by themselves.</span><a class="sk-btn" href="#/ops">See them in Operate</a>`;
    el.hidden = false;
  } catch (_) {
    // An unavailable health check must never break the orders screen.
  }
}

const add = (more) => { const seen = new Map(shipments.map((s) => [s.parentOrderId, s])); more.forEach((s) => seen.set(s.parentOrderId, s)); shipments = [...seen.values()]; };   // one order can straddle two pages
async function page(startAfter) {
  const r = await call(`/admin/listOrders?groupByOrder=true&limit=${PAGE_SIZE}${startAfter ? `&startAfter=${encodeURIComponent(startAfter)}` : ''}`);
  return r;
}
async function loadMore() { const r = await page(cursor); add(r.shipments || []); hasMore = Boolean(r.hasMore); cursor = r.nextCursor; }

async function load({ quiet = false } = {}) {
  const mine = ++seq;
  if (listEl && !quiet && !shipments.length) listEl.innerHTML = '<div class="sk-loading" role="status">Reading orders…</div>';
  try {
    if (single) {
      const r = await call(`/admin/listOrders?groupByOrder=true&parentOrderId=${encodeURIComponent(single)}`);
      if (mine !== seq) return;
      shipments = r.shipments || [];
    } else {
      loadMailHealth();   // never blocks the list
      const [first, open] = await Promise.all([page(null), call('/admin/store/work?scope=all').catch(() => null)]);
      if (mine !== seq) return;
      shipments = first.shipments || []; hasMore = Boolean(first.hasMore); cursor = first.nextCursor;
      // Open orders can be older than the first page. Read on until every one of them is here,
      // so "Needs action" is never short.
      const missing = () => (open ? open.orders.filter((o) => !shipments.some((s) => s.parentOrderId === o.orderId)) : []);
      for (const o of missing().slice(0, 100)) {
        const r = await call(`/admin/listOrders?groupByOrder=true&parentOrderId=${encodeURIComponent(o.orderId)}`); if (mine !== seq) return; add(r.shipments || []);
      }
      openUnknown = !open || missing().length > 0;
      const fresh = document.querySelector('#orders-view [data-fresh]'); if (fresh) fresh.textContent = `Updated ${clock(new Date().toISOString())}`;
    }
    refreshUI();
  } catch (err) {
    if (mine !== seq) return;
    console.error('[Orders] Failed to load:', err && err.message);   // the message only: orders hold addresses
    if (quiet && shipments.length) { showError(`Orders could not be refreshed. ${err.message}`); return; }
    if (listEl) listEl.innerHTML = `<div class="sk-notice is-error" role="alert"><span>${escapeHtml(err.message || 'Could not load orders.')}</span><button type="button" class="sk-btn" data-action="retry">Try again</button></div>`;
    if (countEl) countEl.textContent = '';
  }
}
let openUnknown = false;

/** Pull the API's real reason out of a failed response, never a generic one. */
async function errorMessage(res, fallback) {
  try {
    const d = await res.json();
    if (d && (d.error || d.message)) return String(d.error || d.message);
  } catch (_) { /* non-JSON error body */ }
  return fallback;
}

/**
 * Post one status transition for a whole order.
 * @param {object} body already-validated fields for /admin/updateOrderStatus
 */
async function postUpdate(body) {
  // Exactly the lines on screen: the server refuses if the order holds others by now.
  const lines = (findShipment(body.parentOrderId)?.items || []).filter((i) => i.orderId && !i.lesson && !i.kreatorId)   // what the server moves: Kaayko's own goods
    .map((i) => i.orderId);
  if (lines.length) body.expectedLineIds = lines;
  const res = await apiFetch('/admin/updateOrderStatus', {
    method: 'POST',
    body: JSON.stringify(body)
  });
  if (!res) throw new Error('Session expired. Please sign in again.'); // 401 handled by apiFetch
  if (!res.ok) throw new Error(await errorMessage(res, `Update failed (${res.status})`));
  return res.json();
}

/** Send the customer a delay notice (FTC Mail Order Rule: notify before the promised date). */
async function postDelay(body) {
  const res = await apiFetch('/admin/orders/delay-notice', {
    method: 'POST',
    body: JSON.stringify(body)
  });
  if (!res) throw new Error('Session expired. Please sign in again.'); // 401 handled by apiFetch
  if (!res.ok) throw new Error(await errorMessage(res, `Update failed (${res.status})`));
  return res.json();
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function onListClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;

  const action = btn.dataset.action;

  if (action === 'retry') { load(); return; }

  const card = btn.closest('.order-card');
  const id = btn.dataset.id || (card && card.dataset.cardId);
  if (!id) return;

  if (action === 'copy-address') { copyAddress(id); return; }
  if (action === 'ship-open')   { toggleShipForm(card, true); return; }
  if (action === 'ship-cancel') { toggleShipForm(card, false); return; }
  if (action === 'ship-confirm') { confirmShip(id, card); return; }
  if (action === 'delay-open')   { toggleDelayForm(card, true); return; }
  if (action === 'delay-cancel') { toggleDelayForm(card, false); return; }
  if (action === 'delay-confirm') { confirmDelay(id, card); return; }
  if (action === 'cancel-open')   { toggleForm(card, '.order-cancel-form', true); return; }
  if (action === 'cancel-close')  { toggleForm(card, '.order-cancel-form', false); return; }
  if (action === 'cancel-confirm') { confirmCancel(id, card); return; }
  if (action === 'refund-open')   { toggleForm(card, '.order-refund-form', true); return; }
  if (action === 'refund-close')  { toggleForm(card, '.order-refund-form', false); return; }
  if (action === 'refund-confirm') { confirmRefund(id, card); return; }
  if (action === 'refund-line')   { refundLine(id, btn.dataset.item, card); return; }
  if (action === 'status') { changeStatus(id, card, btn.dataset.status); return; }
}

function toggleForm(card, selector, open) {
  if (!card) return;
  const form = card.querySelector(selector);
  if (!form) return;
  form.hidden = !open;
  if (open) { const first = form.querySelector('input, textarea'); if (first) first.focus(); }
}

async function postOrderAction(path, body) {
  const res = await apiFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res) throw new Error('Not signed in');
  if (!res.ok) throw new Error(await errorMessage(res, `Request failed (${res.status})`));
  return res.json();
}

/**
 * One line back to the card — a maker's piece that came off sale, a single return —
 * leaving the rest of the order alone. The API refunds what the line cost after its
 * discount plus its share of tax, and books it on that line (refundOrder itemIds).
 * Refunding by amount spreads the money over every line, makers' included.
 */
async function refundLine(parentOrderId, itemId, card) {
  const s = findShipment(parentOrderId);
  const it = s && (s.items || []).find((i) => i.orderId === itemId);
  if (!it) return;
  const what = `"${it.productTitle || 'this piece'}" (${it.size || 'One Size'} × ${it.quantity || 1})`;
  const reason = await askText(`Refund this piece on ${s.orderNumber || 'this order'}?`, { body: `${what}\nThe customer gets back what this piece cost after any discount, plus its share of sales tax. The rest of the order stays as it is. This cannot be undone.`, label: 'Reason', hint: 'Kept with the refund.', ok: 'Refund this piece', danger: true });
  if (reason === null) return;
  setCardBusy(card, true);
  try {
    const r = await postOrderAction('/admin/orders/refund', { parentOrderId, itemIds: [itemId], reason: reason.trim() });
    showSuccess(`Refund of ${money(r.amountCents || 0, s.currency)} for ${what} requested. The order updates and the customer is emailed when Stripe confirms.`);
    await load();
  } catch (err) {
    showError(err && err.message ? err.message : 'Could not refund this line.');
    setCardBusy(card, false);
  }
}

/** Cancel before shipping: a full refund at Stripe and every line cancelled. */
async function confirmCancel(parentOrderId, card) {
  const form = card && card.querySelector('.order-cancel-form');
  const reason = form ? String(form.querySelector('.order-cancel-reason').value || '').trim() : '';
  const s = findShipment(parentOrderId);
  const amount = s ? money(Math.max(0, (Number(s.orderTotalCents) || 0) - (Number(s.refundedCents) || 0)), s.currency || 'usd') : 'the full amount';
  // A Kaayko Scouts pick ($0, keyed by its Checkout session): cancelling withdraws the pick.
  const pick = /^cs_/.test(String(parentOrderId));
  if (!(await askYes(`Cancel ${s && s.orderNumber ? s.orderNumber : 'this order'}?`, { danger: true, ok: pick ? 'Cancel the order' : `Cancel and refund ${amount}`,
    body: pick ? 'It is a free Kaayko Scouts piece. The pick is withdrawn and the finder is emailed. This cannot be undone.' : `${amount} goes back to the customer's card. This cannot be undone.` }))) return;
  setCardBusy(card, true);
  try {
    const r = await postOrderAction('/admin/orders/cancel', { parentOrderId, reason });
    showSuccess(r.mapmakerPick ? 'Cancelled: the Kaayko Scouts pick is withdrawn.' : r.refundId ? `Cancelled. ${money(r.refundedCents, s && s.currency)} is on its way back; the customer is emailed when Stripe confirms.` : 'Cancelled.');
    await load();
  } catch (err) {
    showError(err && err.message ? err.message : 'Could not cancel this order.');
    setCardBusy(card, false);
  }
}

/** Refund some or all of a paid order, through Stripe. */
async function confirmRefund(parentOrderId, card) {
  const form = card && card.querySelector('.order-refund-form');
  if (!form) return;
  const s = findShipment(parentOrderId);
  const left = s ? Math.max(0, (Number(s.orderTotalCents) || 0) - (Number(s.refundedCents) || 0)) : 0;
  const dollars = String(form.querySelector('.order-refund-amount').value || '').trim();
  const reason = String(form.querySelector('.order-refund-reason').value || '').trim();
  const amountCents = dollars ? Math.round(Number(dollars) * 100) : left;
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > left) {
    showError(`Enter an amount between $0.01 and ${money(left, s && s.currency)}.`);
    return;
  }
  if (!(await askYes(`Refund ${money(amountCents, s && s.currency)} on ${s && s.orderNumber ? s.orderNumber : 'this order'}?`, { body: 'It goes back to the customer’s card. This cannot be undone.', ok: `Refund ${money(amountCents, s && s.currency)}`, danger: true }))) return;
  setCardBusy(card, true);
  try {
    await postOrderAction('/admin/orders/refund', { parentOrderId, amountCents, reason });
    showSuccess(`Refund of ${money(amountCents, s && s.currency)} requested. The order updates and the customer is emailed when Stripe confirms.`);
    await load();
  } catch (err) {
    showError(err && err.message ? err.message : 'Could not refund this order.');
    setCardBusy(card, false);
  }
}

/** Advance a whole order to a plain status (no tracking involved). */
async function changeStatus(parentOrderId, card, status) {
  if (!ORDER_STATUSES.includes(status)) {
    showError(`Unknown status "${status}".`);
    return;
  }

  // Irreversible from this screen: nothing here un-cancels or un-returns.
  if (status === 'cancelled' || status === 'returned') {
    const verb = status === 'cancelled' ? 'Cancel' : 'Mark returned';
    if (!(await askYes(`${verb} this whole order?`, { body: 'Every piece in it changes. This page cannot undo it.', ok: status === 'cancelled' ? 'Cancel the order' : 'Mark returned', danger: true }))) return;
  }

  setCardBusy(card, true);
  try {
    const body = { parentOrderId, orderStatus: status };
    if (FULFILLMENT_FOR[status]) body.fulfillmentStatus = FULFILLMENT_FOR[status];
    await postUpdate(body);
    applyLocalStatus(parentOrderId, status);
    { const o = findShipment(parentOrderId); showSuccess(`${o && o.orderNumber ? o.orderNumber : 'The order'} is now ${status}. Saved.`); }
    replaceCard(parentOrderId);
    renderTabs();
    updateCount();
    updateOrdersBadge(needsActionCount());
  } catch (err) {
    console.error('[Orders] Status update failed:', err && err.message);
    showError(err && err.message ? err.message : 'Could not update this order.');
    setCardBusy(card, false);
  }
}

function toggleShipForm(card, open) {
  if (!card) return;
  const form = card.querySelector('.order-ship-form');
  if (!form) return;
  form.hidden = !open;
  card.classList.toggle('is-shipping', open);
  if (open) {
    const input = form.querySelector('.order-tracking-input');
    if (input) input.focus();
  }
}

function toggleDelayForm(card, open) {
  if (!card) return;
  const form = card.querySelector('.order-delay-form');
  if (!form) return;
  form.hidden = !open;
  if (open) {
    const input = form.querySelector('.order-delay-date');
    if (input) { if (!input.min) input.min = new Date().toISOString().slice(0, 10); input.focus(); }
  }
}

/**
 * Tell the customer the order is running late. The rule: notify BEFORE the
 * promised ship date, give a new date, and offer cancel-for-refund. The email
 * template carries the offer; this just needs a real date.
 */
async function confirmDelay(parentOrderId, card) {
  if (!card) return;
  const form = card.querySelector('.order-delay-form');
  if (!form) return;
  const newEstimatedDate = String(form.querySelector('.order-delay-date').value || '').trim();
  const reason = String(form.querySelector('.order-delay-reason').value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newEstimatedDate)) { showError('Pick the new expected ship date first.'); return; }
  if (new Date(newEstimatedDate) < new Date(new Date().toDateString())) { showError('The new date has to be in the future.'); return; }

  setCardBusy(card, true);
  try {
    const res = await postDelay({ parentOrderId, newEstimatedDate, reason: reason || undefined });
    const shipment = shipments.find((sh) => sh.parentOrderId === parentOrderId);
    if (shipment) shipment.estimatedDelivery = newEstimatedDate;
    // The backend returns `queued` at the TOP LEVEL, not nested under
    // `customerNotification` — reading the nested shape meant `queued` was
    // always undefined, so a successfully sent notice was reported as "email
    // was not sent". See api/admin/orderNotices.js: { success, queued, mailId,
    // reason?, ... }. `queued:false` with reason 'already_sent_for_date' is a
    // legitimate no-op, not a failure.
    const queued = !!(res && res.queued);
    const skipped = (res && res.reason) || '';
    showSuccess(queued
      ? `Delay notice sent — customer told to expect shipping by ${newEstimatedDate}.`
      : skipped === 'already_sent_for_date'
        ? `Date recorded. The customer was already told this date, so no second email was sent.`
        : `Date recorded. Email was not sent${skipped ? `: ${skipped}` : ' — no customer email on the order'}.`);
    replaceCard(parentOrderId);
  } catch (err) {
    console.error('[Orders] Delay notice failed:', err && err.message);
    showError(err && err.message ? err.message : 'Could not send the delay notice.');
    setCardBusy(card, false);
  }
}

/** Mark a whole order shipped, with the tracking number and carrier. */
async function confirmShip(parentOrderId, card) {
  if (!card) return;
  const form = card.querySelector('.order-ship-form');
  if (!form) return;

  const trackingNumber = String(form.querySelector('.order-tracking-input').value || '').trim();
  const carrier = String(form.querySelector('.order-carrier-select').value || '').trim();
  const notify = form.querySelector('.order-notify-check').checked;

  if (!trackingNumber && !(await askYes('Mark shipped without a tracking number?', { body: notify ? 'The customer is emailed, with nothing to track.' : 'The customer is not emailed.', ok: 'Mark shipped' }))) {
    return;
  }

  setCardBusy(card, true);
  try {
    const body = {
      parentOrderId,
      orderStatus: 'shipped',
      fulfillmentStatus: 'shipped',
      notifyCustomer: notify
    };
    if (trackingNumber) body.trackingNumber = trackingNumber;
    if (carrier) body.carrier = carrier;

    const result = await postUpdate(body);

    applyLocalStatus(parentOrderId, 'shipped', {
      trackingNumber: trackingNumber || null,
      carrier: carrier || null,
      trackingUrl: (result && result.trackingUrl) || null,
      shippedAt: new Date().toISOString()
    });

    const queued = Boolean(result && result.customerNotification && result.customerNotification.queued);
    showSuccess(queued ? 'Marked shipped. Tracking email sent to the customer.' : 'Marked shipped.');
    if (!queued && notify) {
      const why = result && result.customerNotification && result.customerNotification.reason;
      if (why) showError(`Customer email not sent: ${why}`);
    }

    replaceCard(parentOrderId);
    renderTabs();
    updateCount();
    updateOrdersBadge(needsActionCount());
  } catch (err) {
    console.error('[Orders] Ship failed:', err && err.message);
    showError(err && err.message ? err.message : 'Could not mark this order shipped.');
    setCardBusy(card, false);
  }
}

function copyAddress(parentOrderId) {
  const shipment = findShipment(parentOrderId);
  if (!shipment || !shipment.shippingAddress) {
    showError('This order has no shipping address to copy.');
    return;
  }
  // Never logged — copied straight to the clipboard for a shipping label.
  copyToClipboard(addressLines(shipment.shippingAddress).join('\n'), 'Address copied for the label.');
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function refreshUI() {
  renderTabs();
  renderList();
  if (!single) updateOrdersBadge(needsActionCount());
}

function renderTabs() {
  if (!tabsEl) return;
  tabsEl.innerHTML = FILTERS.map((f) => {
    const count = shipments.filter((s) => f.match(statusOf(s), s)).length;
    const active = f.key === currentFilter ? ' active' : '';
    return `<button type="button" class="orders-tab${active}" data-filter="${f.key}">`
      + `${escapeHtml(f.label)}<span class="orders-tab-count">${count}</span></button>`;
  }).join('');
}

const inScope = (s) => { const goods = s.items || []; return !scope || scope === 'all' || (scope === 'kreators' || scope === 'mine' ? goods.some((i) => i.kreatorId) : goods.some((i) => !i.kreatorId)); };
function visibleShipments() {
  const filter = FILTERS.find((f) => f.key === currentFilter) || FILTERS[0];
  return shipments
    .filter((s) => single || (filter.match(statusOf(s), s) && (!work || workOf(s) === work) && inScope(s)))
    .filter((s) => single || matchesSearch(s))
    .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

function updateCount() {
  if (!countEl) return;
  const items = visibleShipments();
  const units = items.reduce((n, s) => n + (Number(s.unitCount) || 0), 0);
  countEl.textContent = items.length
    ? `${items.length} order${items.length === 1 ? '' : 's'} · ${units} item${units === 1 ? '' : 's'} to pack`
    : '';
}

function renderList() {
  if (!listEl) return;

  const items = visibleShipments();
  updateCount();
  const chips = document.querySelector('#orders-view [data-chips]');
  if (chips) chips.innerHTML = work || scope ? `<div class="sk-chips">${work ? `<button type="button" class="sk-chip" data-clear="work">${escapeHtml(WORK[work])} <span aria-hidden="true">✕</span><span class="sr-only">remove</span></button>` : ''}${scope ? `<button type="button" class="sk-chip" data-clear="scope">${scope === 'all' ? 'All store' : scope === 'house' ? 'Kaayko catalog' : 'Kreator listings'} <span aria-hidden="true">✕</span><span class="sr-only">remove</span></button>` : ''}</div>` : '';
  if (single) { const h = document.getElementById('order-h'); if (h) h.textContent = items[0]?.orderNumber || 'Order'; }

  if (!items.length) {
    const filter = FILTERS.find((f) => f.key === currentFilter) || FILTERS[0];
    // "Every order has shipped" is only true if orders exist. With none at
    // all it is a flat lie, and it hides the far likelier cause: paid orders
    // are not reaching Firestore. Say which of the two it is.
    let message;
    if (single) message = 'No order has this address.';
    else if (searchQuery) message = `No order here matches “${searchQuery}”.${hasMore ? ' Older orders are not loaded yet.' : ''}`;
    else if (work) message = 'No orders like this right now.';
    else if (filter.key === 'needs_action' && openUnknown) message = 'No order here needs action, but the full list of open orders could not be read. Refresh to be sure.';
    else if (!shipments.length) {
      message = 'No orders yet. If you have taken a payment, check that the '
              + 'Stripe webhook is delivering \u2014 a charge with no order '
              + 'means the event never arrived.';
    } else if (filter.key === 'needs_action') {
      message = 'Nothing to pack.';
    } else {
      message = `No ${filter.label.toLowerCase()} orders.`;
    }
    listEl.innerHTML = `<div class="orders-empty">${escapeHtml(message)}</div>`;
  } else {
    listEl.innerHTML = items.map(orderCard).join('');
  }

  if (moreEl) {
    moreEl.innerHTML = hasMore
      ? `<button type="button" class="sk-btn" data-action="load-more">Load older orders</button>`
      : '';
  }
}

/** Re-render one card in place, so the list does not jump under the owner. */
function replaceCard(parentOrderId) {
  if (!listEl) return;
  const shipment = findShipment(parentOrderId);
  const existing = listEl.querySelector(`.order-card[data-card-id="${cssEscape(parentOrderId)}"]`);
  if (!shipment || !existing) { renderList(); return; }

  // The card may no longer belong in the current filter; if so, drop it.
  const filter = FILTERS.find((f) => f.key === currentFilter) || FILTERS[0];
  if (!single && !filter.match(statusOf(shipment), shipment)) { renderList(); return; }

  const wrapper = document.createElement('div');
  wrapper.innerHTML = orderCard(shipment);
  const fresh = wrapper.firstElementChild;
  if (fresh) existing.replaceWith(fresh);
}

function orderCard(shipment) {
  const id = shipment.parentOrderId || '';
  const status = statusOf(shipment);
  const currency = shipment.currency || 'usd';

  const items = Array.isArray(shipment.items) ? shipment.items : [];
  const orderLeft = Math.max(0, (Number(shipment.orderTotalCents) || 0) - (Number(shipment.refundedCents) || 0));
  const rows = items.map((it) => {
    // One line on its own (only worth offering when the order has more than one).
    const lineLeft = (Number(it.lineTotalCents) || 0) - (Number(it.discountShareCents) || 0) - (Number(it.refundedCents) || 0);
    const lineRefund = orderLeft > 0 && items.length > 1 && lineLeft > 0 && !['cancelled', 'returned'].includes(String(it.orderStatus || '').toLowerCase())
      ? `<button type="button" class="order-line-refund" data-action="refund-line" data-id="${jsAttr(id)}" data-item="${jsAttr(it.orderId || '')}">Refund this line</button>`
      : '';
    const variant = [it.color, it.gender, it.size]
      .filter((v) => v != null && String(v).trim() !== '')
      .map((v) => escapeHtml(v))
      .join(' · ');
    // imgSrc is the snapshot frozen at purchase on the order line (pricing.js →
    // payment_intents → webhook). Never looked up from the catalogue here.
    const img = it.imgSrc && /^https:\/\//.test(it.imgSrc)
      ? `<img class="order-item-img" src="${escapeHtml(it.imgSrc)}" alt="" loading="lazy">`
      : `<span class="order-item-img order-item-img--none" aria-hidden="true"></span>`;
    return `
      <li class="order-item">
        ${img}
        <span class="order-item-qty">${escapeHtml(String(it.quantity || 1))}×</span>
        <span class="order-item-main">
          <span class="order-item-title">${escapeHtml(it.productTitle || 'Untitled product')}</span>
          ${it.kreatorId ? `<span class="order-item-maker">Kreator: ${escapeHtml(it.storeName || 'an independent maker')}${!it.lesson && it.shipBy && ['pending', 'processing'].includes(String(it.orderStatus || '').toLowerCase())
            ? ` · ships by ${escapeHtml(new Date(it.shipBy).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' }))} (PT)${it.makerShipState === 'late' || Date.parse(it.shipBy) < Date.now() ? ' · LATE' : ''}` : ''}${!it.lesson && it.trackingNumber ? ` · tracking ${escapeHtml(it.trackingNumber)}` : ''}</span>` : ''}
          ${it.refundedCents > 0 ? `<span class="order-item-variant">Refunded ${escapeHtml(money(it.refundedCents, currency))}</span>` : ''}
          <span class="order-item-variant">${it.lesson
            ? `Lesson · ${escapeHtml(it.lesson.label || '')} · ${escapeHtml(it.lesson.format === 'online' ? 'Online' : (it.lesson.area || 'In person'))}`
            : (variant || 'No size / gender recorded')}</span>
          ${lineRefund}
        </span>
        <span class="order-item-money">${escapeHtml(money(it.lineTotalCents, currency))}</span>
      </li>`;
  }).join('');

  const address = shipment.shippingAddressMissing || !shipment.shippingAddress
    ? `<div class="order-address order-address--missing">
         <div class="order-block-label">Ship to</div>
         <p class="order-address-alert">No shipping address on this order — it cannot be shipped from here.
         Open the payment in the Stripe dashboard to find or request an address.</p>
       </div>`
    : `<div class="order-address">
         <div class="order-block-head">
           <div class="order-block-label">Ship to</div>
           <button type="button" class="order-copy" data-action="copy-address" data-id="${jsAttr(id)}">Copy</button>
         </div>
         <address class="order-address-body">${addressLines(shipment.shippingAddress).map((l) => escapeHtml(l)).join('<br>')}</address>
       </div>`;

  const tracking = shipment.trackingNumber
    ? `<div class="order-tracking">
         <span class="order-block-label">Tracking</span>
         <span class="order-tracking-value">${escapeHtml([shipment.carrier, shipment.trackingNumber].filter(Boolean).join(' · '))}</span>
         ${safeHttpsUrl(shipment.trackingUrl)
           ? `<a class="order-tracking-link" href="${escapeHtml(shipment.trackingUrl)}" target="_blank" rel="noopener">Track ↗</a>`
           : ''}
       </div>`
    : '';

  return `
    <article class="order-card order-card--${escapeHtml(status)}" data-card-id="${jsAttr(id)}">
      <div class="order-head">
        <div class="order-head-text">
          <h3 class="order-title">${shipment.orderNumber ? `${single ? `<span class="order-number">${escapeHtml(shipment.orderNumber)}</span>` : `<a class="order-number" href="#/orders/${encodeURIComponent(id)}">${escapeHtml(shipment.orderNumber)}</a>`} · ` : ''}${escapeHtml(String(shipment.unitCount || items.length || 0))} item${(shipment.unitCount || 0) === 1 ? '' : 's'} · ${escapeHtml(money(shipment.orderTotalCents, currency))}</h3>
          <div class="order-sub">${escapeHtml(shipment.customerEmail || 'No email on file')}</div>
          <div class="order-sub order-sub--muted">${escapeHtml(dateTime(shipment.paidAt || shipment.createdAt))}</div>
        </div>
        <div class="order-badges">
          ${statusBadge(status)}
          ${shipment.mode && shipment.mode !== 'live' ? `<span class="badge badge-warning order-status">${shipment.mode === 'test' ? 'Test payment' : 'Live or test not recorded'}</span>` : ''}
          ${['held', 'no_address', 'mixed'].includes(workOf(shipment)) ? `<span class="badge badge-error order-status">${escapeHtml(WORK[workOf(shipment)])}</span>` : ''}
          ${refundBadge(shipment)}
        </div>
      </div>

      <div class="order-block">
        <div class="order-block-label">Pack</div>
        ${shipment.expectedItems && shipment.expectedItems !== items.length ? `<div class="sk-notice is-error" role="alert"><span>The payment covered ${shipment.expectedItems} lines and ${items.length} are recorded. Check it in Stripe before packing.</span></div>` : ''}
        <ul class="order-items">${rows || '<li class="order-item order-item--empty">No line items recorded.</li>'}</ul>
      </div>

      ${address}
      ${tracking}

      <div class="order-meta">
        <span class="order-meta-item" title="Payment intent">${escapeHtml(id)}</span>
        ${shipment.customerPhone ? `<span class="order-meta-sep">•</span><span class="order-meta-item">${escapeHtml(shipment.customerPhone)}</span>` : ''}
      </div>

      ${actionsFor(shipment, status, id)}
      ${shipForm(shipment, id)}
      ${delayForm(shipment, id)}
      ${cancelForm(shipment, id)}
      ${refundForm(shipment, id)}
    </article>
  `;
}

function refundBadge(shipment) {
  const refunded = Number(shipment.refundedCents) || 0;
  if (refunded <= 0) return '';
  const full = shipment.paymentStatus === 'refunded';
  return `<span class="badge badge-error order-status">${full ? 'Refunded' : `Refunded ${escapeHtml(money(refunded, shipment.currency || 'usd'))}`}</span>`;
}

function cancelForm(shipment, id) {
  const left = Math.max(0, (Number(shipment.orderTotalCents) || 0) - (Number(shipment.refundedCents) || 0));
  return `
    <div class="order-ship-form order-cancel-form" hidden>
      <label class="order-field">
        <span class="order-field-label">${/^cs_/.test(String(id)) ? 'Reason (optional; sent to the finder and kept on the pick)' : 'Reason (optional, kept on the order)'}</span>
        <textarea class="order-cancel-reason" rows="2" maxlength="300" placeholder="e.g. customer asked before it shipped"></textarea>
      </label>
      <p class="order-delay-hint">${/^cs_/.test(String(id)) ? 'A free Kaayko Scouts piece: nothing was paid. Cancelling withdraws the pick, cancels its lines, gives the month\'s slot back and emails the finder the reason below.'
        : left > 0
        ? `${escapeHtml(money(left, shipment.currency || 'usd'))} goes back to the card through Stripe. Every line is marked cancelled now; the customer gets a refund email when Stripe confirms.`
        : 'Nothing left to refund; the lines are marked cancelled.'}</p>
      <div class="order-actions">
        <button type="button" class="btn btn-danger" data-action="cancel-confirm" data-id="${jsAttr(id)}">Cancel &amp; refund</button>
        <button type="button" class="btn btn-secondary" data-action="cancel-close" data-id="${jsAttr(id)}">Keep the order</button>
      </div>
    </div>`;
}

function refundForm(shipment, id) {
  const left = Math.max(0, (Number(shipment.orderTotalCents) || 0) - (Number(shipment.refundedCents) || 0));
  return `
    <div class="order-ship-form order-refund-form" hidden>
      <label class="order-field">
        <span class="order-field-label">Amount (blank = everything left, ${escapeHtml(money(left, shipment.currency || 'usd'))})</span>
        <input type="number" class="order-refund-amount" min="0.01" max="${(left / 100).toFixed(2)}" step="0.01" placeholder="${(left / 100).toFixed(2)}">
      </label>
      <label class="order-field">
        <span class="order-field-label">Reason (optional, kept on the order)</span>
        <textarea class="order-refund-reason" rows="2" maxlength="300" placeholder="e.g. returned unworn, refunded item price"></textarea>
      </label>
      <p class="order-delay-hint">Through Stripe, back to the card. The order record and the customer's email follow when Stripe confirms.</p>
      <div class="order-actions">
        <button type="button" class="btn btn-danger" data-action="refund-confirm" data-id="${jsAttr(id)}">Refund</button>
        <button type="button" class="btn btn-secondary" data-action="refund-close" data-id="${jsAttr(id)}">Back</button>
      </div>
    </div>`;
}

function actionsFor(shipment, status, id) {
  const canShip = !shipment.shippingAddressMissing && Boolean(shipment.shippingAddress) && workOf(shipment) !== 'held';
  const buttons = [];

  if (status === 'pending') {
    buttons.push(btn('btn-secondary', 'Start packing', { action: 'status', status: 'processing', id }));
  }
  // A lesson only: no parcel. A buyer who cancels 48+ hours before gets a full refund.
  // A maker's pieces only: the maker ships; Kaayko steps in only to call it off.
  if (status === 'booked' || status === 'maker' || status === 'maker_late') {
    buttons.push(btn('btn-danger', 'Cancel & refund', { action: 'cancel-open', id }));
  }
  if (status === 'pending' || status === 'processing' || status === 'mixed') {
    buttons.push(canShip
      ? btn('btn-success', 'Mark shipped', { action: 'ship-open', id })
      : btn('btn-secondary', 'Mark shipped', { action: 'ship-open', id }, true));
    // A Kaayko Scouts pick ($0, keyed cs_…): the delay notice speaks of refunds, so not for it.
    if (!/^cs_/.test(String(id))) buttons.push(btn('btn-secondary', 'Running late', { action: 'delay-open', id }));
    buttons.push(btn('btn-danger', /^cs_/.test(String(id)) ? 'Cancel (withdraw pick)' : 'Cancel & refund', { action: 'cancel-open', id }));
  }
  const refundable = Math.max(0, (Number(shipment.orderTotalCents) || 0) - (Number(shipment.refundedCents) || 0)) > 0;
  if (status === 'shipped') {
    buttons.push(btn('btn-success', 'Mark delivered', { action: 'status', status: 'delivered', id }));
    buttons.push(btn('btn-secondary', 'Mark returned', { action: 'status', status: 'returned', id }));
    if (refundable) buttons.push(btn('btn-secondary', 'Refund', { action: 'refund-open', id }));
  }
  if (status === 'delivered' || status === 'returned') {
    if (status === 'delivered') buttons.push(btn('btn-secondary', 'Mark returned', { action: 'status', status: 'returned', id }));
    if (refundable) buttons.push(btn('btn-secondary', 'Refund', { action: 'refund-open', id }));
  }

  if (!buttons.length) return '';
  return `<div class="order-actions">${buttons.join('')}</div>`;
}

function btn(cls, label, data, disabled = false) {
  const attrs = Object.entries(data)
    .map(([k, v]) => `data-${k}="${jsAttr(v)}"`)
    .join(' ');
  return `<button type="button" class="btn ${cls}" ${attrs}${disabled ? ' disabled title="On hold, or no shipping address"' : ''}>${escapeHtml(label)}</button>`;
}

function delayForm(shipment, id) {
  const told = shipment.estimatedDelivery
    ? `<p class="order-delay-note">Customer has been told to expect shipping by <strong>${escapeHtml(String(shipment.estimatedDelivery).slice(0, 10))}</strong>.</p>`
    : '';
  const canEmail = Boolean(shipment.customerEmail);
  return `
    ${told}
    <div class="order-ship-form order-delay-form" hidden>
      <label class="order-field">
        <span class="order-field-label">New expected ship date</span>
        <input type="date" class="order-delay-date" required>
      </label>
      <label class="order-field">
        <span class="order-field-label">Reason (optional, goes in the email)</span>
        <textarea class="order-delay-reason" rows="2" maxlength="300" placeholder="e.g. the print run was delayed at the supplier"></textarea>
      </label>
      <p class="order-delay-hint">${canEmail
        ? 'The customer gets an email with the new date and a one-click choice: keep the order, or cancel for a full refund.'
        : 'No customer email on this order — the date will be recorded but nothing can be sent.'}</p>
      <div class="order-ship-actions">
        <button type="button" class="btn btn-secondary" data-action="delay-confirm" data-id="${jsAttr(id)}">Send delay notice</button>
        <button type="button" class="btn btn-secondary" data-action="delay-cancel" data-id="${jsAttr(id)}">Back</button>
      </div>
    </div>`;
}

function shipForm(shipment, id) {
  if (shipment.shippingAddressMissing || !shipment.shippingAddress) return '';
  const options = ['', ...CARRIERS]
    .map((c) => `<option value="${jsAttr(c)}">${escapeHtml(c || 'Carrier…')}</option>`)
    .join('');
  return `
    <div class="order-ship-form" hidden>
      <label class="order-field">
        <span class="order-field-label">Tracking number</span>
        <input type="text" class="order-tracking-input" inputmode="latin" autocomplete="off" placeholder="e.g. 9400 1000 0000 0000 0000 00">
      </label>
      <label class="order-field">
        <span class="order-field-label">Carrier</span>
        <select class="order-carrier-select">${options}</select>
      </label>
      <label class="order-check">
        <input type="checkbox" class="order-notify-check" checked>
        <span>Email the customer their tracking number</span>
      </label>
      <div class="order-ship-actions">
        <button type="button" class="btn btn-success" data-action="ship-confirm" data-id="${jsAttr(id)}">Confirm shipped</button>
        <button type="button" class="btn btn-secondary" data-action="ship-cancel" data-id="${jsAttr(id)}">Back</button>
      </div>
    </div>`;
}

function statusBadge(status) {
  const map = {
    pending:    'badge-warning',
    processing: 'badge-info',
    shipped:    'badge-success',
    booked:     'badge-info',
    delivered:  'badge-success',
    returned:   'badge-error',
    cancelled:  'badge-error',
    mixed:      'badge-warning',
    maker:      'badge-info',
    maker_late: 'badge-error'
  };
  const cls = map[status] || 'badge-info';
  return `<span class="badge ${cls} order-status">${escapeHtml(STATUS_LABELS[status] || status)}</span>`;
}

// ---------------------------------------------------------------------------
// Sidebar badge
// ---------------------------------------------------------------------------

/** Show the count of orders still waiting to be packed on the nav item. */
export function updateOrdersBadge(count) {
  const badge = document.getElementById('orders-badge');
  if (!badge) return;
  const n = Number(count) || 0;
  if (n > 0) {
    badge.textContent = String(n);
    badge.hidden = false;
  } else {
    badge.textContent = '';
    badge.hidden = true;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function findShipment(parentOrderId) {
  return shipments.find((s) => s.parentOrderId === parentOrderId) || null;
}

/**
 * Effective status of a whole order. The grouped payload takes `orderStatus`
 * from the first line item, but the API can move items individually, so an
 * order whose items disagree is reported as `mixed` rather than pretending.
 */
function statusOf(shipment) {
  const all = Array.isArray(shipment && shipment.items) ? shipment.items : [];
  // A lesson beside goods stays 'booked' for good: the goods say where the order is.
  // Kaayko's own goods say it first; a maker ships theirs (27 Oct 2026), so an order of
  // maker pieces only is 'maker' until shipped — or 'maker_late' past its ship-by date.
  const goods = all.filter((i) => !i.lesson);
  const house = goods.filter((i) => !i.kreatorId);
  const items = house.length ? house : goods.length ? goods : all;
  if (!house.length && goods.length) {
    const open = goods.filter((i) => ['pending', 'processing', ''].includes(String(i.orderStatus || '').toLowerCase()));
    if (open.length) {
      const late = open.some((i) => i.makerShipState === 'late' || (i.shipBy && Date.parse(i.shipBy) < Date.now()));
      return late ? 'maker_late' : 'maker';
    }
  }
  const statuses = [...new Set(items.map((i) => String(i.orderStatus || '').toLowerCase()).filter(Boolean))];
  if (statuses.length === 1) return statuses[0];
  if (statuses.length > 1) return 'mixed';
  return String((shipment && shipment.orderStatus) || 'pending').toLowerCase();
}

function applyLocalStatus(parentOrderId, status, extra) {
  const shipment = findShipment(parentOrderId);
  if (!shipment) return;
  shipment.orderStatus = status;
  // The API moves a lesson only when the whole order is cancelled.
  if (Array.isArray(shipment.items)) shipment.items.forEach((i) => { if ((!i.lesson && !i.kreatorId) || status === 'cancelled') i.orderStatus = status; });
  if (!shipment.items?.some((i) => !i.lesson && !i.kreatorId && ['pending', 'processing'].includes(i.orderStatus))) load({ quiet: true });   // what it waits on now is the server's to say
  if (extra) Object.assign(shipment, extra);
}

function needsActionCount() {
  return shipments.filter((s) => needsAction(s)).length;
}
function setCardBusy(card, busy) {
  if (!card) return;
  card.classList.toggle('is-busy', busy);
  card.querySelectorAll('button[data-action]').forEach((b) => { b.disabled = busy; });
}

/** Address lines in label order. Returned as an array so the copy is clean. */
function addressLines(addr) {
  if (!addr) return [];
  return [
    addr.name,
    addr.line1,
    addr.line2,
    [addr.city, addr.state, addr.postal_code].filter((v) => v != null && String(v).trim() !== '').join(', '),
    addr.country
  ].filter((v) => v != null && String(v).trim() !== '').map((v) => String(v));
}

function money(cents, currency) {
  const n = Number(cents);
  if (!Number.isFinite(n)) return '—';
  const code = String(currency || 'usd').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(n / 100);
  } catch (_) {
    return `${(n / 100).toFixed(2)} ${code}`;
  }
}

function dateTime(ts) {
  const ms = toMillis(ts);
  if (!ms) return 'Date unknown';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'
  });
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts._seconds) return ts._seconds * 1000;
  if (ts.seconds) return ts.seconds * 1000;
  const t = new Date(ts).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Only ever put a plain https URL in an href. */
function safeHttpsUrl(url) {
  return typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(url.trim());
}

/**
 * Escape a value for use inside a CSS attribute selector. Payment intent ids
 * are Stripe-generated (`pi_...`), but this is data from the network, so it is
 * quoted rather than trusted.
 */
function cssEscape(value) {
  const s = String(value == null ? '' : value);
  if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(s);
  return s.replace(/["\\\]]/g, '\\$&');
}
