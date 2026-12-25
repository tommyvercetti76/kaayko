/* kaay.link — invitations: the maker's Invitation form, and the editor on an
 * invitation's own page.
 *
 * Making posts to the same route as a link (POST /kortex/guest/links) with an
 * `invite`; the server derives the question, the page and the guest list.
 * Changing one is a PATCH with the whole `invite` again: the server merges it
 * over what is stored (the passcode is kept unless a new one is sent).
 *
 * Uses the page's own helpers from kortex-app.js (guestApi, saveGuestSession,
 * showResult, setAlert, friendly, copyText, escapeHtml, CONFIG): it must load
 * after that file. Which form the maker shows is kortex-app.js's business
 * (setKind); this file only fills and reads the invitation fields.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const form = $('invite-form');
  if (!form || typeof guestApi !== 'function') return;

  /* When: next Saturday, 7 to 11 in the evening, until the host says otherwise. */
  const pad = (n) => String(n).padStart(2, '0');
  const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const sat = new Date(); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7)); sat.setHours(19, 0, 0, 0);
  const keepEndAfterStart = (startId, endId) => $(startId).addEventListener('change', () => {
    const s = new Date($(startId).value), e = new Date($(endId).value);
    if (!Number.isNaN(s.getTime()) && (Number.isNaN(e.getTime()) || e <= s)) $(endId).value = local(new Date(s.getTime() + 4 * 3600000));
  });
  $('iv-start').value = local(sat);
  $('iv-end').value = local(new Date(sat.getTime() + 4 * 3600000));
  keepEndAfterStart('iv-start', 'iv-end');

  /* What a guest will see, drawn as the host types (20 Dec 2026: the form alone did not say what an RSVP link is). */
  const DAY = { weekday: 'long', month: 'long', day: 'numeric' }, HOUR = { hour: 'numeric', minute: '2-digit' };
  function paintPreview() {
    const box = $('iv-prev'); if (!box) return;
    const t = $('iv-title').value.trim(), st = new Date($('iv-start').value), area = $('iv-area').value.trim();
    const when = Number.isNaN(st.getTime()) ? '' : st.toLocaleDateString(undefined, DAY) + ' · ' + st.toLocaleTimeString(undefined, HOUR).replace(':00', '');
    $('ivp-when').textContent = [when, area].filter(Boolean).join(' · ');
    $('ivp-title').textContent = t || 'Your event';
    $('ivp-title').classList.toggle('is-empty', !t);
    const nm = $('iv-name').value.trim();
    $('ivp-addr').textContent = 'kaay.link/' + (nm ? nm + '-····' : '…');
    const th = form.querySelector('input[name="iv-theme"]:checked'); box.dataset.theme = th ? th.value : 'night';
  }
  form.addEventListener('input', paintPreview); form.addEventListener('change', paintPreview);
  /* Ends sits in the fold, so the maker says it under Starts, and until the host sets an end themself it stays four
     hours after the start. It used to stay on its first Saturday when the start moved EARLIER, which made a week-long event. */
  let endTouched = false;
  const sayEnd = () => {
    const el = $('iv-end-say'), e = new Date($('iv-end').value), st = new Date($('iv-start').value); if (!el) return;
    if (Number.isNaN(e.getTime())) { el.hidden = true; return; }
    const sameDay = !Number.isNaN(st.getTime()) && e.toDateString() === st.toDateString();
    $('iv-end-when').textContent = e.toLocaleString([], sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    el.hidden = false;
  };
  $('iv-end').addEventListener('change', () => { endTouched = true; sayEnd(); });
  $('iv-start').addEventListener('change', () => { const st = new Date($('iv-start').value); if (!endTouched && !Number.isNaN(st.getTime())) $('iv-end').value = local(new Date(st.getTime() + 4 * 3600000)); sayEnd(); });
  $('iv-end-change').addEventListener('click', () => { $('iv-more').open = true; $('iv-end').focus(); });
  sayEnd();

  /* The name: suggested from the title until the host types their own; checked as they type. */
  const nameEl = $('iv-name'), nameSay = $('iv-name-status');
  const slug = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 27).replace(/-+$/, '');
  let nameTouched = false, nameOk = false, checkTimer = 0, checkSeq = 0;
  function say(text, cls) { nameSay.textContent = text; nameSay.className = `field-help name-status${cls ? ` ${cls}` : ''}`; }
  async function checkName() {
    const name = nameEl.value.trim().toLowerCase();
    nameOk = false;
    const seq = ++checkSeq;   // numbered before anything else: clearing the field must also retire a check still in flight
    if (!name) return say('Leave empty for a random one.', '');
    try {
      const r = await fetch(`${CONFIG.API_BASE}/kortex/names/${encodeURIComponent(name)}?free=1`);
      const d = await r.json().catch(() => null);
      if (seq !== checkSeq) return;
      if (!r.ok || !d || d.success !== true) return say('Could not check the name. It is checked again when you make it.', '');
      // A free name is anyone's: four characters are added when it is made, so the address is yours alone.
      if (d.available && d.tagged) { nameOk = true; return say(`kaay.link/${d.name}-····  The last four are added for you.`, 'ok'); }
      if (d.available) { nameOk = true; return say(`kaay.link/${d.name} is yours if you take it now.`, 'ok'); }
      say(`${d.message || 'Not available.'}${d.suggestions && d.suggestions.length ? ` Try ${d.suggestions.join(', ')}.` : ''}`, 'bad');
    } catch { if (seq === checkSeq) say('Could not check the name. It is checked again when you make it.', ''); }
  }
  // Any change to the field retires a check still in flight and un-checks the name at once (20 Dec 2026 review:
  // an older answer could otherwise land after the value changed and mark the new, unchecked name as checked).
  const queueCheck = () => { clearTimeout(checkTimer); checkSeq++; nameOk = false; checkTimer = setTimeout(checkName, 350); };
  nameEl.addEventListener('input', () => { nameTouched = true; nameEl.value = nameEl.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''); queueCheck(); });
  // A suggested name is sent only once it has been checked: typing a new title un-checks the old suggestion at once.
  $('iv-title').addEventListener('input', () => { if (!nameTouched) { nameOk = false; nameEl.value = slug($('iv-title').value); queueCheck(); } });
  $('iv-access').addEventListener('change', () => { $('iv-pass-field').hidden = $('iv-access').value !== 'code'; if (!$('iv-pass-field').hidden) $('iv-pass').focus(); });

  /* What a yes unlocks: an address gets a map link, a web address becomes the link itself. */
  function revealOf(text) {
    const t = String(text || '').trim().replace(/\s+/g, ' ');
    if (!t) return undefined;
    if (/^https:\/\/\S+$/i.test(t)) { let host = t; try { host = new URL(t).hostname.replace(/^www\./, ''); } catch { /* shown as typed */ } return { title: host.slice(0, 80), url: t }; }
    // A street address (a number, a street, then a comma or a postcode) gets a map link.
    // Anything else, a gate number or a note, is shown as written and sent nowhere.
    const address = /^\d+[a-z]?\s+\S+/i.test(t) && (/,/.test(t) || /\b\d{5}\b/.test(t));
    let title = t, rest = '';
    if (t.length > 80) { const cut = Math.max(t.lastIndexOf(',', 80), t.lastIndexOf(' ', 80)); title = t.slice(0, cut > 20 ? cut : 80).replace(/[,\s]+$/, ''); rest = t.slice(title.length).replace(/^[,\s]+/, ''); }
    return { title, text: rest || undefined, url: address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t)}` : undefined };
  }
  /* The same thing back as one line of text, for the editor. */
  function revealText(reveal) {
    if (!reveal) return '';
    if (reveal.url && !/google\.com\/maps/.test(reveal.url)) return reveal.url;
    return [reveal.title, reveal.text].filter(Boolean).join(', ');
  }

  /* Read one set of invitation fields (the maker's `iv-`, or the editor's `ie-`). { value } or { error, focus }. */
  function readFields(p, root) {
    const title = $(`${p}-title`).value.trim();
    const start = new Date($(`${p}-start`).value), end = new Date($(`${p}-end`).value);
    if (!title) return { error: 'Say what it is.', focus: `${p}-title` };
    if (Number.isNaN(start.getTime())) return { error: 'Say when it starts.', focus: `${p}-start` };
    if (Number.isNaN(end.getTime()) || end <= start) return { error: 'It has to end after it starts.', focus: `${p}-end` };
    const access = $(`${p}-access`).value;
    const passcode = $(`${p}-pass`).value.trim();
    const hadCode = root && root.dataset.hadCode === '1';
    if (access === 'code' && passcode.length < 6 && !(hadCode && !passcode)) return { error: 'Give it a passcode of at least 6 characters.', focus: `${p}-pass` };
    const theme = ((root || document).querySelector(`input[name="${p}-theme"]:checked`) || {}).value || 'night';
    // Making one: the zone is the maker's own. Changing one: the zone is not sent, so the server keeps the one it
    // was made in (a host editing the title from another city must not move the hour every guest is shown), and an
    // emptied place or room is sent as null, which the server reads as "none" (left out, the old value came back).
    const editing = p === 'ie', none = editing ? null : undefined;
    const cap = $(`${p}-capacity`);
    if (cap.validity && cap.validity.badInput) return { error: 'Room for must be a whole number.', focus: `${p}-capacity` };
    return { value: {
      title, startsAt: start.toISOString(), endsAt: end.toISOString(),
      tz: editing ? undefined : ((Intl.DateTimeFormat().resolvedOptions().timeZone) || 'UTC'),
      area: $(`${p}-area`).value.trim() || none,
      theme, reveal: revealOf($(`${p}-reveal`).value) || null,
      access, passcode: access === 'code' && passcode ? passcode : undefined,
      capacity: parseInt(cap.value, 10) || none,
      plusOnes: $(`${p}-plus`).checked
    } };
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setAlert('iv-alert', '', '');
    const r = readFields('iv', form);
    if (r.error) { setAlert('iv-alert', 'error', r.error); if (/access|pass|capacity/.test(r.focus)) $('iv-more').open = true; return $(r.focus).focus(); }
    const btn = $('iv-submit'); btn.disabled = true; btn.textContent = 'Making…';
    const { ok, data } = await guestApi('/links', {
      method: 'POST',
      session: (guestSession() || {}).token || '',
      body: { code: (nameTouched || nameOk) ? (nameEl.value.trim() || undefined) : undefined, website: $('iv-website').value || undefined, invite: { ...r.value, reveal: r.value.reveal || undefined } }
    });
    btn.disabled = false; btn.textContent = 'Make my RSVP link';
    if (!ok) {
      setAlert('iv-alert', 'error', friendly(data, 'Could not make the RSVP link. Please try again.'));
      if (data && data.code === 'PLAN_LIMIT_EXCEEDED') limitDoors('iv-alert');
      if (data && (data.code === 'ALREADY_EXISTS' || data.code === 'INVALID_CODE')) { $('iv-more').open = true; nameEl.focus(); checkName(); }
      return;
    }
    saveGuestSession(data.session, data.workspace);
    window.showResult({ kind: 'dynamic', link: data.link, qrPng: data.qr.png, accessCode: data.accessCode, workspace: data.workspace });
    if (data.hostUrl) {
      $('rs-host').hidden = false;
      $('rs-host-url').textContent = data.hostUrl.replace(/^https?:\/\//, '').replace(/\/host\/.+$/, '/host/…');
      $('rs-host-open').href = data.hostUrl;
      $('rs-host-copy').onclick = () => copyText(data.hostUrl, $('rs-host-copy'));
      delete $('rs-host-copy').dataset.label;
    }
    form.reset(); nameTouched = false; nameOk = false; checkSeq++; say('Leave empty for a random one.', '');
    $('iv-start').value = local(sat); $('iv-end').value = local(new Date(sat.getTime() + 4 * 3600000)); $('iv-pass-field').hidden = true; $('iv-more').open = false; endTouched = false; sayEnd(); paintPreview();
  });

  paintPreview();

  /* ── on an invitation's own page (kortex-app.js draws the row; this fills it) ── */
  const THEMES = [['night', 'Night'], ['vice', 'Neon'], ['sun', 'Sun'], ['paper', 'Paper']];
  const esc = (s) => escapeHtml(s);
  function whenText(inv) {
    const s = new Date(inv.startsAt); if (Number.isNaN(s.getTime())) return '';
    return s.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  function summary(link) {
    const inv = link.invite; if (!inv) return '';
    return [inv.title, whenText(inv), inv.area].filter(Boolean).join(' · ');
  }
  function editorHtml(link) {
    const inv = link.invite || {}, ask = link.ask || {};
    const f = (id, label, attrs, value) => `<div class="field"><label class="field-label" for="${id}">${label}</label><input class="field-input" id="${id}" ${attrs} value="${esc(value == null ? '' : value)}"></div>`;
    const asLocal = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : local(d); };
    const access = ask.access || 'open';
    return `<div id="ie-root" data-had-code="${access === 'code' ? '1' : '0'}">
      ${f('ie-title', 'What is it?', 'maxlength="80"', inv.title)}
      <div class="field-row stack">${f('ie-start', 'Starts', 'type="datetime-local"', asLocal(inv.startsAt))}${f('ie-end', 'Ends', 'type="datetime-local"', asLocal(inv.endsAt))}</div>
      ${f('ie-area', 'Where', 'maxlength="80"', inv.area)}<p class="field-help" style="margin:-10px 0 14px">Everyone sees this.</p>
      ${f('ie-reveal', 'After a yes', 'maxlength="160" placeholder="The street address, a gate number, a link"', revealText(ask.reveal))}<p class="field-help" style="margin:-10px 0 14px">Shown only to people who say yes.</p>
      <div class="field"><span class="field-label" id="ie-look-label">Look</span><div class="looks" role="radiogroup" aria-labelledby="ie-look-label">
        ${THEMES.map(([v, n]) => `<label class="look look-${v}"><input type="radio" name="ie-theme" value="${v}"${(inv.theme || 'night') === v ? ' checked' : ''}><span>${n}</span></label>`).join('')}
      </div></div>
      <div class="field-row stack">
        <div class="field"><label class="field-label" for="ie-access">Who can answer</label><select class="field-select" id="ie-access">
          <option value="open"${access === 'open' ? ' selected' : ''}>Anyone with the link</option><option value="approve"${access === 'approve' ? ' selected' : ''}>I let each one in</option><option value="code"${access === 'code' ? ' selected' : ''}>Needs a passcode</option></select></div>
        <div class="field" id="ie-pass-field"${access === 'code' ? '' : ' hidden'}><label class="field-label" for="ie-pass">Passcode</label><input class="field-input" type="text" id="ie-pass" maxlength="32" autocomplete="off" placeholder="${access === 'code' ? 'Leave empty to keep the one you set' : '6 or more characters'}"></div>
      </div>
      <div class="field-row stack">
        ${f('ie-capacity', 'Room for', 'type="number" min="1" max="5000" step="1" inputmode="numeric" placeholder="No limit"', ask.capacity || '')}
        <div class="field" style="align-self:end"><label class="check"><input type="checkbox" id="ie-plus"${ask.guests === true ? ' checked' : ''}> Guests may bring others</label></div>
      </div>
      <div class="btn-row"><button type="button" class="btn small" data-save="invite">Save</button></div>
    </div>`;
  }
  function readEditor() { const r = readFields('ie', $('ie-root')); if (r.error && $(r.focus)) $(r.focus).focus(); return r; }
  function bindEditor() {
    if (!$('ie-access')) return;
    $('ie-access').addEventListener('change', () => { $('ie-pass-field').hidden = $('ie-access').value !== 'code'; });
    keepEndAfterStart('ie-start', 'ie-end');
  }
  window.KaayInvite = { summary, editorHtml, readEditor, bindEditor };
})();
