/**
 * Channels: where a link was posted. The panel on a link's page and on
 * Analytics, and the "Copy link for…" box that makes the tagged addresses it
 * counts. One module, so the names copied are the names shown.
 *
 * @module js/channels
 */

import { apiFetch } from './config.js';
import * as utils from './utils.js';
import * as ui from './ui.js';

const esc = (v) => utils.escapeHtml(String(v ?? ''));

/** The places Kaayko posts. `source` is what goes on the address and into the counts. */
export const CHANNELS = [
  { source: 'substack', name: 'Substack' },
  { source: 'instagram', name: 'Instagram' },
  { source: 'x', name: 'X' },
  { source: 'reddit', name: 'Reddit' },
  { source: 'youtube', name: 'YouTube' }
];
const RANGES = [{ days: 30, label: '30 days' }, { days: 90, label: '90 days' }, { days: 365, label: '12 months' }];
const CAMPAIGN_KEY = 'kortex_copy_campaign';

export function channelName(channel) {
  if (!channel.source) return channel.via === 'qr' ? 'QR code, no tag' : 'No tag';
  const known = CHANNELS.find(c => c.source === channel.source);
  return known ? known.name : channel.source;
}

/** "In Focus" → "in-focus": one spelling per series, whatever was typed. */
export function campaignSlug(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

/** The link's address with where it is posted on the end. */
export function taggedUrl(shortUrl, source, campaign) {
  const url = new URL(/^https?:\/\//.test(shortUrl) ? shortUrl : `https://${shortUrl}`);
  url.searchParams.set('src', source);
  const slug = campaignSlug(campaign);
  if (slug) url.searchParams.set('campaign', slug);
  return url.toString();
}

const plural = (n, word) => `${Number(n).toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
function dayText(key) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function rowHtml(channel, max) {
  const named = channel.campaigns.filter(c => c.campaign);
  const rest = channel.visits - named.reduce((sum, c) => sum + c.visits, 0);
  const series = named.length
    ? `<ul class="kx-ch-series">${named.map(c => `<li><span>${esc(c.campaign)}</span><b>${esc(c.visits)}</b></li>`).join('')}${rest ? `<li><span>no series</span><b>${esc(rest)}</b></li>` : ''}</ul>`
    : '';
  return `<div class="kx-ch-row${channel.source ? '' : ' is-untagged'}">
    <span class="kx-ch-name">${esc(channelName(channel))}</span>
    <span class="kx-ch-track"><span style="width:${Math.max(2, Math.round((channel.visits / max) * 100))}%"></span></span>
    <span class="kx-ch-num">${esc(channel.visits)}</span>
    <span class="kx-ch-last">last ${esc(dayText(channel.lastDate))}</span>
    ${series}
  </div>`;
}

export function panelHtml(data, activeDays) {
  const ranges = RANGES.filter(r => r.days <= data.maxDays);
  const buttons = ranges.length > 1
    ? `<span class="kx-ch-ranges" role="group" aria-label="Period">${ranges.map(r => `<button type="button" data-kx-days="${r.days}" aria-pressed="${r.days === activeDays}">${r.label}</button>`).join('')}</span>`
    : `<span class="kx-ch-last">last ${esc(plural(data.days, 'day'))}</span>`;
  // Tagged places first: they are the answer; what carries no tag is the remainder.
  const rows = [...data.channels.filter(c => c.source), ...data.channels.filter(c => !c.source)];
  const max = Math.max(...rows.map(c => c.visits), 1);
  const notes = [
    data.notSplit ? `${plural(data.notSplit, 'earlier visit')} in this period ${data.notSplit === 1 ? 'was' : 'were'} counted before channels were kept, so ${data.notSplit === 1 ? 'it is' : 'they are'} not listed.` : '',
    data.truncated ? 'There are more visits than this view reads, so these counts are low.' : ''
  ].filter(Boolean);
  return `<div class="kx-ch-head"><h4>Channels</h4>${buttons}</div>
    ${rows.length ? rows.map(c => rowHtml(c, max)).join('') : '<p class="kx-ch-note">No visits in this period.</p>'}
    ${notes.map(n => `<p class="kx-ch-note">${esc(n)}</p>`).join('')}`;
}

async function fetchChannels(path, days) {
  const res = await apiFetch(`${path}?days=${days}`);
  if (!res) return null; // signed out
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw new Error(body.error || `Request failed (${res.status})`);
  return body.channels;
}

/** Fill `box` with the panel. `code` for one link; none for every link. */
export async function mountChannels(box, { code = null, days = 30 } = {}) {
  if (!box) return;
  const path = code ? `/kortex/links/${encodeURIComponent(code)}/channels` : '/kortex/analytics/channels';
  const wanted = String(days);
  box.dataset.kxWanted = wanted;
  if (!box.innerHTML) box.innerHTML = '<div class="kx-ch-head"><h4>Channels</h4></div><p class="kx-ch-note">Loading…</p>';
  try {
    const data = await fetchChannels(path, days);
    if (!data || box.dataset.kxWanted !== wanted) return; // a later click owns the box
    box.innerHTML = panelHtml(data, days);
    box.querySelectorAll('[data-kx-days]').forEach(btn => btn.addEventListener('click', () => {
      const next = Number(btn.dataset.kxDays);
      box.querySelectorAll('[data-kx-days]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      mountChannels(box, { code, days: next });
    }));
  } catch (err) {
    if (box.dataset.kxWanted !== wanted) return;
    box.innerHTML = `<div class="kx-ch-head"><h4>Channels</h4></div><p class="kx-ch-note">Could not load the channels: ${esc(err.message)}</p>`;
  }
}

function savedCampaign() { try { return localStorage.getItem(CAMPAIGN_KEY) || ''; } catch (_) { return ''; } }
function saveCampaign(value) { try { localStorage.setItem(CAMPAIGN_KEY, value); } catch (_) { /* private mode */ } }

/** The "Copy link for…" box: one tagged address per place, spelled the same every time. */
export function openCopyFor(shortUrl) {
  ui.showModal('Copy link for…', `
    <label class="kx-copy-label" for="kx-copy-campaign">Series or campaign (optional)</label>
    <input id="kx-copy-campaign" class="kx-copy-input" type="text" maxlength="60" autocomplete="off" placeholder="in-focus" value="${esc(savedCampaign())}">
    <div class="kx-copy-list">${CHANNELS.map(c => `<div class="kx-copy-row">
      <b>${esc(c.name)}</b><code data-kx-url="${c.source}"></code>
      <button type="button" class="btn btn-secondary" data-kx-copy="${c.source}" aria-label="Copy link for ${esc(c.name)}">Copy</button>
    </div>`).join('')}</div>`);
  const input = document.getElementById('kx-copy-campaign');
  const address = (source) => taggedUrl(shortUrl, source, input.value);
  const paint = () => document.querySelectorAll('[data-kx-url]').forEach(el => { el.textContent = address(el.dataset.kxUrl).replace(/^https:\/\//, ''); });
  input.addEventListener('input', paint);
  document.querySelectorAll('[data-kx-copy]').forEach(btn => btn.addEventListener('click', async () => {
    saveCampaign(campaignSlug(input.value));
    const { name } = CHANNELS.find(c => c.source === btn.dataset.kxCopy);
    // Said on the button: a toast would sit behind this box.
    btn.textContent = await utils.copyToClipboard(address(btn.dataset.kxCopy), `Link for ${name} copied`) ? 'Copied' : 'Not copied';
    setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
  }));
  paint();
}
