/**
 * pages/forecast.js — the Paddling Out forecast page (/paddlingout/forecast?id=…).
 *
 * Moved out of forecast.html on 3 Oct 2026, where it was ~790 lines of inline
 * script (the React review's point that this page was the hardest to change).
 * A classic script loaded at the same place the inline one sat, so execution
 * order and globals are unchanged. Depends on prefs.js, util.js, waterType.js,
 * services/spotTime.js, components/RatingHero.js, components/KonditionsHeatmap.js,
 * services/apiClient.js and services/dataTransformer.js, loaded before it.
 */

/** API shapes (contracts/paddling.js); an editor checks field access against them.
 * @typedef {import('../contracts/paddling.js').FastForecastResponse} FastForecastResponse
 * @typedef {import('../contracts/paddling.js').PaddleScoreResponse} PaddleScoreResponse
 * @typedef {import('../contracts/paddling.js').Spot} Spot
 */
document.getElementById('year').textContent = new Date().getFullYear();

// ── API endpoint: single source of truth in prefs.js ────────────────────
function getApiBase() {
  // prod-config.js computes the base once; prefs.js reads it. No host literal here.
  return (window.KaaykoPrefs && window.KaaykoPrefs.kaaykoApiBase)
    ? window.KaaykoPrefs.kaaykoApiBase()
    : window.KAAYKO_API_BASE;
}

// Sync apiClient with prod-config.js if production is forced
if (window.FORCE_PRODUCTION_MODE && window.apiClient) {
  window.apiClient.setMode('production');
}

function getSkillLevelFromRating(rating) {
  const r = parseFloat(rating);
  if (r >= 3.7) return 'WORTH IT';
  if (r >= 2.7) return 'CAREFUL';
  return 'HARD PASS';
}

// ── The lake's clock: services/spotTime.js (one copy of the zone logic) ──
/** The lake's "now" for this forecast — every time-of-day decision uses it. */
/** @param {FastForecastResponse} forecastData @param {Spot} [spot] */
function lakeNow(forecastData, spot) {
  return window.KaaykoSpotTime.nowAt(forecastData?.location, spot);
}

function formatLocalTime(location, spot) {
  try {
    const { zone } = window.KaaykoSpotTime.zoneOf(location, spot);
    if (zone)
      return new Date().toLocaleString('en-US', { timeZone: zone, weekday:'short', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' });
    return 'Local time unavailable';
  } catch { return 'Local time unavailable'; }
}

function formatCoordinates(location, spot) {
  // renderLocationInfo reaches this from a branch where neither source has
  // coordinates — community lakes and custom lat/lng lookups both can — and
  // `undefined.toFixed(4)` threw, taking the whole location card with it.
  const lat = Number(spot?.location?.latitude ?? location?.coordinates?.latitude);
  const lng = Number(spot?.location?.longitude ?? location?.coordinates?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'Coordinates unavailable';
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

// scoreLabel / formatHourDisplay / findBestWindow and the blended hourly
// heatmap now live in /js/components/KonditionsHeatmap.js (shared).


// Map warning text → Material Icon name + tint colour
function getWarningMeta(text) {
  const t = text.toLowerCase();
  if (t.includes('cold') || t.includes('hypotherm') || t.includes('freeze') || t.includes('frost'))
    return { icon: 'thermometer', color: '#7dd3fc' };
  if (t.includes('uv') || t.includes('sunburn') || t.includes('solar'))
    return { icon: 'sun',         color: '#fbbf24' };
  if (t.includes('sun') || t.includes('heat') || t.includes('hot'))
    return { icon: 'sun',         color: '#fbbf24' };
  if (t.includes('wind') || t.includes('gust') || t.includes('breeze'))
    return { icon: 'wind',        color: '#a5f3fc' };
  if (t.includes('storm') || t.includes('thunder') || t.includes('lightning'))
    return { icon: 'spark',       color: '#f59e0b' };
  if (t.includes('wave') || t.includes('swell') || t.includes('chop'))
    return { icon: 'wave',        color: '#67e8f9' };
  if (t.includes('rain') || t.includes('precipit') || t.includes('shower'))
    return { icon: 'rain',        color: '#93c5fd' };
  if (t.includes('fog') || t.includes('mist') || t.includes('visib'))
    return { icon: 'eye',         color: '#d1d5db' };
  if (t.includes('water') || t.includes('current') || t.includes('flow') || t.includes('tide'))
    return { icon: 'droplet',     color: '#38bdf8' };
  if (t.includes('danger') || t.includes('hazard') || t.includes('extreme'))
    return { icon: 'alert',       color: '#f87171' };
  if (t.includes('caution') || t.includes('warning') || t.includes('risk'))
    return { icon: 'alert',       color: '#fbbf24' };
  return   { icon: 'info',        color: '#b5935a' };
}

// Group warnings into hazard categories so near-duplicate lines collapse to one.
function categorize(text) {
  const t = text.toLowerCase();
  // Air and water are separate hazards. No spot has a water sensor yet, so a
  // "Very cold air" line must never be headed "Cold water" (22 Dec 2026).
  if (/cold|hypotherm|freez|frost/.test(t)) {
    return /water/.test(t)
      ? { key:'coldwater', label:'Cold water', icon:'thermometer' }
      : { key:'coldair',   label:'Cold air',   icon:'thermometer' };
  }
  // Same hazard, milder: it joins a cold-air line if there is one, and on its
  // own it is still called cool, not cold.
  if (/cool air/.test(t))                    return { key:'coldair', label:'Cool air', icon:'thermometer', mild:true };
  if (/uv|sunburn|solar/.test(t))            return { key:'uv',    label:'UV',         icon:'sun' };
  if (/heat|hot|summer|sun/.test(t))         return { key:'heat',  label:'Heat',       icon:'sun' };
  if (/wind|gust|breeze/.test(t))            return { key:'wind',  label:'Wind',       icon:'wind' };
  if (/storm|thunder|lightning/.test(t))     return { key:'storm', label:'Storms',     icon:'spark' };
  if (/wave|swell|chop/.test(t))             return { key:'wave',  label:'Waves',      icon:'wave' };
  if (/rain|precip|shower/.test(t))          return { key:'rain',  label:'Rain',       icon:'rain' };
  if (/fog|mist|visib/.test(t))              return { key:'vis',   label:'Visibility', icon:'eye' };
  if (/water|current|flow|tide/.test(t))     return { key:'water', label:'Water',      icon:'droplet' };
  if (/daylight/.test(t))                    return { key:'daylight', label:'Short daylight', icon:'info' };
  return { key:'other', label:'Conditions', icon:'info' };
}

// Collapse to ONE alert per hazard category. Within a category, prefer the line
// that carries a number, so 3 near-identical "heat" lines become "Extreme heat (99°F)".
// A mild line never replaces a stronger one, number or not.
function collapseAlerts(items) {
  const byCat = new Map();
  items.forEach(w => {
    const cat = categorize(w);
    const hasNum = /\d/.test(w);
    const existing = byCat.get(cat.key);
    const wins = !existing
      || (!cat.mild && existing.cat.mild)
      || (!!cat.mild === !!existing.cat.mild && hasNum && !existing.hasNum);
    if (wins) byCat.set(cat.key, { cat, text: w, hasNum });
  });
  return [...byCat.values()];
}

// Server warning/penalty strings embed metric units (e.g. "Extreme heat (42.5°C)").
// Localize via the shared KaaykoPrefs.localizeUnits (single source of truth).
function localizeUnits(text) { return window.KaaykoPrefs.localizeUnits(text); }

// AUDIT-2026-09-18 #8: these alerts used to be headed "Lake alerts" on
// every spot, including Trinity River, whose payload says
// waterType: "river". KaaykoWaterType resolves the noun, and a spot with no
// waterType (the community Lake Arlington row has none) gets the neutral
// "Water alerts" rather than a guess.
function renderTripBriefing(currentData, forecastData, spot) {
  const container = document.getElementById('forecastAlertDrawer');
  if (!container) return;
  const water = window.KaaykoWaterType.of(spot);

  const warnings = window.dataTransformer?.prepareWarningsData?.(forecastData) || [];
  const warningItems = Array.isArray(warnings) ? warnings.map(String) : [warnings].filter(Boolean).map(String);
  const penalties = currentData?.paddleScore?.penaltiesApplied || currentData?.paddleScore?.penalties || [];
  // An official weather alert is named, dated and shown OPEN, as itself. It
  // used to reach this page only as the penalty line "Weather warnings in
  // effect", which fell into the catch-all category and was printed, closed,
  // as "River alerts · Conditions" — for an NWS Wind Advisory (16 Nov 2026).
  const esc = (t) => window.KaaykoUtil.escapeHtml(String(t));
  const zone = currentData?.paddleScore?.daylight?.zone;
  const until = (a) => {
    const ms = a.expires ? Date.parse(a.expires) : NaN;
    if (Number.isFinite(ms)) {
      try { return new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone || undefined }); } catch (_) {}
    }
    return a.untilText || null;
  };
  const warned = (currentData?.paddleScore?.penaltyDetails || []).some(p => p && p.code === 'WARNINGS');
  let official = (Array.isArray(currentData?.paddleScore?.alerts) ? currentData.paddleScore.alerts : [])
    .filter(a => a && a.event).map(a => ({ event: String(a.event), until: until(a) }));
  // A score computed before the API carried the alert's name still says one applied.
  if (!official.length && warned) official = [{ event: 'Weather alert', until: null }];
  penalties
    .filter(Boolean)
    .map(String)
    .filter(item => !(official.length && /^weather warnings in effect/i.test(item)))
    .forEach(item => {
      const clean = item.replace(/:\s*[-+]?\d+\.?\d*\s*(pts?)?$/i, '').trim();
      if (clean && !warningItems.some(existing => existing.toLowerCase() === clean.toLowerCase())) {
        warningItems.push(clean);
      }
    });

  const alerts = collapseAlerts(warningItems);

  if (!alerts.length && !official.length) {
    container.innerHTML = '';
    container.hidden = true;
    return;
  }

  // Name the hazards instead of counting them: "Heat & wind", not "5 conditions".
  const labels = [...official.map(a => a.event), ...alerts.map(a => a.cat.label)];
  let title;
  if (labels.length === 1)      title = labels[0];
  else if (labels.length === 2) title = `${labels[0]} & ${labels[1].toLowerCase()}`;
  else                          title = `${labels[0]}, ${labels[1].toLowerCase()} & ${labels.length - 2} more`;

  const officialHTML = official.map(a => `
      <div class="alert-item alert-item--official">
        <span class="alert-item-icon" style="color:#f87171" aria-hidden="true">${window.KaaykoIcons ? window.KaaykoIcons.get('alert') : ''}</span>
        <span class="alert-item-text"><strong>${esc(a.event)}</strong>${a.until ? ` · until ${esc(a.until)}` : ''}<br><small>Official weather alert for this area. Check the full text with your local weather service before you go.</small></span>
      </div>`).join('');
  const open = official.length > 0;
  const kicker = open ? 'Weather alert' : water.alertsLabel;
  const itemsHTML = officialHTML + alerts.map(a => `
      <div class="alert-item">
        <span class="alert-item-icon" style="color:${getWarningMeta(a.text).color}" aria-hidden="true">${window.KaaykoIcons ? window.KaaykoIcons.get(a.cat.icon) : ''}</span>
        <span class="alert-item-text">${localizeUnits(a.text)}</span>
      </div>`).join('');

  container.hidden = false;
  container.innerHTML = `
    <section class="forecast-alert-banner ${open ? 'is-open' : 'is-closed'}"${open ? ' data-pinned' : ''} role="region" aria-label="${kicker}">
      <button class="alert-summary" type="button" aria-expanded="${open}">
        <span class="alert-mark">${alerts.length + official.length}</span>
        <span class="alert-summary-copy">
          <span class="briefing-kicker">${kicker}</span>
          <span class="alert-summary-title">${title}</span>
        </span>
      </button>
      <button class="alert-dismiss" type="button" aria-label="${water.dismissLabel}">×</button>
      <div class="alert-details"${open ? '' : ' hidden'}>
        <div class="alert-items">${itemsHTML}</div>
      </div>
    </section>
  `;

  const banner = container.querySelector('.forecast-alert-banner');
  const summary = container.querySelector('.alert-summary');
  const details = container.querySelector('.alert-details');
  summary?.addEventListener('click', () => {
    const isOpen = banner.classList.toggle('is-open');
    banner.classList.toggle('is-closed', !isOpen);
    summary.setAttribute('aria-expanded', String(isOpen));
    details.hidden = !isOpen;
  });
  container.querySelector('.alert-dismiss')?.addEventListener('click', () => {
    container.hidden = true;
  });
}

// ── Weather stats graphical bars ────────────────────────────────────────
function enhanceWeatherStats() {
  const container = document.getElementById('ratingHeroContainer');
  if (!container) return;
  const stats = container.querySelectorAll('.weather-stat');
  if (!stats.length) return;

  const COMPASS = {N:0,NNE:22,NE:45,ENE:67,E:90,ESE:112,SE:135,SSE:157,
                   S:180,SSW:202,SW:225,WSW:247,W:270,WNW:292,NW:315,NNW:337};

  // ── Step 1: Remove recalculable elements; keep structural changes ──────
  container.querySelectorAll('.stat-bar-track').forEach(el => el.remove());

  // ── Step 2: Merge Wind Dir into Wind Speed (once per page load) ────────
  if (!container.dataset.windMerged) {
    const windSpeedStat = stats[1];  // index 1 = Wind Speed
    const windDirStat   = stats[2];  // index 2 = Wind Dir
    if (windSpeedStat && windDirStat) {
      const dirText = windDirStat.querySelector('.weather-value')?.textContent?.trim() || '';
      const labelEl = windSpeedStat.querySelector('.weather-label');
      if (dirText && dirText !== '--') {
        // Relabel to "Wind"
        if (labelEl) labelEl.textContent = 'Wind';
        // Inject compass arrow into .weather-data, between value and label
        const deg        = COMPASS[dirText.toUpperCase()] ?? 0;
        const compass    = document.createElement('div');
        compass.className = 'stat-compass';
        compass.innerHTML = `<span class="stat-compass-arrow" style="transform:rotate(${deg}deg)">↑</span>`;
        const weatherData = windSpeedStat.querySelector('.weather-data');
        if (weatherData && labelEl) {
          weatherData.insertBefore(compass, labelEl);
        } else {
          windSpeedStat.appendChild(compass);
        }
      }
      windDirStat.classList.add('stat-hidden');
    }
    container.dataset.windMerged = '1';
  }

  // ── Step 3: Hide Cloud Cover when absent or zero ──────────────────────
  const cloudStat  = stats[5];
  const cloudValue = cloudStat?.querySelector('.weather-value')?.textContent?.trim() || '';
  if (cloudStat) {
    const isAbsent = ['0%', '--', '', '--%', '0'].includes(cloudValue);
    cloudStat.classList.toggle('stat-hidden', isAbsent);
    if (!isAbsent) cloudStat.classList.add('stat-full-width');
    else            cloudStat.classList.remove('stat-full-width');
  }

  // ── Step 4: Add animated bars to visible stats ────────────────────────
  let barIdx = 0;
  stats.forEach(stat => {
    if (stat.classList.contains('stat-hidden')) return;
    const labelEl = stat.querySelector('.weather-label');
    const valueEl = stat.querySelector('.weather-value');
    if (!labelEl || !valueEl) return;

    const label     = labelEl.textContent.trim().toLowerCase();
    const valueText = valueEl.textContent.trim();
    const num       = parseFloat(valueText);
    if (isNaN(num)) { barIdx++; return; }

    let pct = 0, color = '#316d43';

    if (label === 'wind' || label.includes('wind speed')) {
      const v = valueText.includes('mph') ? num * 1.60934 : num;
      pct   = Math.min(100, (v / 40) * 100);
      color = v <= 15 ? '#316d43' : v <= 25 ? '#c59a61' : '#bd3b2b';
    } else if (label.includes('uv')) {
      pct   = Math.min(100, (num / 11) * 100);
      color = num <= 3 ? '#316d43' : num <= 6 ? '#c59a61' : '#bd3b2b';
    } else if (label.includes('water') || label.includes('air')) {
      const c = valueText.includes('°F') ? (num - 32) * 5/9 : num;
      pct   = Math.min(100, Math.max(0, ((c + 10) / 50) * 100));
      color = label.includes('water')
        ? (c >= 18 && c <= 28 ? '#316d43' : c >= 12 ? '#c59a61' : '#bd3b2b')
        : (c >= 15 && c <= 30 ? '#316d43' : c >= 8  ? '#c59a61' : '#bd3b2b');
    } else if (label.includes('cloud')) {
      pct   = Math.min(100, num);
      color = num <= 30 ? '#316d43' : num <= 70 ? '#c59a61' : '#bd3b2b';
    } else if (label.includes('humidity')) {
      pct   = Math.min(100, num);
      color = num >= 30 && num <= 70 ? '#316d43' : '#c59a61';
    } else if (label.includes('wave')) {
      const ft = valueText.toLowerCase().includes(' m') ? num * 3.28084 : num;
      pct   = Math.min(100, (ft / 6) * 100);
      color = ft <= 1 ? '#316d43' : ft <= 2.5 ? '#c59a61' : '#bd3b2b';
    } else { barIdx++; return; }

    const track = document.createElement('div');
    track.className = 'stat-bar-track';
    const fill = document.createElement('div');
    fill.className = 'stat-bar-fill';
    fill.style.cssText = `width:0;background:${color};box-shadow:0 0 8px ${color}90`;
    track.appendChild(fill);
    stat.appendChild(track);
    const delay = 120 + barIdx * 70;
    setTimeout(() => { fill.style.width = pct + '%'; }, delay);
    barIdx++;
  });
}

// ── Component renderers ─────────────────────────────────────────────────
/**
 * @param {PaddleScoreResponse} currentData
 * @param {FastForecastResponse} forecastData
 * @param {Spot} spot
 */
function renderHero(currentData, forecastData, spot) {
  if (!currentData?.paddleScore) return;
  const container = document.getElementById('ratingHeroContainer');
  if (!container) return;
  try {
    const ratingHero = new window.RatingHero();
    container.innerHTML = '';
    const rating = currentData.paddleScore.rating;
    const interpretation = {
      skillLevel: getSkillLevelFromRating(rating),
      recommendation: currentData.paddleScore.interpretation,
      details: `Confidence: ${currentData.paddleScore.confidence} | ML Model: ${currentData.paddleScore.mlModelUsed}`,
      penalties: currentData.paddleScore.penalties || [],
      originalRating: currentData.paddleScore.originalRating || rating,
      totalPenalty: currentData.paddleScore.totalPenalty || 0
    };
    const penaltiesApplied = (currentData.paddleScore.penaltiesApplied || []).slice();
    // Craft adjustment surfaces as a briefing row ("Adjusted for your SUP")
    const craftAdj = currentData.paddleScore.craftAdjustment;
    if (craftAdj && craftAdj.delta < 0) {
      penaltiesApplied.push(`Adjusted for your ${craftAdj.label}: ${craftAdj.delta}`);
    }
    const weather = {
      ...currentData.conditions,
      // When the stored score was computed. The hero prints its age rather
      // than claiming "NOW" over a number from the last warm cycle.
      computedAt: currentData.paddleScore.computedAt || currentData.metadata?.cachedAt || null,
      // The model's own account of what held the score down, and its error
      explanations: currentData.paddleScore.explanations,
      // For the one-line reason only (KaaykoPrefs.scoreReason). Not `penaltyDetails`:
      // the hero's breakdown reads that name and would drop the craft row above.
      reasonPenalties: currentData.paddleScore.penaltyDetails || null,
      // The gauge's own reading, in the conditions block (rivers with a gauge only).
      flow: (spot?.hydrologyNow?.discharge && window.KaaykoPrefs?.fmtFlow) ? {
        text: window.KaaykoPrefs.fmtFlow(spot.hydrologyNow.discharge.cms),
        title: spot.hydrologyNow.gaugeName ? `Measured at ${spot.hydrologyNow.gaugeName}` : ''
      } : null,
      alertName: currentData.paddleScore.alerts?.[0]?.event || null,
      uncertainty: currentData.paddleScore.uncertainty || null,
      penalties: penaltiesApplied,
      originalRating: currentData.paddleScore.originalMLRating || rating,
      totalPenalty: penaltiesApplied.length > 0
        ? penaltiesApplied.reduce((s, p) => {
            const m = typeof p === 'string' ? p.match(/([-+]\d+\.?\d*)/) : null;
            return s + (m ? parseFloat(m[1]) : 0);
          }, 0)
        : 0,
      hasPenalties: penaltiesApplied.length > 0,
      isGoldStandard: currentData.paddleScore.isGoldStandard
    };
    const element = ratingHero.render(rating, interpretation, weather, forecastData, spot?.id || null);
    container.appendChild(element);
    // Inject graphical bars after render. Units no longer change on this page
    // (chosen in Settings), so there's no in-page unit-toggle to re-render for.
    requestAnimationFrame(enhanceWeatherStats);
    requestAnimationFrame(() => markEstimatedWaterTemp(currentData));
    applyNightGate(currentData, forecastData);
  } catch (err) { console.error('RatingHero error:', err); }
}

// Water temperature is MEASURED OR NOTHING. RatingHero now renders
// "No sensor" itself when nothing was measured, so this only has one job
// left: name the gauge when something WAS.
//
// It used to also overwrite an invented figure with "No sensor", and it lost
// that race — one requestAnimationFrame after render the labels did not
// exist yet, `find` returned undefined, and it returned silently, leaving
// "72F" on screen under "Measured now at the nearest station". Retried
// across a few frames now, and correctness no longer depends on it winning.
function markEstimatedWaterTemp(currentData, attempt = 0) {
  const c = currentData?.conditions;
  if (!c || !c.waterTempMeasured || !c.waterTempSource) return;

  const label = [...document.querySelectorAll('#ratingHeroContainer .weather-label')]
    .find(el => /water temp/i.test(el.textContent));
  if (!label) {
    if (attempt < 10) requestAnimationFrame(() => markEstimatedWaterTemp(currentData, attempt + 1));
    return;
  }
  if (label.dataset.wtMarked) return;
  label.dataset.wtMarked = '1';

  const m = document.createElement('span');
  m.className = 'wt-measured';
  m.textContent = ' · measured';
  m.title = `Measured at ${c.waterTempSource.gaugeName}`;
  label.appendChild(m);
}

// ── Night gate ────────────────────────────────────────────────────────────
// Kaayko scores DAYLIGHT paddling only (see methodology + terms). After dark
// the numeral is stood down and the first daylight score takes its place, so
// nobody reads a green "Worth it" at midnight.
/**
 * @param {PaddleScoreResponse} currentData
 * @param {FastForecastResponse} forecastData
 */
function applyNightGate(currentData, forecastData) {
  // The one night rule (KaaykoSpotTime.isNightAt): the lake's sunrise/sunset at
  // this moment, falling back to the API's flag. Cards, search and spot pages
  // use the same call, so they can never disagree with this hero.
  const scoreBlock = currentData?.paddleScore ? { ...currentData.paddleScore, conditions: currentData.conditions } : null;
  const isNight = window.KaaykoSpotTime?.isNightAt
    ? window.KaaykoSpotTime.isNightAt(scoreBlock)
    : (currentData?.conditions?.isDay === false || currentData?.paddleScore?.night?.isNight === true);
  const mark = document.querySelector('.score-mark');
  if (!isNight || !mark) return;
  // "Was this score accurate?" under a hero that shows no score asks about nothing.
  const fb = document.querySelector('.paddle-feedback');
  if (fb) fb.hidden = true;

  // First DAYLIGHT hour in the outlook, with the score already computed for it.
  // isDay must be explicitly true: forecast payloads cached before that field
  // existed would otherwise read as daylight and offer "next window: 10 PM".
  // When no hour carries the flag at all (fully stale cache), fall back to a
  // conservative civil-daylight window rather than guessing.
  const days = forecastData?.forecast || [];
  // AUDIT-2026-10-03 F1: this was the viewer's hour, so Nagpur at 1:30 am,
  // seen from Dallas, skipped its whole morning ("later today at 4 PM").
  const T = window.KaaykoSpotTime;
  const now = lakeNow(forecastData);
  const isDaylight = (hd, h) => T.isDaylightHour(hd, h);   // the shared per-hour rule

  let next = null;
  outer:
  for (let d = 0; d < days.length; d++) {
    const hours = Object.keys(days[d].hourly || {}).map(Number).sort((a, b) => a - b);
    for (const h of hours) {
      const hd = days[d].hourly[String(h)] ?? days[d].hourly[h];
      if (!hd || !isDaylight(hd, h)) continue;
      if (!T.isAhead(days[d], h, now, d)) continue;
      const r = parseFloat(hd.rating ?? hd.prediction?.rating);
      if (isNaN(r)) continue;
      next = { dayIndex: d, date: days[d].date || null, hour: h, rating: Math.round(r * 2) / 2,
        explanations: hd.prediction?.explanations, penaltyDetails: hd.prediction?.penaltyDetails, uncertainty: hd.prediction?.uncertainty || currentData?.paddleScore?.uncertainty || null };
      break outer;
    }
  }

  const P = window.KaaykoPrefs;
  const color = next ? P.paddleScoreColor(next.rating) : 'var(--muted)';
  const label = next
    ? (next.rating >= 3.7 ? 'WORTH IT' : next.rating >= 2.7 ? 'CAREFUL' : 'HARD PASS')
    : '';
  const dayWord = next
    ? (next.date ? T.relativeDay(next.date, now) : (next.dayIndex === 0 ? 'Later today' : next.dayIndex === 1 ? 'Tomorrow' : 'In 2 days'))
    : '';
  const hourWord = next ? formatHourDisplay(next.hour) : '';

  const word = label ? label.charAt(0) + label.slice(1).toLowerCase() : '';
  const reason = next && P.scoreReason ? P.scoreReason(next.explanations, next.rating, next.penaltyDetails, currentData?.paddleScore?.alerts?.[0]?.event) : null;
  const scale = next && P.scoreScale ? P.scoreScale(next.rating, next.uncertainty) : '';
  const esc = (t) => window.KaaykoUtil.escapeHtml(t);
  mark.classList.add('is-night');
  mark.innerHTML =
    '<div class="night-mark" role="img" aria-label="After dark — Kaayko scores daylight paddling only' +
      (next ? `. Next daylight window ${dayWord} at ${hourWord}: ${esc(word)}${reason ? ', ' + esc(reason) : ''}. ${esc(scale)}` : '') + '">' +
      '<div class="night-eyebrow">After dark</div>' +
      '<div class="night-copy">We score daylight paddling only</div>' +
      (next
        ? '<div class="night-next">' +
            '<span class="night-next-label">Next daylight window</span>' +
            `<span class="night-next-score" style="color:${color}">${esc(word)}</span>` +
            (reason ? `<span class="night-next-reason">${esc(reason)}</span>` : '') +
            `<span class="night-next-when">${dayWord} at ${hourWord}</span>` +
            `<span class="night-next-scale">${esc(scale)}</span>` +
          '</div>'
        : '') +
    '</div>';
}

function formatHourDisplay(h) {
  return window.KaaykoSpotTime.hourLabel(h);   // one format everywhere: "6 AM"
}


function getAmenityItems(spot) {
  const yn = value => value === true || String(value).toUpperCase() === 'Y';
  const items = [
    { label: 'Parking', available: yn(spot?.parkingAvl) },
    { label: 'Restrooms', available: yn(spot?.restroomsAvl) }
  ];
  const extra = spot?.amenities;
  if (extra && typeof extra === 'object') {
    Object.keys(extra).forEach(key => {
      if (['parking', 'restrooms'].includes(key)) return;
      items.push({
        label: key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()),
        available: yn(extra[key])
      });
    });
  }
  return items;
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// Enrichment rows — rendered ONLY when the spot doc actually carries the data.
// No data → no row: contextual info here is always real, never inferred.
function enrichmentRows(spot) {
  const rows = [];
  // AUDIT-2026-09-18 #8: the old inline map named only river/lake/ramp, so
  // reservoir, coastal, bay and canal — all offered by the admin editor —
  // rendered no row at all. `known` is false when the spot has no
  // waterType, and an unknown type still prints nothing rather than a guess.
  const water = window.KaaykoWaterType.of(spot);
  if (water.known) {
    rows.push(`<div class="loc-row"><span class="loc-label">Water</span><span>${esc(water.Noun)}</span></div>`);
  }
  if (spot?.launchHint) {
    rows.push(`<div class="loc-row"><span class="loc-label">Launch</span><span>${esc(spot.launchHint)}</span></div>`);
  }
  // Live river data from the spot's USGS gauge (server-attached, cache-backed)
  const hyd = spot?.hydrologyNow;
  if (hyd && hyd.discharge && window.KaaykoPrefs?.fmtFlow) {
    const P = window.KaaykoPrefs;
    const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const month = MONTHS[Number(window.KaaykoSpotTime.nowAt(null, spot).date.slice(5, 7))];
    const bandPhrase = {
      high: `Running well above normal — ${hyd.pctOfNormal ?? '90+'}th percentile for ${month}`,
      above: `Running above normal — ${hyd.pctOfNormal}th percentile for ${month}`,
      normal: `Normal range for ${month}`,
      below: `Running below normal — ${hyd.pctOfNormal}th percentile for ${month}`,
      low: `Low water — ${hyd.pctOfNormal}th percentile for ${month}`
    }[hyd.pctOfNormalBand] || null;
    const staleNote = hyd.stale ? ' <em>(gauge last reported over a day ago)</em>' : '';
    const gaugeLink = hyd.gaugeUrl
      ? ` <a class="loc-coords-link" href="${esc(hyd.gaugeUrl)}" target="_blank" rel="noopener">USGS gauge →</a>` : '';
    // Which gauge, how far from here, and when it was read: a flow figure with
    // none of those is a number to take on trust (it is 13 km downstream here).
    const title = (t) => String(t).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(At|Near|Above|Below|Of)\b/g, (w) => w.toLowerCase()).replace(/, ([A-Za-z]{2})$/, (m, st) => ', ' + st.toUpperCase());
    const readAt = (() => {
      const ms = hyd.discharge.observedAt ? Date.parse(hyd.discharge.observedAt) : NaN;
      if (!Number.isFinite(ms)) return '';
      // The LAKE's clock (the forecast's zone, else the estimate from its
      // coordinates) — never the reader's: a 6:45 PM reading read "7:45 PM" from
      // one time zone east, twenty-six minutes into the future.
      const zone = window.KaaykoSpotTime.nowAt(__lastLocInfo?.location || null, spot).zone;
      if (!zone) return '';
      try { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }); } catch (_) { return ''; }
    })();
    const gaugeBits = [
      hyd.gaugeName ? esc(title(hyd.gaugeName)) : '',
      Number.isFinite(Number(hyd.distanceKm)) && P.fmtDist ? `${P.fmtDist(hyd.distanceKm)} from here` : '',
      readAt ? `read ${readAt}` : ''
    ].filter(Boolean).join(' · ');
    if (gaugeBits) rows.push(`<div class="loc-row"><span class="loc-label">Gauge</span><span>${gaugeBits}</span></div>`);
    rows.push(`<div class="loc-row"><span class="loc-label">River flow</span><span class="flow-${esc(hyd.pctOfNormalBand || 'unknown')}">${P.fmtFlow(hyd.discharge.cms)}${bandPhrase ? ' — ' + bandPhrase : ''}${staleNote}${gaugeLink}</span></div>`);
    if (hyd.gageHeight && P.fmtHeight) {
      rows.push(`<div class="loc-row"><span class="loc-label">Water level</span><span>${P.fmtHeight(hyd.gageHeight.m)}</span></div>`);
    }
  }
  const cov = spot?.cellCoverage;
  if (cov && ['good', 'patchy', 'none'].includes(cov.grade)) {
    const text = cov.grade === 'good'
      ? 'Good coverage near the launch'
      : cov.grade === 'patchy'
        ? 'Patchy signal — download offline maps'
        : 'No signal at the water — download offline maps';
    rows.push(`<div class="loc-row"><span class="loc-label">Cell signal</span><span class="cov-${cov.grade}">${text}</span></div>`);
  }
  return rows.join('');
}

// "Prep" — preparation tips from the server's tips engine (real conditions +
// craft + spot facts). Values arrive metric; formatted here per units pref.
let __prepTips = [];
function renderPrepBlock(tips) {
  if (tips) __prepTips = tips;
  document.querySelectorAll('.prep-block').forEach(el => el.remove());
  const list = (__prepTips || []).filter(t => t && t.title);
  if (list.length === 0) return;
  const host = document.getElementById('prepStack');
  if (!host) return;
  const P = window.KaaykoPrefs;
  const block = document.createElement('div');
  block.className = 'kbg-block prep-block';
  block.innerHTML =
    '<div class="kbg-title">Prep</div>' +
    list.map(t => {
      let detail = String(t.detail || '');
      if (t.values && t.values.waterLiters != null && P?.fmtVolume) {
        detail = detail.replace('{water}', P.fmtVolume(t.values.waterLiters));
      }
      const icon = window.KaaykoIcons?.get?.(t.icon || 'info') || '';
      return `<div class="kbg-row${t.priority === 1 ? ' prep-p1' : ''}"><span class="kbg-icon">${icon}</span>` +
             `<span><strong>${esc(t.title)}</strong><br>${esc(detail)}</span></div>`;
    }).join('');
  // Before the reports block (it mounts once, below the facts), so a units change keeps the order.
  const reports = document.getElementById('spr-block');
  if (reports && reports.parentNode === host) host.insertBefore(block, reports); else host.appendChild(block);
}
window.addEventListener('kaayko:unitschange', () => renderPrepBlock());

// "Know before you go" — sourced, dated spot facts (components/KnowBeforeYouGo.js)
// plus any hand-written localTips.
function renderLocalTips(spot) {
  const host = document.getElementById('prepStack');
  document.querySelectorAll('.kbg-block:not(.prep-block):not(.spr-block)').forEach(el => el.remove()); // idempotent re-render (reports mount once)
  const K = window.KaaykoKBYG;
  if (!host || !K) return;
  const html = K.facts(spot);
  const reports = document.getElementById('spr-block');
  if (html) (reports && reports.parentNode === host ? reports.insertAdjacentHTML('beforebegin', html) : host.insertAdjacentHTML('beforeend', html));
}

// A spot closed to recreation shows no Paddle Score anywhere (cards, search,
// spot pages, here). Its hero becomes the closure, with the source.
function applyClosure(spot) {
  const K = window.KaaykoKBYG;
  if (!K || !K.isPaused(spot)) return false;
  const hero = document.getElementById('ratingHeroContainer');
  if (hero) hero.innerHTML = K.closure(spot);
  ['heatmapContainer', 'forecastAlertDrawer'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
  return true;
}

let __lastLocInfo = null;
window.addEventListener('kaayko:unitschange', () => {
  if (__lastLocInfo) renderLocationInfo(__lastLocInfo.location, __lastLocInfo.spot);
});

// Who added a spot that came from a paddler (Kaayko Scouts, 28 Oct 2026). The API
// sends the name they chose and how many of their lakes are live, never who
// they are; a curated spot has no `addedBy` and gets no row.
function creditRow(spot) {
  const by = spot?.addedBy;
  if (!by) return '';
  const who = by.name ? esc(by.name) : 'A paddler';
  const more = by.name && by.lakes > 1 ? ` <span class="loc-credit-count">&middot; ${Number(by.lakes)} spots on Kaayko</span>` : '';
  return `<div class="loc-row loc-credit"><span class="loc-label">Added by</span><span>${who}${more} <a class="loc-credit-link" href="/paddlingout/scouts">Scouts</a></span></div>`;
}

function renderLocationInfo(location, spot) {
  if (!location) return;
  __lastLocInfo = { location, spot };
  const amenities = getAmenityItems(spot);

  // Coordinates → tappable, opens that exact point on a map
  const lat = spot?.location?.latitude ?? location.coordinates?.latitude;
  const lng = spot?.location?.longitude ?? location.coordinates?.longitude;
  const hasCoords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const pinSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>';
  const coordsCell = hasCoords
    ? `<a class="loc-coords-link" href="https://www.google.com/maps/search/?api=1&query=${Number(lat)},${Number(lng)}" target="_blank" rel="noopener" title="Open this point on a map">${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)} ${pinSvg}</a>`
    : formatCoordinates(location, spot);

  // YouTube — shown only when the lake has a valid video link
  const yt = spot?.youtubeURL;
  const ytOk = typeof yt === 'string' && /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(yt);
  const playSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ytRow = ytOk
    ? `<div class="loc-row"><span class="loc-label">Video</span><span><a class="loc-yt-link" href="${yt.replace(/"/g, '%22')}" target="_blank" rel="noopener">${playSvg} Watch on YouTube</a></span></div>`
    : '';

  document.getElementById('locationInfo').innerHTML = `
    <div class="card-eyebrow">The Spot</div>
    ${creditRow(spot)}
    <div class="loc-row"><span class="loc-label">Region</span><span>${esc(location.region || '—')}, ${esc(location.country || '—')}</span></div>
    <div class="loc-row"><span class="loc-label">Local Time</span><span>${formatLocalTime(location, spot)}</span></div>
    <div class="loc-row"><span class="loc-label">Coordinates</span><span>${coordsCell}</span></div>
    ${enrichmentRows(spot)}
    ${ytRow}
    <div class="loc-row loc-amenities"><span class="loc-label">Amenities</span><span class="amenities-list">
      ${amenities.map(item => `<span class="amenity-pill ${item.available ? 'available' : 'unavailable'}">${item.available ? '✓' : '—'} ${item.label}</span>`).join('')}
    </span></div>
    ${spot?.id && !String(spot.id).startsWith('custom_') ? `<a class="loc-edit" href="/paddlingout/search?mode=add&amp;edit=${encodeURIComponent(spot.id)}">Something wrong or missing? Suggest an edit</a>` : ''}
  `;
  renderLocalTips(spot);
  renderPrepBlock(Array.isArray(spot?.tips) ? spot.tips : []);
}

function renderApiStatus(forecastData) {
  // One source of truth for both halves — they used to be computed from
  // two different expressions and contradicted each other on every score.
  // "🤖 ML forecast | 82ms" was debug output on a public page. Where the score
  // comes from is on the methodology page; the response time is nobody's business
  // but ours. The element stays (other code hides and shows it) and stays empty.
  const el = document.getElementById('apiStatus');
  if (el) { el.textContent = ''; el.hidden = true; }
}

// ── Main load logic ─────────────────────────────────────────────────────
const params = new URLSearchParams(window.location.search);
const spotId    = params.get('id');
let   customLat = params.get('lat');
let   customLng = params.get('lng');
// A favorite saved from a generic (lat/lng) lake is stored with id
// "custom_<lat>_<lng>". Recover the coordinates so it reopens as that lake
// instead of 404-ing on a DB lookup.
if ((!customLat || !customLng) && spotId && spotId.indexOf('custom_') === 0) {
  const parts = spotId.split('_');
  if (parts.length >= 3) { customLat = parts[1]; customLng = parts[2]; }
}
let currentSpot = null;

function showError() {
  document.getElementById('forecastLoading').style.display = 'none';
  document.getElementById('forecastError').style.display = 'flex';
}

// Resolves to a landscape photo from `urls` (random order, at most 3 tried),
// else the first one tried. Loading it here also means the hero's fade-in
// starts with the photo already decoded. Never rejects.
function pickLandscape(urls) {
  const order = urls.slice().sort(() => Math.random() - 0.5).slice(0, 3);
  const size = (src) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / (img.naturalHeight || 1));
    img.onerror = () => resolve(0);
    img.src = src;
  });
  return (async () => {
    for (const src of order) {
      if (await size(src) >= 1.2) return src;
    }
    return order[0];
  })();
}

async function loadForecast() {
  document.getElementById('forecastLoading').style.display = 'flex';
  document.getElementById('forecastError').style.display = 'none';
  document.getElementById('forecastContent').style.display = 'none';

  if (!spotId && !(customLat && customLng)) { showError(); return; }

  const apiBase = getApiBase();

  try {
    let spot;

    if (customLat && customLng) {
      // ── Custom location from search page (no DB entry) ──────────────
      const name = params.get('name') || 'Custom Location';
      const type = params.get('type') || '';
      spot = {
        id: `custom_${customLat}_${customLng}`,
        title: name,
        subtitle: type,
        isCustom: true,
        location: { latitude: parseFloat(customLat), longitude: parseFloat(customLng) },
        imgSrc: []
      };
    } else {
      // ── Known spot from paddling-out DB ─────────────────────────────
      const spotUrl = `${apiBase}/paddlingOut/${encodeURIComponent(spotId)}`;
      const spotRes = await fetch(window.KaaykoPrefs?.withCraft ? window.KaaykoPrefs.withCraft(spotUrl) : spotUrl);
      if (!spotRes.ok) throw new Error('Spot not found');
      spot = await spotRes.json();
    }

    currentSpot = spot;

    // Update title + OG tags immediately so shares reflect the actual lake
    document.getElementById('forecastLakeName').textContent = spot.title;
    document.getElementById('forecastLakeLocation').textContent = spot.subtitle || '';

    // Favorite ★ toggle in the header
    const favSlot = document.getElementById('forecastFavSlot');
    if (favSlot && window.KaaykoPrefs) {
      favSlot.innerHTML = '';
      favSlot.appendChild(window.KaaykoPrefs.makeFavButton({
        id: spot.id, title: spot.title, subtitle: spot.subtitle
      }));
    }
    document.title = `${spot.title} Paddle Forecast | Kaayko`;
    // Update Open Graph / Twitter meta for social sharing
    const _ogTitle    = `${spot.title} Paddle Conditions | Kaayko`;
    const _ogDesc     = `Live AI paddle score for ${spot.title}${spot.subtitle ? ', ' + spot.subtitle : ''}. Wind, water temp, UV index, and 3-day hourly forecast.`;
    const _canonUrl   = `https://kaayko.com/paddlingout/forecast?id=${encodeURIComponent(spot.id)}`;
    const _setMeta    = (sel, val) => { const el = document.querySelector(sel); if (el) el.setAttribute('content', val); };
    _setMeta('meta[property="og:title"]',         _ogTitle);
    _setMeta('meta[property="og:description"]',   _ogDesc);
    _setMeta('meta[property="og:url"]',           _canonUrl);
    _setMeta('meta[name="twitter:title"]',        _ogTitle);
    _setMeta('meta[name="twitter:description"]',  _ogDesc);

    // A random image from the spot's gallery for the hero + page bg — but a
    // LANDSCAPE one. The hero is a wide strip, and a portrait phone photo in
    // it is a band of sky at any height (Browns Point, 11 Oct 2026). Tries
    // up to 3 in random order; a portrait-only gallery still gets its first.
    // Not awaited: the hero fades in once its photo has loaded anyway.
    const imgs = Array.isArray(spot.imgSrc) && spot.imgSrc.length ? spot.imgSrc : [];
    if (imgs.length) {
      pickLandscape(imgs).then(paintHero);
    } else {
      paintHero(spot.headerImage || spot.coverImage || null);
    }

    function paintHero(heroSrc) {
      if (!heroSrc) return;
      // Full-page ultra-faint ambient background
      document.querySelector('.forecast-lake-bg')?.remove();
      const bgEl = document.createElement('div');
      bgEl.className = 'forecast-lake-bg';
      bgEl.style.backgroundImage = `url(${heroSrc})`;
      document.body.prepend(bgEl);

      // Hero image inside the page header
      document.querySelector('.forecast-hero-bg')?.remove();
      const heroEl = document.createElement('div');
      heroEl.className = 'forecast-hero-bg';
      heroEl.style.backgroundImage = `url(${heroSrc})`;
      document.querySelector('.forecast-page-header')?.prepend(heroEl);
    }

    // 2. ONE source of truth for "NOW": known spots render the SAME
    //    craft-adjusted cached score the list page shows (already in the
    //    /paddlingOut/:id response) — a second scoring call here produced
    //    a different number than the card the user just tapped.
    //    The coordinate path survives only for custom lat/lng spots.
    const currentFromSpot = spot?.paddleScore ? Promise.resolve({
      success: true,
      paddleScore: spot.paddleScore,
      conditions: spot.paddleScore.conditions,
      warnings: spot.paddleScore.warnings,
      tips: spot.tips || [],
      metadata: {
        source: spot.paddleScore.predictionSource,
        cached: true,
        cachedAt: spot.paddleScore.computedAt
      }
    }) : null;

    // Closed, or a cold-weather lake out of season: no score is requested at all.
    const paused = window.KaaykoKBYG?.isPaused(spot);
    const [currentData, forecastData] = await Promise.all([
      paused ? Promise.resolve(null) : (currentFromSpot || window.apiClient.getCurrentData(spot.location.latitude, spot.location.longitude))
        .catch(e => { console.warn('getCurrentData failed:', e); return null; }),
      window.apiClient.getFastForecast(spot.location.latitude, spot.location.longitude)
        .catch(e => { console.warn('getFastForecast failed:', e); return null; })
    ]);

    if (!currentData && !forecastData && !paused) throw new Error('Both API calls failed');

    // 3. Render what we have
    window.__kaaykoCurrentData = currentData;
    if (currentData) renderHero(currentData, forecastData, spot);
    if (!paused) renderTripBriefing(currentData, forecastData, currentSpot);
    if (forecastData && !paused) window.KonditionsHeatmap.render(
      document.getElementById('heatmapContainer'), forecastData, window.__kaaykoCurrentData);
    // Arrived from a score in the list (…#heatmapContainer): the heatmap draws after load,
    // so the browser's own jump to the anchor came too early. Go there now it exists.
    if (location.hash === '#heatmapContainer') requestAnimationFrame(function () {
      var h = document.getElementById('heatmapContainer');
      if (h && h.offsetHeight) h.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
    if (forecastData?.location) renderLocationInfo(forecastData.location, spot);
    else renderLocalTips(spot);   // the facts do not depend on the forecast
    applyClosure(spot);
    // What paddlers saw here (components/SpotReports.js): its own call, after the facts.
    if (window.KaaykoReports) window.KaaykoReports.mount(spot);
    if (forecastData) renderApiStatus(forecastData);

    // 4. Show content
    document.getElementById('forecastLoading').style.display = 'none';
    document.getElementById('forecastContent').style.display = 'flex';

  } catch (err) {
    console.error('Forecast page error:', err);
    showError();
  }
}

// Retry
document.getElementById('retryBtn').addEventListener('click', loadForecast);

// Dismiss drawers / popovers when clicking outside them
document.addEventListener('click', function (e) {
  // Close alert drawer expand if open and click is outside
  const alertDrawer = document.getElementById('forecastAlertDrawer');
  if (alertDrawer && !alertDrawer.hidden && !alertDrawer.contains(e.target)) {
    // An official alert stays open: it is not a tooltip to be closed by a stray tap.
    const banner = alertDrawer.querySelector('.forecast-alert-banner.is-open:not([data-pinned])');
    if (banner) {
      banner.classList.remove('is-open');
      banner.classList.add('is-closed');
      banner.querySelector('.alert-summary')?.setAttribute('aria-expanded', 'false');
      const details = banner.querySelector('.alert-details');
      if (details) details.hidden = true;
    }
  }

  // Clear blended heatmap when clicking outside
  const heatmapContainer = document.getElementById('heatmapContainer');
  if (heatmapContainer && !heatmapContainer.contains(e.target)) {
    heatmapContainer.querySelectorAll('.khm-hit').forEach(h => h.classList.remove('is-active'));
    heatmapContainer.querySelectorAll('.khm-bar').forEach(b => b.classList.remove('has-sel'));
    heatmapContainer.querySelectorAll('.khm-cursor').forEach(c => c.classList.remove('visible'));
    heatmapContainer.querySelectorAll('.khm-panel').forEach(p => { p.hidden = true; });
  }
});

// Boot
loadForecast();
