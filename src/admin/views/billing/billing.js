/**
 * Billing View Module
 * Subscription management and payment handling
 */

import { CONFIG, AUTH, utils, STATE } from '../../js/kortex-core.js';
import { apiFetch } from '../../js/config.js';
import { askYes } from '../../js/ask.js';
// Plan configurations
const PLANS = {
  starter: {
    name: 'Starter',
    price: 0,
    links: 25,
    clicks: Infinity,
    features: ['25 smart links', 'Basic analytics', 'Standard QR codes', 'Email support'],
    stripePriceId: null
  },
  pro: {
    name: 'Pro',
    price: 29,
    links: 500,
    clicks: Infinity,
    features: ['500 smart links', 'Advanced analytics', 'Branded QR codes', 'Priority support', '1 custom domain', 'API access (5K/mo)'],
    stripePriceId: 'price_pro_monthly'
  },
  business: {
    name: 'Business',
    price: 99,
    links: 2500,
    clicks: Infinity,
    features: ['2,500 smart links', 'Team analytics', 'White-label QR', 'Dedicated support', '5 custom domains', 'API access (25K/mo)'],
    stripePriceId: 'price_business_monthly'
  },
  enterprise: {
    name: 'Enterprise',
    price: null,
    links: Infinity,
    clicks: Infinity,
    features: ['Unlimited links', 'Enterprise analytics', 'Full customization', '24/7 support + SLA', 'Unlimited domains', 'Unlimited API'],
    stripePriceId: null
  }
};

// Current subscription state
let currentPlan = 'starter';
// 'contact' until the server says otherwise: a paid plan is agreed with a person, and the server refuses a new checkout.
let salesMode = 'contact';

/**
 * Initialize billing view
 */
export async function init(state) {
  
  // Load HTML template
  await loadBillingHTML();
  
  // Back from Stripe Checkout: turn the plan on now rather than waiting for the webhook
  await confirmReturnFromCheckout();
  
  try {
    const res = await apiFetch('/billing/config');
    salesMode = res && res.ok && (await res.json()).salesMode === 'self_serve' ? 'self_serve' : 'contact';
  } catch (_) { salesMode = 'contact'; }
  const top = document.getElementById('upgrade-btn');
  if (top) top.textContent = salesMode === 'self_serve' ? 'Upgrade plan' : 'Contact us';

  // Load current subscription
  await loadSubscription();
  
  setupEventListeners();
}

/**
 * Stripe returns the buyer to ?billing=success&session_id=cs_…  The server reads
 * that session from Stripe and, if it is paid and for this workspace, switches
 * the plan on, so the pricing page's "the plan is on at once" holds even when the
 * webhook is slow. The query is then removed so a reload does not repeat it.
 */
async function confirmReturnFromCheckout() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('billing') !== 'success' || !params.get('session_id')) return;
  try {
    const res = await apiFetch('/billing/confirm-checkout', {
      method: 'POST',
      body: JSON.stringify({ sessionId: params.get('session_id') })
    });
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res && res.ok && data.success) {
      const name = PLANS[data.plan]?.name || data.plan;
      utils.showSuccess(`Payment received. ${name} is on.`);
    } else if (data.code === 'NOT_PAID') {
      utils.showInfo('Payment is still processing. Your plan switches on as soon as Stripe confirms it.');
    } else {
      utils.showError('We could not confirm that payment. If you were charged, write to kortex@kaayko.com.');
    }
  } catch (err) {
    console.error('Confirm checkout failed:', err);
  } finally {
    params.delete('billing');
    params.delete('session_id');
    const q = params.toString();
    history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
  }
}

/**
 * Load billing HTML template
 */
async function loadBillingHTML() {
  const container = document.getElementById('billing-view');
  if (!container) return;
  
  try {
    const response = await fetch('views/billing/billing');
    if (response.ok) {
      const html = await response.text();
      container.innerHTML = html;
    } else {
      container.innerHTML = '<div class="error">Failed to load billing view</div>';
    }
  } catch (err) {
    console.error('Failed to load billing HTML:', err);
    container.innerHTML = '<div class="error">Failed to load billing view</div>';
  }
}

/**
 * Load current subscription details
 */
async function loadSubscription() {
  
  try {
    // Try to get subscription from API
    const res = await apiFetch('/billing/subscription');
    
    if (res && res.ok) {
      const data = await res.json();
      if (data.success && data.subscription) {
        currentPlan = data.subscription.plan || 'starter';
        renderCurrentPlan(data.subscription);
        return;
      }
    }
    
    throw new Error('no plan in the answer');

  } catch (err) {
    console.error('Failed to load subscription:', err);
    // Unknown is not Starter: say so, and offer nothing that could change a plan we cannot see.
    currentPlan = null;
    document.getElementById('current-plan-card').innerHTML = '<p role="alert">Your plan could not be read. Nothing has changed.</p><button type="button" class="btn-secondary" id="plan-retry">Try again</button>';
    document.getElementById('plan-retry').addEventListener('click', () => init(STATE));
    document.querySelectorAll('.plan-option-badge').forEach((b) => b.remove());
    document.querySelectorAll('#upgrade-btn, .plan-btn:not([data-action="contact"])').forEach((b) => { b.disabled = true; });
    document.querySelectorAll('.current-plan-btn').forEach((b) => { b.textContent = 'Unavailable'; });
  }
}

/**
 * Render current plan details
 */
function renderCurrentPlan(subscription) {
  const plan = PLANS[subscription.plan] || PLANS.starter;
  
  // Update plan badge
  const badge = document.getElementById('plan-badge');
  if (badge) {
    badge.textContent = plan.name.toUpperCase();
    badge.className = `plan-badge plan-badge-${subscription.plan}`;
  }
  
  // Update plan name
  const nameEl = document.getElementById('plan-name');
  if (nameEl) {
    nameEl.textContent = `${plan.name} Plan`;
  }
  
  // Update price
  const priceEl = document.getElementById('plan-price');
  if (priceEl) {
    priceEl.textContent = plan.price === 0 ? 'Free' : `$${plan.price}`;
  }
  
  // Update features
  const featuresEl = document.getElementById('plan-features');
  if (featuresEl) {
    featuresEl.innerHTML = plan.features.map(f => `
      <div class="feature-item">✓ ${f}</div>
    `).join('');
  }
  
  // Update usage
  const linksUsed = subscription.linksUsed || 0;
  const linksLimit = plan.links;
  const linksPercent = linksLimit === Infinity ? 0 : Math.min(100, (linksUsed / linksLimit) * 100);
  
  const linksUsageFill = document.getElementById('links-usage-fill');
  const linksUsageCount = document.getElementById('links-usage-count');
  if (linksUsageFill) {
    linksUsageFill.style.width = `${linksPercent}%`;
    linksUsageFill.className = `usage-fill ${linksPercent > 80 ? 'warning' : ''} ${linksPercent > 95 ? 'danger' : ''}`;
  }
  if (linksUsageCount) {
    linksUsageCount.textContent = `${linksUsed} / ${linksLimit === Infinity ? '∞' : linksLimit}`;
  }
  
  const clicksUsed = subscription.clicksUsed || 0;
  const clicksLimit = plan.clicks;
  const clicksUsageCount = document.getElementById('clicks-usage-count');
  if (clicksUsageCount) {
    clicksUsageCount.textContent = `${clicksUsed.toLocaleString()} / ${clicksLimit === Infinity ? '∞' : clicksLimit.toLocaleString()}`;
  }
  
  // Update plan buttons
  updatePlanButtons(subscription.plan);
}

/**
 * Update plan selection buttons
 */
function updatePlanButtons(currentPlanId) {
  const planOptions = document.querySelectorAll('.plan-option');
  planOptions.forEach(option => {
    const planId = option.dataset.plan;
    const btn = option.querySelector('.plan-btn');
    const badge = option.querySelector('.plan-option-badge');
    
    if (planId === currentPlanId) {
      option.classList.add('current');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Current Plan';
        btn.className = 'btn-secondary plan-btn current-plan-btn';
      }
      if (!badge) {
        const newBadge = document.createElement('span');
        newBadge.className = 'plan-option-badge';
        newBadge.textContent = 'CURRENT';
        option.querySelector('.plan-option-header').appendChild(newBadge);
      }
    } else {
      option.classList.remove('current');
      if (btn && planId !== 'enterprise') {
        btn.disabled = false;
        btn.className = 'btn-primary plan-btn';
        
        // Check if upgrade or downgrade
        const currentPlanIndex = Object.keys(PLANS).indexOf(currentPlanId);
        const thisPlanIndex = Object.keys(PLANS).indexOf(planId);
        
        if (thisPlanIndex > currentPlanIndex) {
          btn.textContent = salesMode === 'self_serve' ? `Upgrade to ${PLANS[planId].name}` : 'Contact us';
          btn.dataset.action = salesMode === 'self_serve' ? 'upgrade' : 'contact';
        } else {
          btn.textContent = `Downgrade to ${PLANS[planId].name}`;
          btn.dataset.action = 'downgrade';
        }
      }
      if (badge) badge.remove();
    }
  });
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
  // Upgrade button in header
  const upgradeBtn = document.getElementById('upgrade-btn');
  if (upgradeBtn) {
    upgradeBtn.addEventListener('click', () => (salesMode === 'self_serve' ? startCheckout('pro') : contactUs()));
  }
  
  // Plan buttons - use event delegation for reliability
  const plansGrid = document.getElementById('plans-grid');
  if (plansGrid) {
    plansGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.plan-btn');
      if (!btn || btn.disabled) return;
      
      const action = btn.dataset.action;
      const plan = btn.dataset.plan || btn.closest('.plan-option')?.dataset.plan;
      
      if (action === 'upgrade' && plan) {
        startCheckout(plan);
      } else if (action === 'downgrade' && plan) {
        confirmDowngrade(plan);
      } else if (action === 'contact') {
        contactUs();
      }
    });
  }
}

/** Pay by card, where that is open: Stripe's own page takes it from here. */
async function startCheckout(planId) {
  try {
    const res = await apiFetch('/billing/create-checkout', { method: 'POST', body: JSON.stringify({ planId }) });
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res && res.ok && data.url) { window.location.href = data.url; return; }
    if (data.code === 'CONTACT_REQUIRED') { contactUs(); return; }
    throw new Error(data.error || 'no checkout address in the answer');
  } catch (err) {
    console.error('Checkout failed:', err);
    utils.showError('The payment page could not be opened. Nothing was charged.');
  }
}

/** The one form for anything beyond the plan you have; it waits in Operate → Business inquiries. */
function contactUs() { window.open('https://kaay.link/?from=billing#connect', '_blank', 'noopener'); }

/**
 * Confirm downgrade
 */
async function confirmDowngrade(planId) {
  const plan = PLANS[planId];
  
  if (await askYes(`Move down to ${plan.name}?`, { body: 'It starts at the end of the period you have paid for.', ok: `Move to ${plan.name}` })) {
    processDowngrade(planId);
  }
}

/**
 * Process downgrade
 */
async function processDowngrade(planId) {
  try {
    const res = await apiFetch('/billing/downgrade', {
      method: 'POST',
      body: JSON.stringify({ planId })
    });
    
    if (res && res.ok) {
      utils.showSuccess(`Successfully scheduled downgrade to ${PLANS[planId].name} plan`);
      await loadSubscription();
    } else {
      throw new Error('Failed to process downgrade');
    }
  } catch (err) {
    console.error('Downgrade failed:', err);
    utils.showError('Failed to process downgrade. Please contact support.');
  }
}
