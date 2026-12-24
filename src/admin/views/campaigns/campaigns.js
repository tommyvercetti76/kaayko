/**
 * Campaign Management View Module
 * Handles campaign CRUD, lifecycle management, member management, and audit logs
 */

import { STATE, CONFIG, AUTH, utils, ui } from '../../js/kortex-core.js';
import { apiFetch } from '../../js/config.js';
import { escapeHtml, showError, showSuccess } from '../../js/utils.js';
import { askYes } from '../../js/ask.js';
let CURRENT_EDIT_CAMPAIGN = null;
let CURRENT_CAMPAIGNS = [];
let listenersBound = false;
const NEW_CAMPAIGN_DAYS = 14;

/**
 * Initialize Campaigns view
 */
export async function init(state) {
  
  initializeEventListeners();
  await loadCampaigns();
}

/**
 * Initialize all event listeners
 */
function initializeEventListeners() {
  // Idempotency guard: init() runs on every navigation to this view; without
  // this, each visit re-adds the listeners (esp. the #campaign-form submit
  // handler), causing duplicate POST /campaigns on a single submit.
  if (listenersBound) return;

  // Create campaign button
  document.getElementById('create-campaign-btn').addEventListener('click', openCreateModal);
  
  // Filter by status
  document.getElementById('campaign-filter-status').addEventListener('change', filterCampaigns);
  
  // Modal controls
  document.querySelectorAll('#campaigns-view .modal-close-btn').forEach(btn => {
    btn.addEventListener('click', function() {
      this.closest('.modal').style.display = 'none';
    });
  });
  
  document.querySelectorAll('#campaigns-view .modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', function() {
      this.closest('.modal').style.display = 'none';
    });
  });
  
  // Form submission
  document.getElementById('campaign-form').addEventListener('submit', handleSaveCampaign);
  document.getElementById('campaign-modal-cancel').addEventListener('click', closeCampaignModal);

  document.getElementById('members-content').addEventListener('click', (e) => {
    const b = e.target.closest('[data-member-out]');
    if (b) askYes(`Remove ${b.dataset.who}?`, { body: 'They lose access to this campaign.', ok: 'Remove', danger: true }).then((yes) => yes && memberChange(`/${encodeURIComponent(b.dataset.memberOut)}`, { method: 'DELETE' }, 'Removed.'));
  });
  document.getElementById('members-content').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target.elements;
    memberChange('', { method: 'POST', body: JSON.stringify({ email: f.email.value.trim(), role: f.role.value }) }, 'Added.');
  });
  // Opening a link from the list leaves this page, so its window closes first.
  document.getElementById('campaign-links-content').addEventListener('click', (e) => { if (e.target.closest('a[href^="#/links/"]')) document.getElementById('campaign-links-modal').style.display = 'none'; });

  listenersBound = true;
}

/**
 * Load all campaigns for the authenticated user
 */
async function loadCampaigns() {
  try {
    const container = document.getElementById('campaigns-list');
    container.innerHTML = '<div class="loading">Loading campaigns...</div>';
    
    const response = await apiFetch('/campaigns', {
      method: 'GET'
    });
    
    if (!response.ok) {
      throw new Error(`Failed to load campaigns: ${response.statusText}`);
    }
    
    const data = await response.json();
    const apiCampaigns = (data.campaigns || []).sort((a, b) => {
      const aCreated = parseCampaignDateMs(a.createdAt);
      const bCreated = parseCampaignDateMs(b.createdAt);
      return bCreated - aCreated;
    });

    if (apiCampaigns.length === 0) {
      CURRENT_CAMPAIGNS = await loadDerivedCampaignsFromLinks();
    } else {
      CURRENT_CAMPAIGNS = apiCampaigns;
    }
    
    displayCampaigns(CURRENT_CAMPAIGNS);
  } catch (error) {
    console.error('[Campaigns] Error loading campaigns:', error);
    document.getElementById('campaigns-list').innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">⚠️</div>
        <p>Error loading campaigns: ${escapeHtml(error.message)}</p>
        <button class="btn-primary" onclick="location.reload()">Retry</button>
      </div>
    `;
  }
}

/**
 * Display campaigns in table format
 */
function displayCampaigns(campaigns) {
  const container = document.getElementById('campaigns-list');
  
  if (!campaigns || campaigns.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📭</div>
        <p>No campaigns yet. Create one to get started!</p>
        <button class="btn-primary" id="empty-create-btn">Create Campaign</button>
      </div>
    `;
    document.getElementById('empty-create-btn').addEventListener('click', openCreateModal);
    return;
  }
  
  const table = document.createElement('table');
  table.innerHTML = `
    <thead>
      <tr>
        <th>Campaign</th>
        <th>Type</th>
        <th>Status</th>
        <th>Links</th>
        <th>Members</th>
        <th>Created</th>
        <th>Actions</th>
      </tr>
    </thead>
    <tbody>
      ${campaigns.map(campaign => createCampaignRow(campaign)).join('')}
    </tbody>
  `;
  
  container.innerHTML = '';
  container.appendChild(table);
  
  // Attach event listeners to action buttons
  attachActionListeners();
}

/**
 * Create a table row for a campaign
 */
function createCampaignRow(campaign) {
  const statusClass = (campaign.status || '').toLowerCase();
  const createdDateMs = parseCampaignDateMs(campaign.createdAt);
  const createdDate = createdDateMs > 0 ? new Date(createdDateMs).toLocaleDateString() : 'Unknown';
  const ageMeta = getCampaignAgeMeta(campaign.createdAt);
  const linkCount = Array.isArray(campaign.links) ? campaign.links.length : 0;
  const memberCount = Array.isArray(campaign.members) ? campaign.members.length : 0;
  
  return `
    <tr data-campaign-id="${escapeHtml(campaign.campaignId)}">
      <td>
        <div class="campaign-name-cell">
          <div class="campaign-name">${escapeHtml(campaign.name)}</div>
          <div class="campaign-slug">/${escapeHtml(campaign.slug)}</div>
        </div>
      </td>
      <td>${escapeHtml(campaign.type)}</td>
      <td>
        <span class="status-badge ${escapeHtml(statusClass)}">${escapeHtml(campaign.status)}</span>
      </td>
      <td><span class="stat-badge">${linkCount}</span></td>
      <td><span class="stat-badge">${memberCount}</span></td>
      <td>
        <div class="campaign-created-cell">
          <span>${createdDate}</span>
          <span class="age-badge ${ageMeta.className}">${ageMeta.label}</span>
        </div>
      </td>
      <td>
        <div class="action-buttons">
          ${campaign.isDerived ? '' : `<button class="action-btn edit-btn" data-id="${escapeHtml(campaign.campaignId)}" title="Edit campaign">Edit</button>`}
          ${campaign.isDerived ? '' : getLifecycleButton(campaign)}
          ${campaign.isDerived ? '' : `<button class="action-btn members-btn" data-id="${escapeHtml(campaign.campaignId)}" title="Manage members">Members</button>`}
          <button class="action-btn links-btn" data-id="${escapeHtml(campaign.campaignId)}" title="View links">Links</button>
          ${campaign.isDerived ? '' : `<button class="action-btn logs-btn" data-id="${escapeHtml(campaign.campaignId)}" title="View audit logs">Logs</button>`}
        </div>
      </td>
    </tr>
  `;
}

/**
 * Get lifecycle action button based on campaign status
 */
function getLifecycleButton(campaign) {
  const status = (campaign.status || '').toLowerCase();
  
  const id = escapeHtml(campaign.campaignId);
  const button = (cls, text) => `<button type="button" class="action-btn ${cls}" data-id="${id}">${text}</button>`;
  return `${status === 'active' ? button('pause-btn', 'Pause') : ''}${status === 'paused' || status === 'archived' ? button('resume-btn', 'Resume') : ''}${status !== 'archived' ? button('danger archive-btn', 'Archive') : ''}`;
}

function attachActionListeners() {
  // Edit buttons
  document.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      openEditModal(campaignId);
    });
  });
  
  // Pause buttons
  document.querySelectorAll('.pause-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      changeCampaignStatus(campaignId, 'paused');
    });
  });
  
  // Resume buttons
  document.querySelectorAll('.resume-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      changeCampaignStatus(campaignId, 'active');
    });
  });
  
  // Archive buttons
  document.querySelectorAll('.archive-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      askYes('Archive this campaign?', { body: 'Its links stop. You can resume it later.', ok: 'Archive', danger: true }).then((yes) => { if (yes) changeCampaignStatus(campaignId, 'archived'); });
    });
  });
  
  // Members buttons
  document.querySelectorAll('.members-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      openMembersModal(campaignId);
    });
  });
  
  // Links buttons
  document.querySelectorAll('.links-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      openLinksModal(campaignId);
    });
  });
  
  // Logs buttons
  document.querySelectorAll('.logs-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const campaignId = e.target.dataset.id;
      openAuditLogModal(campaignId);
    });
  });
}

/**
 * Filter campaigns by status
 */
function filterCampaigns() {
  const filterValue = document.getElementById('campaign-filter-status').value;
  
  let filtered = CURRENT_CAMPAIGNS;
  if (filterValue === 'new') {
    filtered = CURRENT_CAMPAIGNS.filter(c => getCampaignAgeMeta(c.createdAt).isNew);
  } else if (filterValue === 'old') {
    filtered = CURRENT_CAMPAIGNS.filter(c => !getCampaignAgeMeta(c.createdAt).isNew);
  } else if (filterValue) {
    filtered = CURRENT_CAMPAIGNS.filter(c => c.status.toLowerCase() === filterValue.toLowerCase());
  }
  
  displayCampaigns(filtered);
}

function parseCampaignDateMs(createdAt) {
  if (!createdAt) return 0;
  if (typeof createdAt === 'number') return createdAt;
  if (createdAt && typeof createdAt === 'object') {
    if (Number.isFinite(createdAt._seconds)) return createdAt._seconds * 1000;
    if (Number.isFinite(createdAt.seconds)) return createdAt.seconds * 1000;
  }
  const parsed = new Date(createdAt).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'uncategorized';
}

async function loadDerivedCampaignsFromLinks() {
  try {
    const response = await apiFetch('/kortex?limit=500', { method: 'GET' });
    if (!response || !response.ok) return [];
    const data = await response.json();
    const links = data.links || [];
    if (!links.length) return [];

    const groups = new Map();
    links.forEach(link => {
      const metadata = link.metadata || {};
      const destination = String(link.destinations?.web || link.webDestination || '').toLowerCase();

      let type = 'general';
      if (metadata.campaign === 'alumni') type = 'alumni';
      else if (metadata.campaign === 'roots' || destination.includes('/knowledge')) type = 'roots';
      else if (metadata.isAdmin) type = 'admin';
      else if (link.utm?.utm_campaign) type = 'marketing';

      const source = metadata.campaignId || link.utm?.utm_campaign || metadata.schoolName || metadata.schoolId || link.title || `${type} campaign`;
      const key = `${type}:${slugify(source)}`;

      if (!groups.has(key)) {
        groups.set(key, {
          campaignId: `derived:${key}`,
          name: source,
          slug: slugify(source),
          type,
          status: 'legacy',
          createdAt: link.createdAt || null,
          links: [],
          members: [],
          isDerived: true
        });
      }

      const group = groups.get(key);
      group.links.push(link);
      if (parseCampaignDateMs(link.createdAt) > parseCampaignDateMs(group.createdAt)) {
        group.createdAt = link.createdAt;
      }
    });

    return Array.from(groups.values()).sort((a, b) => parseCampaignDateMs(b.createdAt) - parseCampaignDateMs(a.createdAt));
  } catch (error) {
    console.warn('[Campaigns] Failed to load derived campaigns fallback:', error);
    return [];
  }
}

function getCampaignAgeMeta(createdAt) {
  const createdMs = parseCampaignDateMs(createdAt);
  if (!createdMs) {
    return {
      isNew: false,
      label: 'OLD',
      className: 'old'
    };
  }

  const ageInDays = Math.floor((Date.now() - createdMs) / (1000 * 60 * 60 * 24));
  const isNew = ageInDays <= NEW_CAMPAIGN_DAYS;

  return {
    isNew,
    label: isNew ? `NEW (${ageInDays}d)` : `OLD (${ageInDays}d)`,
    className: isNew ? 'new' : 'old'
  };
}

/**
 * Open the create campaign modal
 */
function openCreateModal() {
  CURRENT_EDIT_CAMPAIGN = null;
  document.getElementById('campaign-modal-title').textContent = 'New Campaign';
  document.getElementById('campaign-form').reset();
  document.getElementById('campaign-modal').style.display = 'flex';
}

/**
 * Open the edit campaign modal
 */
async function openEditModal(campaignId) {
  try {
    const campaign = CURRENT_CAMPAIGNS.find(c => c.campaignId === campaignId);
    if (!campaign) {
      showError('That campaign is no longer in the list. Reload the page.');
      return;
    }
    
    CURRENT_EDIT_CAMPAIGN = campaign;
    document.getElementById('campaign-modal-title').textContent = `Edit: ${campaign.name}`;
    
    // Populate form
    document.getElementById('campaign-name').value = campaign.name;
    document.getElementById('campaign-slug').value = campaign.slug;
    document.getElementById('campaign-type').value = campaign.type;
    document.getElementById('campaign-maxuses').value = campaign.settings?.maxUsesPerLink || 0;
    document.getElementById('campaign-public-stats').checked = campaign.settings?.allowPublicStats || false;
    
    if (campaign.settings?.expiresAt) {
      const date = new Date(campaign.settings.expiresAt);
      document.getElementById('campaign-expiry').value = date.toISOString().slice(0, 16);
    }
    
    document.getElementById('campaign-modal').style.display = 'flex';
  } catch (error) {
    console.error('[Campaigns] Error opening edit modal:', error);
    showError('The campaign could not be opened. Reload the page and try again.');
  }
}

/**
 * Close the campaign modal
 */
function closeCampaignModal() {
  document.getElementById('campaign-modal').style.display = 'none';
  CURRENT_EDIT_CAMPAIGN = null;
}

/**
 * Save campaign (create or update)
 */
async function handleSaveCampaign(e) {
  e.preventDefault();
  
  try {
    const name = document.getElementById('campaign-name').value.trim();
    const slug = document.getElementById('campaign-slug').value.trim();
    const type = document.getElementById('campaign-type').value;
    const maxUsesPerLink = parseInt(document.getElementById('campaign-maxuses').value) || 0;
    const allowPublicStats = document.getElementById('campaign-public-stats').checked;
    const expiresAt = document.getElementById('campaign-expiry').value ? 
      new Date(document.getElementById('campaign-expiry').value).toISOString() : null;
    
    if (!name || !slug || !type) {
      showError('Not saved. Name, address and type are needed.');
      return;
    }
    
    const payload = {
      name,
      slug,
      type,
      settings: {
        maxUsesPerLink,
        allowPublicStats,
        expiresAt
      }
    };
    
    const method = CURRENT_EDIT_CAMPAIGN ? 'PUT' : 'POST';
    const url = CURRENT_EDIT_CAMPAIGN ? `/campaigns/${CURRENT_EDIT_CAMPAIGN.campaignId}` : '/campaigns';
    
    const response = await apiFetch(url, {
      method,
      body: JSON.stringify(payload)
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to save campaign');
    }

    if (!CURRENT_EDIT_CAMPAIGN && window.phTrack) phTrack('campaign_created', { type });
    const did = CURRENT_EDIT_CAMPAIGN ? 'saved' : 'created';
    closeCampaignModal();
    await loadCampaigns();
    showSuccess(`${name} is ${did}.`);
  } catch (error) {
    console.error('[Campaigns] Error saving campaign:', error);
    showError(`Not saved. ${error.message}`);
  }
}

/**
 * Change campaign status (pause, resume, archive)
 */
async function changeCampaignStatus(campaignId, newStatus) {
  try {
    const endpoint = { active: 'resume', paused: 'pause', archived: 'archive' }[newStatus];
    const response = await apiFetch(`/campaigns/${campaignId}/${endpoint}`, {
      method: 'POST'
    });
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to update campaign');
    }
    
    await loadCampaigns();
    showSuccess({ active: 'The campaign is running. Its links open.', paused: 'The campaign is paused. Its links are off until you resume it.', archived: 'The campaign is archived. Its links are off.' }[newStatus]);
  } catch (error) {
    console.error('[Campaigns] Error changing status:', error);
    showError(`Not saved. ${error.message}`);
  }
}

const ROLES = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer', 'link-operator': 'Link operator' };
let openCampaign = null;
const say = (error) => `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`;
async function api(path, options) {
  const res = await apiFetch(path, options);
  if (!res) throw new Error('Your session ended. Sign in again.');
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.error || `The server answered ${res.status}.`);
  return data;
}

async function openMembersModal(campaignId, note = '') {
  openCampaign = campaignId;
  document.getElementById('members-modal').style.display = 'flex';
  const content = document.getElementById('members-content');
  content.innerHTML = '<div class="loading">Loading members…</div>';
  try {
    const { members } = await api(`/campaigns/${encodeURIComponent(campaignId)}/members`);
    content.innerHTML = `${members.length ? `<div class="members-list">${members.map((m) => `
      <div class="member-item"><div class="member-info"><div class="member-email">${escapeHtml(m.email || m.uid)}</div><span class="member-role">${escapeHtml(ROLES[m.role] || m.role)}</span></div>
      <button type="button" class="action-btn" data-member-out="${escapeHtml(m.uid)}" data-who="${escapeHtml(m.email || m.uid)}">Remove</button></div>`).join('')}</div>` : '<p>Nobody has been added. Workspace admins can already open it.</p>'}
      <form id="member-form" class="form-row"><label class="form-group">Email<input type="email" name="email" required></label><label class="form-group">Role<select name="role">${Object.entries(ROLES).map(([k, t]) => `<option value="${k}"${k === 'editor' ? ' selected' : ''}>${t}</option>`).join('')}</select></label><button type="submit" class="btn-primary">Add</button></form>
      <p id="member-note" role="status">${escapeHtml(note)}</p>`;
  } catch (error) { content.innerHTML = say(error); }
}
async function memberChange(path, options, done) {
  try { await api(`/campaigns/${encodeURIComponent(openCampaign)}/members${path}`, options); await openMembersModal(openCampaign, done); } catch (error) { document.getElementById('member-note').textContent = error.message; }
}

/**
 * Open campaign links modal
 */
async function openLinksModal(campaignId) {
  try {
    document.getElementById('campaign-links-modal').style.display = 'flex';
    const content = document.getElementById('campaign-links-content');
    content.innerHTML = '<div class="loading">Loading campaign links...</div>';

    const campaign = CURRENT_CAMPAIGNS.find(c => c.campaignId === campaignId);
    if (campaign && campaign.isDerived) {
      const links = campaign.links || [];
      if (links.length === 0) {
        content.innerHTML = '<div class="empty-state"><p>No links in this campaign yet</p></div>';
        return;
      }

      const linksTable = document.createElement('table');
      linksTable.innerHTML = `
        <thead>
          <tr>
            <th>Code</th>
            <th>Destination</th>
            <th>Status</th>
            <th>Uses</th>
          </tr>
        </thead>
        <tbody>
          ${links.map(link => `
            <tr>
              <td><code>${escapeHtml(link.code || link.id || '—')}</code></td>
              <td>${escapeHtml(link.destinations?.web || link.webDestination || '—')}</td>
              <td><span class="status-badge ${(link.enabled === false ? 'paused' : 'active')}">${link.enabled === false ? 'paused' : 'active'}</span></td>
              <td>${link.usesCount || link.clickCount || 0}</td>
            </tr>
          `).join('')}
        </tbody>
      `;

      content.innerHTML = '';
      content.appendChild(linksTable);
      return;
    }
    
    const response = await apiFetch(`/campaigns/${campaignId}/links`, {
      method: 'GET'
    });
    
    if (!response.ok) {
      throw new Error('Failed to load campaign links');
    }
    
    const data = await response.json();
    const links = data.links || [];
    
    if (links.length === 0) {
      content.innerHTML = '<div class="empty-state"><p>No links in this campaign yet</p></div>';
      return;
    }
    
    const linksTable = document.createElement('table');
    linksTable.innerHTML = `
      <thead>
        <tr>
          <th>Code</th>
          <th>Destination</th>
          <th>Status</th>
          <th>Uses</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${links.map(link => `
          <tr>
            <td><code>${escapeHtml(link.code)}</code></td>
            <td>${escapeHtml(link.destinations?.web || '—')}</td>
            <td><span class="status-badge ${escapeHtml(link.status)}">${escapeHtml(link.status)}</span></td>
            <td>${link.usesCount || 0}</td>
            <td>
              <a class="action-btn" href="#/links/${encodeURIComponent(link.code)}">Open</a>
            </td>
          </tr>
        `).join('')}
      </tbody>
    `;
    
    content.innerHTML = '';
    content.appendChild(linksTable);
  } catch (error) {
    console.error('[Campaigns] Error opening links modal:', error);
    document.getElementById('campaign-links-content').innerHTML = `
      <div class="empty-state">
        <p>Error loading links: ${escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

const DID = { 'campaign.created': 'Created', 'campaign.updated': 'Edited', 'campaign.member.upserted': 'Member added or changed', 'campaign.member.removed': 'Member removed' };
async function openAuditLogModal(campaignId) {
  document.getElementById('audit-log-modal').style.display = 'flex';
  const content = document.getElementById('audit-log-content');
  content.innerHTML = '<div class="loading">Loading…</div>';
  try {
    const { entries } = await api(`/campaigns/${encodeURIComponent(campaignId)}/log`);
    content.innerHTML = entries.length ? entries.map((e) => `<div class="audit-log-item"><div class="audit-detail"><div class="audit-message">${escapeHtml(e.status ? `Status: ${e.status}` : DID[e.action] || String(e.action).replace(/[._]/g, ' '))}${e.code ? ` · ${escapeHtml(e.code)}` : ''}</div><div class="audit-timestamp">${escapeHtml(e.at ? new Date(e.at).toLocaleString() : 'time unknown')} · ${escapeHtml(e.by)}</div></div></div>`).join('') : '<div class="empty-state"><p>Nothing recorded yet.</p></div>';
  } catch (error) { content.innerHTML = say(error); }
}
