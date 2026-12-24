/**
 * Shared spot editor — used by the Spots catalogue view and the Submissions
 * review queue so an admin edits a community entry with the same form that
 * edits a curated lake.
 *
 * Talks to (all platform-admin only):
 *   PATCH  /paddlingOut/admin/spots/:id            fields, tags, archived
 *   POST   /paddlingOut/admin/spots/:id/images     multipart add (1–5)
 *   DELETE /paddlingOut/admin/spots/:id/images     ?path=…
 *   POST   /paddlingOut/admin/spots/:id/warm-score
 *
 * SECURITY: every value rendered here originated from a submitter or an admin
 * and is escaped. Photo URLs must be https on our Storage host.
 */

import { apiFetch, AUTH, CONFIG } from '../../js/config.js';
import { escapeHtml, jsAttr, showSuccess, showError } from '../../js/utils.js';
import { askYes } from '../../js/ask.js';

const WATER_TYPES = ['', 'lake', 'reservoir', 'river', 'coastal', 'bay', 'canal'];
const MAX_UPLOAD = 5;
const MAX_PER_SPOT = 8;

function coords(spot) {
  const lat = Number(spot.location?.latitude);
  const lng = Number(spot.location?.longitude);
  return (Number.isFinite(lat) && Number.isFinite(lng)) ? { lat, lng } : null;
}

export function safeImageUrl(url) {
  return typeof url === 'string' && /^https:\/\/firebasestorage\.googleapis\.com\/[^\s"'<>]+$/i.test(url) ? url : '';
}

/* What a paddler should know before the drive, one plain form per fact. The server
   (spotFacts.js) publishes a fact only with a source and the day it was checked. */
const YESNO = (yes, no) => [['', 'Not said'], ['true', yes], ['false', no]];
const FACTS = {
  fees: ['Fees', 'free', YESNO('Free', 'Costs money')], permits: ['Permits', 'required', YESNO('Needed', 'Not needed')],
  motorized: ['Motor boats', 'level', [['', 'Not said'], ['none', 'None'], ['limited', 'Limited'], ['mixed', 'Mixed traffic']]],
  launch: ['Where to put in', 'type', [['', 'Not said'], ['beach', 'Beach'], ['ramp', 'Ramp'], ['dock', 'Dock'], ['shore', 'Shore'], ['steps', 'Steps']]],
  rentals: ['Rentals', 'onSite', YESNO('On site', 'Not on site')], dogs: ['Dogs', 'allowed', [['', 'Not said'], ['yes', 'Allowed'], ['restricted', 'With limits'], ['no', 'Not allowed']]],
  season: ['Season'], parking: ['Parking details']
};
const MAX_HAZARDS = 5;
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function sourced(at, f, choice) {
  const v = f || {};
  return `<label class="se-wide">What to say<textarea name="${at}.summary" rows="2" maxlength="600">${escapeHtml(v.summary || '')}</textarea></label>
    ${choice ? `<label>In short<select name="${at}.${choice[0]}">${choice[1].map(([val, label]) => `<option value="${val}"${String(v[choice[0]] ?? '') === val ? ' selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
    <label>Day it was checked<input name="${at}.checked" type="date" max="${today()}" value="${escapeHtml(v.checked || '')}"></label>
    <label class="se-wide">Where it says so<input name="${at}.source" type="url" maxlength="500" placeholder="https://" value="${escapeHtml(v.source || '')}"></label>`;
}

function closureFields(status) {
  return `<fieldset class="se-wide se-set"><legend>Open or closed</legend><div class="se-grid">
    <label>Right now<select name="c.state"><option value="open"${status ? '' : ' selected'}>Open</option><option value="closed"${status ? ' selected' : ''}>Closed: hide its Paddle Score everywhere</option></select></label>
    <label class="se-closed">Closed until, if known<input name="c.until" type="date" value="${escapeHtml(status?.until || '')}"></label>
    <div class="se-closed se-grid se-wide">${sourced('c', status)}</div></div></fieldset>`;
}

function factFields(facts) {
  const f = facts || {}, hazards = f.hazards || [];
  const one = (at, title, v, choice) => `<details class="se-fact"><summary><strong>${title}</strong><span>${v ? escapeHtml(v.summary) : 'Nothing said'}</span></summary><div class="se-grid">${sourced(at, v, choice)}</div></details>`;
  return `<fieldset class="se-wide se-set"><legend>Know before you go</legend><p class="se-hint">Each one needs a source and the day it was checked. Clear the words to take one off the page.</p>
    ${Object.entries(FACTS).map(([k, [title, prop, options]]) => one(`f.${k}`, title, f[k], prop && [prop, options])).join('')}
    ${Array.from({ length: Math.min(MAX_HAZARDS, hazards.length + 1) }, (_, i) => one(`f.hazards.${i}`, hazards[i] ? `Hazard ${i + 1}` : 'Add a hazard', hazards[i])).join('')}</fieldset>`;
}

/** Back into the server's shape. Anything a fact carries that has no box here (its quote, its feed) is kept. */
function collectFacts(fd, before, closedBefore) {
  const read = (at, old, prop) => {
    const get = (k) => String(fd.get(`${at}.${k}`) ?? '').trim();
    const summary = get('summary');
    if (!summary) return null;
    const source = get('source'), checked = get('checked');
    if (!/^https:\/\/\S+\.\S+/.test(source)) return { error: 'Add the web page that says so, starting with https://.', field: `${at}.source` };
    if (!checked) return { error: 'Add the day it was checked.', field: `${at}.checked` };
    const out = { ...(old || {}), summary, source, checked };
    if (prop) { const v = get(prop); out[prop] = v === '' ? null : v === 'true' ? true : v === 'false' ? false : v; }
    return out;
  };
  const facts = {}, hazards = [];
  for (const [k, [, prop]] of Object.entries(FACTS)) { const v = read(`f.${k}`, before?.[k], prop); if (v?.error) return v; if (v) facts[k] = v; }
  for (let i = 0; i < MAX_HAZARDS; i++) { const v = read(`f.hazards.${i}`, before?.hazards?.[i]); if (v?.error) return v; if (v) hazards.push(v); }
  let status = null;
  if (fd.get('c.state') === 'closed') {
    status = read('c', closedBefore);
    if (!status) return { error: 'Say why it is closed.', field: 'c.summary' };
    if (status.error) return status;
    status.state = 'closed'; status.until = String(fd.get('c.until') || '') || null;
  }
  return { facts: Object.keys(facts).length || hazards.length ? { ...facts, hazards } : null, status };
}

/** HTML for the editor form. `spot` is an admin-shaped spot payload. */
/** What the submitter said about the water: hints to confirm, never published as facts. */
function hintLine(h) {
  if (!h) return '';
  const bits = [h.waterType, h.launchType && `put-in: ${h.launchType}`, h.fee && `fee: ${h.fee}`, h.motors && `motors: ${h.motors}`].filter(Boolean);
  return bits.length ? `<span class="se-hint">Submitter said: ${escapeHtml(bits.join(' · '))}</span>` : '';
}

export function renderEditor(spot) {
  const c = coords(spot);
  const images = Array.isArray(spot.images) ? spot.images : [];
  const yn = (v) => v === 'Y' || v === true || v === 'true';

  const photoTiles = images.map((img) => {
    const url = safeImageUrl(img.url);
    if (!url) return '';
    return `<figure class="se-photo">
      <img src="${escapeHtml(url)}" alt="" loading="lazy">
      <button type="button" class="se-photo-del" data-se="del-photo" data-path="${jsAttr(img.path)}" title="Remove photo" aria-label="Remove photo">×</button>
    </figure>`;
  }).join('');

  return `
    <form class="se-editor" data-se-id="${jsAttr(spot.id)}" data-facts="${escapeHtml(JSON.stringify(spot.facts || null))}" data-status="${escapeHtml(JSON.stringify(spot.status || null))}" novalidate>
      <div class="se-grid">
        <label>Name
          <input name="title" type="text" maxlength="120" value="${escapeHtml(spot.title || spot.lakeName || '')}" required>
        </label>
        <label>Water type
          <select name="waterType">
            ${WATER_TYPES.map(t => `<option value="${t}"${(spot.waterType || '') === t ? ' selected' : ''}>${t || '—'}</option>`).join('')}
          </select>
          ${hintLine(spot.submitterHints)}
        </label>
        <label>City / nearest town
          <input name="city" type="text" maxlength="80" value="${escapeHtml(spot.city || '')}">
        </label>
        <label>State / region
          <input name="region" type="text" maxlength="80" value="${escapeHtml(spot.region || '')}">
        </label>
        <label>Country
          <input name="country" type="text" maxlength="80" value="${escapeHtml(spot.country || '')}">
        </label>
        <label>Shown as
          <output class="se-derived">${escapeHtml(spot.subtitle || '—')}</output>
          <span class="se-hint">Built from city, state and country. US spots leave the country off.</span>
        </label>
        <label>Latitude
          <input name="lat" type="number" step="0.00001" min="-85" max="85" value="${c ? c.lat.toFixed(5) : ''}">
        </label>
        <label>Longitude
          <input name="lng" type="number" step="0.00001" min="-180" max="180" value="${c ? c.lng.toFixed(5) : ''}">
          ${c ? `<a class="se-hint" href="https://www.google.com/maps?q=${c.lat},${c.lng}" target="_blank" rel="noopener">Check on map ↗</a>` : ''}
        </label>
        <label class="se-wide">Launch hint
          <input name="launchHint" type="text" maxlength="160" value="${escapeHtml(spot.launchHint || '')}">
        </label>
        <label class="se-wide">Description
          <textarea name="text" rows="3" maxlength="800">${escapeHtml(spot.text || '')}</textarea>
        </label>
        <label>Parking
          <select name="parkingAvl"><option value="Y"${yn(spot.parkingAvl) ? ' selected' : ''}>Available</option><option value="N"${!yn(spot.parkingAvl) ? ' selected' : ''}>Not sure / none</option></select>
        </label>
        <label>Restrooms
          <select name="restroomsAvl"><option value="Y"${yn(spot.restroomsAvl) ? ' selected' : ''}>Available</option><option value="N"${!yn(spot.restroomsAvl) ? ' selected' : ''}>Not sure / none</option></select>
        </label>
        <label class="se-wide">YouTube URL
          <input name="youtubeURL" type="url" maxlength="300" value="${escapeHtml(spot.youtubeURL || '')}" placeholder="https://youtube.com/…">
        </label>
        ${spot.communitySubmission && spot.submissionStatus === 'validated' ? `<label class="se-wide">Added by <span class="se-hint">Shown on the lake&rsquo;s page. Clear it if the person asks to be taken off.</span>
          <input name="addedByName" type="text" maxlength="40" autocomplete="off" value="${escapeHtml(spot.addedByName || '')}" data-orig="${escapeHtml(spot.addedByName || '')}">
        </label>` : ''}
${closureFields(spot.status)}${factFields(spot.facts)}
      </div>

      <div class="se-photos-head">
        <strong>Photos</strong>
        <span class="se-hint">${images.length} of ${MAX_PER_SPOT}. First photo is the card cover.</span>
        <label class="btn btn-secondary btn-sm se-add">
          Add photos
          <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple hidden data-se="add-photos">
        </label>
      </div>
      <div class="se-photos" data-se="photos">${photoTiles || '<div class="se-empty">No photos yet.</div>'}</div>

      <div class="se-actions">
        <span class="se-status" data-se="status" aria-live="polite"></span>
        <button type="button" class="btn btn-secondary btn-sm" data-se="warm">Work out the score again</button>
        <button type="submit" class="btn btn-primary" data-se="save">Save changes</button>
      </div>
    </form>
  `;
}


/** Show a message next to the field it is about, open its section, and focus it. */
function fieldError(form, name, msg) {
  form.querySelectorAll('.se-field-err').forEach(el => el.remove());
  const field = form.querySelector(`[name="${name}"]`);
  if (!field) return;
  const details = field.closest('details');
  if (details) details.open = true;
  const note = document.createElement('span');
  note.className = 'se-field-err';
  note.textContent = msg;
  field.insertAdjacentElement('afterend', note);
  field.focus();
  field.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/** Read the form into a PATCH body. Returns { patch } or { error, field }. */
export function collectPatch(form) {
  const fd = new FormData(form);
  const patch = {};
  ['title', 'city', 'region', 'country', 'launchHint', 'text', 'parkingAvl', 'restroomsAvl', 'youtubeURL', 'waterType']
    .forEach(k => { patch[k] = String(fd.get(k) ?? '').trim(); });
  const made = collectFacts(fd, JSON.parse(form.dataset.facts || 'null'), JSON.parse(form.dataset.status || 'null'));
  if (made.error) return made;
  patch.facts = made.facts; patch.status = made.status;
  const lat = String(fd.get('lat') || '').trim();
  const lng = String(fd.get('lng') || '').trim();
  if (lat || lng) {
    if (!lat || !lng) return { field: lat ? 'lng' : 'lat', error: 'Both latitude and longitude are needed.' };
    patch.lat = Number(lat); patch.lng = Number(lng);
  }
  if (!patch.title) return { field: 'title', error: 'Name cannot be empty.' };
  // "Added by" is sent only when it changed, so an ordinary save never touches it.
  const credit = form.querySelector('[name="addedByName"]');
  if (credit && credit.value.trim() !== (credit.dataset.orig || '')) patch.addedByName = credit.value.trim();
  return { patch };
}

/** True when the editor in `root` has changes that were not saved. */
export function isEditorDirty(root) {
  return root?.querySelector('.se-editor')?.dataset.dirty === '1';
}

/**
 * Save the editor in `root` if it has unsaved changes. Resolves to the fresh
 * spot (or null when there was nothing to save); throws with the reason when
 * the form is invalid or the save fails, after pointing at the bad field.
 */
export async function saveEditorIfDirty(root) {
  const form = root?.querySelector('.se-editor');
  if (!form || form.dataset.dirty !== '1') return null;
  const { patch, error, field } = collectPatch(form);
  if (error) { fieldError(form, field, error); throw new Error(error); }
  const result = await patchSpot(form.dataset.seId, patch);
  form.dataset.dirty = '';
  return result.spot;
}

/**
 * Wire an editor that renderEditor() produced inside `root`.
 * `onChange(spot)` receives the fresh admin-shaped spot after every write.
 */
export function bindEditor(root, { onChange } = {}) {
  const form = root.querySelector('.se-editor');
  if (!form) return;
  const id = form.dataset.seId;
  const statusEl = form.querySelector('[data-se="status"]');
  const setStatus = (msg, cls) => { if (statusEl) { statusEl.textContent = msg || ''; statusEl.className = 'se-status' + (cls ? ' ' + cls : ''); } };
  const busy = (on) => form.querySelectorAll('button, input, select, textarea').forEach(el => { el.disabled = on; });

  // Anything typed or picked marks the form unsaved, so Approve can save it
  // first instead of publishing the old values.
  const markDirty = (e) => { if (e.target.closest('[data-se="add-photos"]')) return; form.dataset.dirty = '1'; form.querySelectorAll('.se-field-err').forEach((x) => x.remove()); setStatus('Not saved yet.'); };
  form.addEventListener('input', markDirty);
  form.addEventListener('change', markDirty);

  // A photo or a new score redraws the editor from what is saved. Anything typed and not
  // saved yet is carried over, so adding a photo no longer throws a description away.
  const refresh = async () => {
    const typed = form.dataset.dirty === '1' ? [...form.elements].filter((el) => el.name && el.type !== 'file').map((el) => [el.name, el.value]) : null;
    const spot = await fetchSpot(id);
    if (!onChange) return;
    await onChange(spot);
    // The list redraws whole, so `root` may be the discarded copy: look on the page itself.
    const next = document.querySelector(`.se-editor[data-se-id="${CSS.escape(id)}"]`);
    if (!typed || !next || next === form) return;
    typed.forEach(([name, value]) => { const el = next.elements[name]; if (el) el.value = value; });
    next.dataset.dirty = '1';
    const s = next.querySelector('[data-se="status"]'); if (s) s.textContent = 'Your edits are still unsaved.';
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // facts / closure: JSON in, validated on the server (spotFacts.js)
    const { patch, error, field } = collectPatch(form);
    if (error) { setStatus(error, 'err'); fieldError(form, field, error); return; }
    form.querySelectorAll('.se-field-err').forEach(el => el.remove());

    busy(true); setStatus('Saving…');
    try {
      const spot = await patchSpot(id, patch);
      form.dataset.dirty = '';
      const live = spot.spot?.isPublic ? 'Paddling Out shows it now.' : 'It is hidden, so Paddling Out does not show it.';
      const text = `${patch.title} is saved. ${live}${spot.paddleScore?.warmed ? ' Its score was worked out again.' : ''}`;
      if (onChange) await onChange(spot.spot);
      showSuccess(text);
    } catch (err) {
      setStatus(err.message, 'err');
      showError(err.message);
    } finally {
      busy(false);
    }
  });

  form.addEventListener('change', async (e) => {
    const input = e.target.closest('[data-se="add-photos"]');
    if (!input || !input.files?.length) return;
    const files = Array.from(input.files).slice(0, MAX_UPLOAD);
    input.value = '';
    busy(true); setStatus(`Uploading ${files.length} photo${files.length === 1 ? '' : 's'}…`);
    try {
      const result = await addPhotos(id, files);
      setStatus(`Added ${result.added.length}.`, 'ok');
      showSuccess(`${result.added.length} photo${result.added.length === 1 ? '' : 's'} added.`);
      await refresh();
    } catch (err) {
      setStatus(err.message, 'err');
      showError(err.message);
    } finally {
      busy(false);
    }
  });

  form.addEventListener('click', async (e) => {
    const del = e.target.closest('[data-se="del-photo"]');
    if (del) {
      e.preventDefault();
      if (!(await askYes('Remove this photo?', { body: 'This cannot be undone.', ok: 'Remove', danger: true }))) return;
      busy(true); setStatus('Removing photo…');
      try {
        await deletePhoto(id, del.dataset.path);
        setStatus('Photo removed.', 'ok');
        await refresh();
      } catch (err) {
        setStatus(err.message, 'err');
        showError(err.message);
      } finally {
        busy(false);
      }
      return;
    }
    const warm = e.target.closest('[data-se="warm"]');
    if (warm) {
      e.preventDefault();
      busy(true); setStatus('Computing score…');
      try {
        const r = await warmScore(id);
        setStatus(r.warmed ? `Paddle Score: ${Number(r.rating).toFixed(1)}` : `No score: ${r.reason || 'unavailable'}`, r.warmed ? 'ok' : 'err');
        await refresh();
      } catch (err) {
        setStatus(err.message, 'err');
      } finally {
        busy(false);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

async function errorMessage(res, fallback) {
  try {
    const d = await res.json();
    if (d && (d.error || d.message)) return d.error || d.message;
  } catch (_) { /* non-JSON */ }
  return `${fallback} (${res.status})`;
}

export async function fetchSpots() {
  const res = await apiFetch('/paddlingOut/admin/spots');
  if (!res) throw new Error('Session expired.');
  if (!res.ok) throw new Error(await errorMessage(res, 'Failed to load spots'));
  return res.json();
}

export async function fetchSpot(id) {
  const res = await apiFetch(`/paddlingOut/admin/spots/${encodeURIComponent(id)}`);
  if (!res) throw new Error('Session expired.');
  if (!res.ok) throw new Error(await errorMessage(res, 'Failed to load spot'));
  const data = await res.json();
  return data.spot;
}

export async function patchSpot(id, patch) {
  const res = await apiFetch(`/paddlingOut/admin/spots/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (!res) throw new Error('Session expired.');
  if (!res.ok) throw new Error(await errorMessage(res, 'Save failed'));
  return res.json();
}

export async function addPhotos(id, files) {
  const fd = new FormData();
  files.forEach(f => fd.append('images', f, f.name));
  // apiFetch forces Content-Type: application/json, which would strip the
  // multipart boundary. Build the auth headers by hand and let the browser
  // set the multipart header itself.
  const headers = { ...AUTH.getHeaders() };
  delete headers['Content-Type'];
  const tenantId = localStorage.getItem('kaayko_tenant_id');
  if (tenantId) headers['X-Kaayko-Tenant-Id'] = tenantId;
  const res = await fetch(`${CONFIG.API_BASE}/paddlingOut/admin/spots/${encodeURIComponent(id)}/images`, {
    method: 'POST', headers, body: fd
  });
  if (res.status === 401) { AUTH.logout(); throw new Error('Session expired.'); }
  if (!res.ok) throw new Error(await errorMessage(res, 'Upload failed'));
  return res.json();
}

export async function deletePhoto(id, path) {
  const res = await apiFetch(`/paddlingOut/admin/spots/${encodeURIComponent(id)}/images?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
  if (!res) throw new Error('Session expired.');
  if (!res.ok) throw new Error(await errorMessage(res, 'Delete failed'));
  return res.json();
}

export async function warmScore(id) {
  const res = await apiFetch(`/paddlingOut/admin/spots/${encodeURIComponent(id)}/warm-score`, { method: 'POST' });
  if (!res) throw new Error('Session expired.');
  if (!res.ok) throw new Error(await errorMessage(res, 'Score failed'));
  const data = await res.json();
  return data.paddleScore || { warmed: false };
}
