/**
 * Smart Links Enterprise - Utility Functions
 * Helper functions used across the application
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/**
 * Safe in text AND inside a quoted attribute. The old version (textContent → innerHTML)
 * left quotes alone, so value="${escapeHtml('Abe "Heritage" Tee')}" loaded as `Abe ` and
 * a save would have stored that (23 Dec 2026).
 */
export function escapeHtml(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

export function jsAttr(v){ return String(v == null ? '' : v).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'&quot;').replace(/</g,'&lt;'); }

/** The viewer's IANA time zone, UTC when the browser cannot say. */
export function browserTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; } }

export function formatDate(timestamp) {
  if (!timestamp) return '-';
  const date = timestamp._seconds ? new Date(timestamp._seconds * 1000) : new Date(timestamp);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function isExpired(expiresAt) {
  if (!expiresAt) return false;
  const date = expiresAt._seconds ? new Date(expiresAt._seconds * 1000) : new Date(expiresAt);
  return date < new Date();
}

export function isExpiringSoon(expiresAt) {
  if (!expiresAt) return false;
  const date = expiresAt._seconds ? new Date(expiresAt._seconds * 1000) : new Date(expiresAt);
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  return date > new Date() && (date - new Date()) < sevenDays;
}

export function getStatusBadge(link) {
  if (!link.enabled) return '<span class="badge badge-error">Disabled</span>';
  if (isExpired(link.expiresAt)) return '<span class="badge badge-error">Expired</span>';
  if (isExpiringSoon(link.expiresAt)) return '<span class="badge badge-warning">Expiring</span>';
  return '<span class="badge badge-success">Active</span>';
}

export function getRowClass(link) {
  if (!link.enabled) return 'row-disabled';
  if (isExpired(link.expiresAt)) return 'row-expired';
  if (isExpiringSoon(link.expiresAt)) return 'row-expiring';
  return '';
}

export function showSuccess(message, duration = 4000) {
  showToast(message, 'success', duration);
}

// An error stays until it is closed: a refusal that faded after 5 s left the owner
// not knowing why approving a seller failed (28 Oct 2026).
export function showError(message, duration = 0) {
  showToast(message, 'error', duration);
}

export function showInfo(message, duration = 3000) {
  showToast(message, 'info', duration);
}

export function showToast(message, type = 'info', duration = 3000) {
  // Create toast container if it doesn't exist
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  
  // Create toast element
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  
  // Icon based on type
  const icons = {
    success: '✓',
    error: '✕',
    warning: '⚠',
    info: 'ℹ'
  };
  
  toast.innerHTML = `
    <div class="toast-icon">${icons[type] || icons.info}</div>
    <div class="toast-message">${escapeHtml(message)}</div>
    <button type="button" class="toast-close" aria-label="Close">×</button>
  `;
  toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
  
  // Good news replaces older good news ("hidden" above "showing" says two things); an error stays until read.
  if (type !== 'error') container.querySelectorAll('.toast:not(.toast-error)').forEach((old) => old.remove());
  container.appendChild(toast);
  
  // Trigger animation
  setTimeout(() => toast.classList.add('toast-show'), 10);
  
  // Auto remove (0 = until closed), never before a long message can be read.
  if (duration > 0) {
    setTimeout(() => {
      toast.classList.remove('toast-show');
      setTimeout(() => toast.remove(), 300);
    }, Math.max(duration, 2000 + String(message).length * 45));
  }
}

export function generateQRCodeURL(url, size = 512) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(url)}`;
}

export function timeAgo(date) {
  if (!date) return 'Never';
  const seconds = Math.floor((new Date() - date) / 1000);
  
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  if (seconds < 2592000) return `${Math.floor(seconds / 604800)}w ago`;
  return formatDate(date);
}

export function updateStat(id, value) {
  const el = document.getElementById(`stat-${id}`);
  if (el) el.textContent = value;
}

export function calculateConversionRate(stats) {
  if (!stats.totalLinks || stats.totalLinks === 0) return '0%';
  const enabledRate = ((stats.enabledLinks || 0) / stats.totalLinks) * 100;
  return `${enabledRate.toFixed(1)}%`;
}

export function copyToClipboard(text, successMessage = 'Copied to clipboard!') {
  return navigator.clipboard.writeText(text).then(() => {
    showSuccess(successMessage);
    return true;
  }).catch((err) => {
    console.error('Failed to copy:', err);
    showError('Failed to copy to clipboard');
    return false;
  });
}
