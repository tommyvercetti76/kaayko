/* Kortex shared report: the page at /kortex/r/<token> rendering the public
   report served by /kortex/shared/<token>. Only aggregates arrive here (no
   scan-level points exist in the public shape), so nothing is drawn per
   event and none of the owner's views are loaded. Every string that reaches
   the page is escaped; the token lives in the path and is sent nowhere else. */
(function () {
  'use strict';
  const API_BASE = (localStorage.getItem('kaayko_environment') || 'production') === 'production'
    ? 'https://api-vwcc5j4qda-uc.a.run.app' : 'http://127.0.0.1:5001/kaaykostore/us-central1/api';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = v => { if (v === null || v === undefined || v === '') return '—'; const d = new Date(v); return isNaN(d) ? '—' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
  const pct = v => `${Math.round((Number(v) || 0) * 100)}%`;
  const stripScheme = url => String(url || '').replace(/^https?:\/\//, '');
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
  const token = (location.pathname.match(/^\/kortex\/r\/([A-Za-z0-9_.-]+)/) || [])[1] || '';

  $('year').textContent = new Date().getFullYear();

  function showError(title, text, canRetry) {
    $('report').hidden = true;
    $('r-title').textContent = title; $('r-sub').textContent = '';
    $('r-error-text').textContent = text; $('r-retry').hidden = !canRetry; $('r-error').hidden = false;
  }
  const num = n => Number(n || 0).toLocaleString();
  let regionNames; try { regionNames = new Intl.DisplayNames(undefined, { type: 'region' }); } catch (e) { regionNames = null; }
  /* The report folds small groups into 'other' on the server; everything else arrives as a code. */
  function placeName(v) {
    const c = String(v || '').toUpperCase();
    if (v === 'other') return 'Other countries';
    if (!/^[A-Z]{2}$/.test(c) || c === 'XX' || c === 'ZZ') return 'Unknown';
    try { return (regionNames && regionNames.of(c)) || c; } catch (e) { return c; }
  }
  const DEVICE = { mobile: 'Phone', desktop: 'Computer', tablet: 'Tablet', other: 'Something else' };
  /* The same list the owner sees: one line per answer, busiest first, 'other' last. */
  function askHtml(question, rows, keep) {
    const list = keep ? rows : rows.filter(r => !r.last).sort((a, b) => b.n - a.n).concat(rows.filter(r => r.last));
    const sum = list.reduce((s, r) => s + r.n, 0), max = Math.max(1, ...list.map(r => r.n));
    if (!sum || !list.length) return '';
    return `<section class="ps-ask"><h4>${esc(question)}</h4><ul>${list.map(r => `<li${r.n === max ? ' class="is-top"' : ''}><span class="ps-l">${esc(r.label)}</span><span class="ps-bar"><i style="width:${r.n ? Math.max(2, Math.round(r.n / max * 100)) : 0}%"></i></span><b>${num(r.n)}</b><em>${pct(r.n / sum)}</em></li>`).join('')}</ul></section>`;
  }
  /* Days arrive as YYYY-MM-DD in the report's own time zone: read as calendar days, never shifted by the viewer's clock. */
  function daysHtml(timeline) {
    if (!timeline || timeline.length < 2) return '';
    const days = timeline.map(d => { const [y, m, dd] = String(d.date).split('-').map(Number); return { d: new Date(y, m - 1, dd), n: Number(d.useful) || 0 }; });
    const max = Math.max(1, ...days.map(x => x.n)), week = days.length <= 8, dense = days.length > 10;
    const best = days.reduce((a, b) => b.n > a.n ? b : a, days[0]);
    const label = (x, i) => week ? x.d.toLocaleDateString(undefined, { weekday: 'short' }) : (i === 0 || x.d.getDate() === 1 ? x.d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : String(x.d.getDate()));
    const long = x => x.d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
    return `<section class="ps-days"><h4>Day by day${best.n && days.length > 1 ? ` <small>busiest: ${esc(long(best))}, ${num(best.n)}</small>` : ''}</h4><div class="bars${dense ? ' dense' : ''}">${days.map((x, i) => `<div class="bar" title="${esc(long(x))}: ${plural(x.n, 'scan')}"><i style="height:${x.n ? Math.max(2, Math.round(x.n / max * 100)) : 0}%">${dense || !x.n ? '' : `<b class="bar-n">${num(x.n)}</b>`}</i><span>${esc(label(x, i))}</span></div>`).join('')}</div></section>`;
  }
  /* Two findings say something the lists do not: the trend and the busiest time. The rest repeat a list or a number. */
  const SAY = { trend: 'More or fewer than before?', bestWindow: 'When do people scan it?' };
  function sayHtml(findings) {
    const list = (findings || []).filter(f => SAY[f.key] && f.status !== 'none' && f.headline);
    return list.map(f => `<section class="ps-say"><h4>${SAY[f.key]}</h4><p>${esc(f.headline)}</p></section>`).join('');
  }
  function campaignHtml(campaign) {
    if (!campaign) return '';
    const rows = [['before', 'Before the campaign'], ['during', 'During it'], ['after', 'After it']].filter(([k]) => typeof campaign[k] === 'number').map(([k, label]) => ({ label, n: campaign[k] }));
    if (!rows.length) return '';
    return `<section class="ps-say"><h4>The campaign <small>scans a day</small></h4><p>${rows.map(r => `${esc(r.label)}: <b>${esc(r.n)}</b>`).join(' · ')}</p></section>`;
  }
  function bodyHtml(report, days) {
    const t = report.totals, split = report.qrSplit;
    const nums = `<div class="ps-nums"><div><b>${num(t.observed)}</b><span>${t.observed === 1 ? 'scan' : 'scans'} in the last ${days} days</span></div><div><b>${num(t.delivered)}</b><span>reached the page</span></div></div>`;
    const through = t.lost || t.rescued
      ? askHtml('Did everyone get through?', [{ label: 'Reached the page', n: t.delivered }, { label: 'Sent to the backup address', n: t.rescued }, { label: 'Did not get through', n: t.lost }].filter(r => r.n), true)
      : '';
    const how = split ? askHtml('Scanned or tapped?', [{ label: 'Scanned the QR code', n: split.qr }, { label: 'Tapped the link', n: split.tap }].filter(r => r.n)) : '';
    const devices = askHtml('On what?', (report.devices || []).map(r => ({ label: DEVICE[r.value] || r.value, n: r.count, last: r.value === 'other' })));
    const places = askHtml('Where were they?', (report.countries || []).map(r => ({ label: placeName(r.value), n: r.count, last: r.value === 'other' })));
    return `${nums}${daysHtml(report.timeline)}<div class="ps-grid">${how}${devices}${places}${through}</div>${through ? '' : '<p class="ps-ok" style="margin-top:20px">Every scan reached the page.</p>'}${sayHtml(report.findings)}${campaignHtml(report.campaign)}`;
  }

  function render(report) {
    const { link, window: win, totals } = report;
    const name = link.title || link.code;
    document.title = `${name} · kaay.link`;
    $('r-title').textContent = name;
    $('r-sub').textContent = `${fmtDate(win.from)} to ${fmtDate(win.to)}`;
    $('r-qr').src = link.qrUrl; $('r-qr').alt = `QR code for ${name}`;
    $('r-meta').innerHTML = `<b>${esc(stripScheme(link.shortUrl))}</b>A real code: scan it.`;
    $('r-placement').innerHTML = link.placement ? `<span class="tag">${esc(link.placement)}</span>` : '';
    // The report's days are UTC calendar days (the server buckets them so), whatever zone the window was asked in.
    $('r-window').textContent = 'Days are counted on the UTC clock.';
    $('r-shared').textContent = `Shared ${fmtDate(report.sharedAtMs)}${report.expiresAtMs ? `; this page stops working on ${fmtDate(report.expiresAtMs)}.` : '; the owner can take it down at any time.'}`;
    $('r-body').innerHTML = report.notEnoughActivity || !totals
      ? '<div class="quiet"><p class="note"><b>Not enough scans yet.</b> The numbers show once the link has about ten scans in this time, so no single person can be picked out.</p></div>'
      : bodyHtml(report, win.days);
    $('r-error').hidden = true; $('report').hidden = false;
  }

  async function load() {
    if (!token) { showError('No report here', 'This address needs the share token the owner was given. Ask them for the full link.', false); return; }
    $('r-title').textContent = 'Loading…'; $('r-error').hidden = true;
    let res;
    try {
      res = await fetch(`${API_BASE}/kortex/shared/${encodeURIComponent(token)}?tz=${encodeURIComponent(tz)}`, { referrerPolicy: 'no-referrer' });
    } catch (e) { showError('Could not reach the report', 'Check your connection and try again.', true); return; }
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) { showError('This report is no longer shared', 'The owner may have stopped sharing it, or the address expired. Ask them for a fresh one.', false); return; }
    if (res.status === 429) { showError('Too many requests for now', 'Wait a minute and try again.', true); return; }
    if (!res.ok || !data.success || !data.report) { showError('Report unavailable', data.error || 'Something went wrong on our side. Try again in a moment.', true); return; }
    render(data.report);
  }
  $('r-retry').addEventListener('click', load);
  load();
})();
