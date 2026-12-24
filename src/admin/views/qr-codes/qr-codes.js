/**
 * QR Codes View Module
 * Displays QR codes for all links in a gallery view
 * Supports branded QR (custom colors, logo) for Pro+ tenants
 */

import { STATE, CONFIG, AUTH, utils } from '../../js/kortex-core.js';
import { apiFetch } from '../../js/config.js';

let brandedQREnabled = false;

/** The same managed code everywhere: the link's own address plus the mark that tells a scan from a tap. */
const qrSrc = (code, size = 512) => `${CONFIG.API_BASE}/qr/${encodeURIComponent(code)}.png?size=${size}`;
const linkUrl = (link, code) => link?.shortUrl || `https://kaay.link/${code}`;

/**
 * Initialize QR Codes view
 */
export async function init(state) {
  brandedQREnabled = await checkBrandedQRAccess();
  initBrandedControls();
  await loadQRCodes();
}

async function checkBrandedQRAccess() {
  try {
    const res = await apiFetch('/billing/subscription');
    if (!res || !res.ok) return false;
    const data = await res.json();
    const plan = data.subscription?.plan || 'starter';
    return ['pro', 'business', 'enterprise'].includes(plan);
  } catch { return false; }
}

function initBrandedControls() {
  const controls = document.getElementById('qr-branded-controls');
  if (!controls) return;
  if (brandedQREnabled) {
    controls.style.display = 'flex';
  } else {
    controls.style.display = 'none';
  }
}

/**
 * Load QR codes for all links
 */
async function loadQRCodes() {
  const gallery = document.getElementById('qr-gallery');
  const empty = document.getElementById('qr-empty');
  
  if (!gallery) return;
  
  // Load links if not already loaded
  if (STATE.links.length === 0) {
    try {
      const res = await apiFetch('/kortex');
      const data = await res.json();
      
      if (data.success) {
        if (data.links) {
          STATE.links = data.links;
        } else if (data.short || data.structured) {
          STATE.links = [...(data.structured || []), ...(data.short || [])];
        }
      }
    } catch (err) {
      console.error('Failed to load links:', err);
    }
  }
  
  if (STATE.links.length === 0) {
    gallery.innerHTML = '';
    if (empty) empty.classList.remove('hidden');
    return;
  }
  
  if (empty) empty.classList.add('hidden');
  
  gallery.innerHTML = STATE.links.map(link => {
    const code = link.code || link.shortCode || link.id;
    const url = linkUrl(link, code);
    const dark = ['held', 'blocked'].includes(link.status);     // no code exists for these until they are approved
    const isActive = link.enabled !== false;
    
    return `
      <div class="qr-card">
        <div class="qr-card-image">
          ${dark ? '<p>No code until this link is approved in Operate.</p>' : `<img src="${qrSrc(code)}" alt="QR code for ${utils.escapeHtml(url)}" loading="lazy">`}
          
          <!-- URL Overlay - Shows on Hover -->
          <div class="qr-url-overlay">
            <div class="qr-url-label">Short URL</div>
            <div class="qr-url-display">${utils.escapeHtml(url)}</div>
          </div>
        </div>
        
        <div class="qr-card-content">
          <h4 class="qr-card-title">${utils.escapeHtml(link.title || 'Untitled')}</h4>
          <div class="qr-card-code">${utils.escapeHtml(code)}</div>
          <div class="qr-card-stats">
            <span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M12 16v-4"></path>
                <path d="M12 8h.01"></path>
              </svg>
              ${link.clickCount || 0} clicks, all time
            </span>
            <span style="color: ${isActive ? '#4ade80' : '#94a3b8'};">
              ${isActive ? '✓ Active' : '✗ Disabled'}
            </span>
          </div>
        </div>
        
        <div class="qr-card-actions">
          <button class="qr-action-btn primary" onclick="window.downloadQRCode('${utils.jsAttr(code)}')" ${dark ? 'disabled' : ''} title="Download QR code">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
            Download QR
          </button>
          
          <button class="qr-action-btn" onclick="window.copyLink('${utils.jsAttr(code)}')" title="Copy Short URL">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            Copy
          </button>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * Show QR code sidebar with details
 */
export function showQRSidebar(code) {
  const link = STATE.links.find(l => (l.code || l.shortCode || l.id) === code);
  if (!link) {
    utils.showError('That link is no longer in the list. Reload the page.');
    return;
  }
  
  const sidebar = document.getElementById('qr-sidebar');
  const body = document.getElementById('qr-sidebar-body');
  
  const url = linkUrl(link, code);
  const destinations = link.destinations || {};
  
  body.innerHTML = `
    <div class="qr-display">
      <img src="${qrSrc(code)}" alt="QR code for ${utils.escapeHtml(url)}">
      
      <div class="qr-info">
        <div class="qr-info-item">
          <div class="qr-info-label">Short Link</div>
          <div class="qr-info-value">${utils.escapeHtml(url)}</div>
        </div>
        
        <div class="qr-info-item">
          <div class="qr-info-label">Title</div>
          <div class="qr-info-value">${utils.escapeHtml(link.title || 'Untitled')}</div>
        </div>
        
        ${link.description ? `
        <div class="qr-info-item">
          <div class="qr-info-label">Description</div>
          <div class="qr-info-value">${utils.escapeHtml(link.description)}</div>
        </div>
        ` : ''}
        
        <div class="qr-info-item">
          <div class="qr-info-label">Clicks</div>
          <div class="qr-info-value">${link.clickCount || 0} total clicks</div>
        </div>
        
        <div class="qr-info-item">
          <div class="qr-info-label">Status</div>
          <div class="qr-info-value">${utils.getStatusBadge(link)}</div>
        </div>
      </div>
      
      <div class="qr-actions">
        <button class="btn btn-primary" onclick="window.downloadQRCode('${utils.jsAttr(code)}')">
          ⬇ Download QR Code
        </button>
        <button class="btn btn-secondary" onclick="window.copyLink('${utils.jsAttr(code)}')">
          📋 Copy Short URL
        </button>
      </div>
    </div>
  `;
  
  sidebar.classList.add('active');
}

/**
 * Close QR sidebar
 */
export function closeQRSidebar() {
  const sidebar = document.getElementById('qr-sidebar');
  sidebar.classList.remove('active');
}

/**
 * Download QR code as image
 */
export async function downloadQRCode(code) {
  try {
    const res = await fetch(qrSrc(code, 1024));
    if (!res.ok) throw new Error('This link has no QR code right now.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob()); a.download = `qr-${code}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) { utils.showError(err.message); }
}

/**
 * Copy link to clipboard
 */
export function copyLink(code) {
  const url = linkUrl(STATE.links.find((l) => (l.code || l.shortCode || l.id) === code), code);
  navigator.clipboard.writeText(url).then(() => {
    utils.showToast(`📋 Copied: ${url}`, 'success', 3000);
  }).catch(err => {
    utils.showError('Failed to copy link');
  });
}

// Make functions globally accessible for onclick handlers
window.showQRSidebar = showQRSidebar;
window.closeQRSidebar = closeQRSidebar;
window.downloadQRCode = downloadQRCode;
if (!window.copyLink) window.copyLink = copyLink;
