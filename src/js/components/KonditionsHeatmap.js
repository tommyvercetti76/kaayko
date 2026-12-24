/* -------------------------------------------
 * Kaayko Konditions — blended hourly heatmap (khm-*)
 * The one true heatmap. Extracted verbatim from forecast.html so the
 * forecast page, the /paddlingout spot modal and /paddlingout/methodology
 * all render the identical component. Styles: KonditionsHeatmap.css.
 *
 *   KonditionsHeatmap.render(container, forecastData, currentData?)
 *     container    — element the heatmap mounts into
 *     forecastData — { forecast: [ { date, hourly: {6..20} } ], ... }
 *     currentData  — current-conditions payload (best-window + NOW marker);
 *                    optional, pass null when unavailable
 *
 * Also exports the helpers the heatmap is built on:
 *   .findBestWindow(currentData, forecastData)
 *   .formatHourDisplay(hour)   .scoreLabel(score)
 *   .open(container, dayIndex, hour)   show that hour's detail and bring it into view
 * ------------------------------------------- */
(function (global) {
  'use strict';

  function scoreLabel(score) {
    const r = parseFloat(score);
    if (r >= 3.7) return 'WORTH IT';
    if (r >= 2.7) return 'CAREFUL';
    return 'HARD PASS';
  }

  function formatHourDisplay(hour) {
    const T = window.KaaykoSpotTime;
    if (T && T.hourLabel) return T.hourLabel(hour);   // one format everywhere: "6 AM"
    const h = parseInt(hour, 10);
    return ((h % 12) || 12) + (h < 12 ? ' AM' : ' PM');
  }
  function daylightHour(hd, h) {
    const T = window.KaaykoSpotTime;
    return T && T.isDaylightHour ? T.isDaylightHour(hd, h) : !(hd && hd.isDay === false);
  }

  /**
   * The LAKE's now, from the forecast's own location (services/spotTime.js).
   * AUDIT-2026-10-03 F1: this read the viewer's clock, so "this hour", "today"
   * and the best window were wrong for anyone outside the lake's timezone.
   * Pages that do not load spotTime.js keep the old viewer-clock behaviour.
   */
  function lakeNow(forecastData) {
    const T = window.KaaykoSpotTime;
    if (T) return { now: T.nowAt(forecastData?.location), T };
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return { now: { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hour: d.getHours() }, T: null };
  }

  function findBestWindow(currentData, forecastData) {
    const forecast = forecastData?.forecast;
    if (!Array.isArray(forecast)) return null;

    const currentRating = parseFloat(currentData?.paddleScore?.rating ?? 0);
    const { now, T } = lakeNow(forecastData);
    let best = null;

    forecast.slice(0, 3).forEach((day, dayIndex) => {
      const hourly = day?.hourly || {};
      Object.keys(hourly).map(Number).sort((a, b) => a - b).forEach(hour => {
        const ahead = T ? T.isAhead(day, hour, now, dayIndex) : (dayIndex > 0 || hour > now.hour);
        if (!ahead) return;
        const hourData = hourly[String(hour)] || hourly[hour];
        if (!daylightHour(hourData, hour)) return;   // never offer an hour after dark
        const rating = parseFloat(hourData?.mlPrediction?.rating ?? hourData?.prediction?.rating ?? hourData?.rating);
        if (isNaN(rating)) return;
        if (!best || rating > best.score) {
          best = { dayIndex, hour, score: rating, date: day?.date || null };
        }
      });
    });

    if (!best || (best.score < 3 && best.score < currentRating + 0.5)) return null;
    const dayLabel = (T && best.date) ? T.relativeDay(best.date, now)
      : best.dayIndex === 0 ? 'Later today' : best.dayIndex === 1 ? 'Tomorrow' : 'Day 3';
    return {
      ...best,
      dayLabel,
      timeLabel: `${dayLabel} at ${formatHourDisplay(best.hour)}`,
      label: scoreLabel(best.score)
    };
  }

  const KHM_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  const KHM_SPAN = KHM_HOURS[KHM_HOURS.length - 1] - KHM_HOURS[0]; // 14

  function khmSeverity(score) {
    const r = parseFloat(score);
    if (r >= 3.7) return 'good';
    if (r >= 2.7) return 'moderate';
    return 'critical';
  }
  function khmColor(sev) {
    // Canonical tier colors (Careful = amber #c59a61, matching KaaykoPrefs.paddleScoreColor)
    return sev === 'good' ? '#316d43' : sev === 'moderate' ? '#c59a61' : '#bd3b2b';
  }
  function khmRating(h) {
    // Half-point steps, same as every other surface. Snap to 0.5 — NEVER to whole
    // integers (integer rounding made 3.5 render green "4/5 WORTH IT"). Severity
    // and the displayed number derive from this same value, so they can't disagree.
    const r = parseFloat(h?.mlPrediction?.rating ?? h?.prediction?.rating ?? h?.rating);
    return isNaN(r) ? null : Math.round(r * 2) / 2;
  }
  function khmPct(hour) {
    return ((hour - KHM_HOURS[0]) / KHM_SPAN * 100).toFixed(2);
  }
  function khmMacros(hd) {
    // Defensive fallback: never throw if KaaykoPrefs (unit formatters) isn't loaded
    // on the host page — degrade to plain metric rather than breaking the panel.
    const P = window.KaaykoPrefs || {
      fmtWind:   v => `${Math.round(parseFloat(v))} km/h`,
      fmtTemp:   v => `${Math.round(parseFloat(v))}°C`,
      fmtHeight: v => `${parseFloat(v).toFixed(1)} m`,
      fmtDist:   v => `${parseFloat(v).toFixed(1)} km`
    };
    const wind  = parseFloat(hd?.windSpeed);
    const gust  = parseFloat(hd?.gustSpeed);
    const rain  = parseFloat(hd?.chanceOfRain ?? hd?.precipChancePercent);
    const water = parseFloat(hd?.waterTemp);
    const air   = parseFloat(hd?.airTemp ?? hd?.temperature);
    const uv    = parseFloat(hd?.uvIndex ?? hd?.uv);
    const humid = parseFloat(hd?.humidity);
    const vis   = parseFloat(hd?.visibility);
    const wave  = parseFloat(hd?.waveHeight ?? hd?.swellHeight);
    // The API sends a compass point ("ENE"); older payloads sent degrees.
    const dirs  = ['N','NE','E','SE','S','SW','W','NW'];
    const rawDir = hd?.windDirection, deg = parseFloat(rawDir);
    const from  = !isNaN(deg) ? dirs[Math.round(deg/45)%8] : (/^[NSEW]{1,3}$/.test(rawDir || '') ? rawDir : '');
    const out   = [];
    if (!isNaN(wind))  out.push({ icon:'wind',        label:'Wind',       value: P.fmtWind(wind) + (from ? ` from ${from}` : '') });
    if (!isNaN(gust))  out.push({ icon:'wind',        label:'Gusts',      value: P.fmtWind(gust) });
    if (!isNaN(rain))  out.push({ icon:'rain',        label:'Rain chance', value: `${Math.round(rain)}%` });
    if (!isNaN(uv))    out.push({ icon:'sun',         label:'UV Index',   value: uv.toFixed(0) });
    if (!isNaN(water)) out.push({ icon:'water-temp',  label:'Water Temp', value: P.fmtTemp(water) });
    if (!isNaN(air))   out.push({ icon:'thermometer', label:'Air Temp',   value: P.fmtTemp(air) });
    if (!isNaN(wave))  out.push({ icon:'wave',        label:'Wave Ht',    value: P.fmtHeight(wave) });
    if (!isNaN(humid)) out.push({ icon:'humidity',    label:'Humidity',   value:`${Math.round(humid)}%` });
    if (!isNaN(vis))   out.push({ icon:'eye',         label:'Visibility', value: P.fmtDist(vis) });
    return out;
  }

  function render(container, forecastData, currentData = null) {
    if (!container) return;
    const forecast = forecastData?.forecast;
    if (!Array.isArray(forecast) || !forecast.length) return;

    const best        = findBestWindow(currentData, forecastData);
    const { now, T }  = lakeNow(forecastData);
    const currentHour = now.hour;

    // AUDIT-2026-10-03 F5, one "now": the lake's current hour shows the OBSERVED
    // score the hero shows, not a second, forecast number for the same moment.
    // At night there is no observed score to show (the hero says so too).
    const obsBlock = currentData?.paddleScore ? { ...currentData.paddleScore, conditions: currentData.conditions } : null;
    const obsNight = obsBlock && T && T.isNightAt ? T.isNightAt(obsBlock) : false;
    const observed = obsBlock && !obsNight && Number.isFinite(parseFloat(obsBlock.rating))
      ? Math.round(parseFloat(obsBlock.rating) * 2) / 2 : null;
    const isNowCell = (day, di, h) => observed !== null && h === currentHour && (T ? T.isToday(day, now, di) : di === 0);
    const NIGHT = '#120f0a';

    // Build a CSS linear-gradient string from hourly scores. Hours after dark at
    // the lake carry no colour: Kaayko does not score night paddling, anywhere.
    function buildGradient(day, di) {
      const stops = KHM_HOURS.map(h => {
        const hd    = day.hourly?.[String(h)] ?? day.hourly?.[h];
        if (hd && !daylightHour(hd, h)) return `${NIGHT} ${khmPct(h)}%`;
        const score = isNowCell(day, di, h) ? observed : (hd ? khmRating(hd) : null);
        const col   = score !== null ? khmColor(khmSeverity(score)) : '#1e150a';
        return `${col} ${khmPct(h)}%`;
      });
      return `linear-gradient(to right, ${stops.join(', ')})`;
    }

    // Tick marks at fixed hours
    const TICKS = [6, 9, 12, 15, 18, 20];
    const TICK_LABELS = { 6:'6 AM', 9:'9 AM', 12:'12 PM', 15:'3 PM', 18:'6 PM', 20:'8 PM' };

    // A copy fetched before midnight at the lake still opens with the day that has
    // just ended. Past days are not a forecast: dropped, and the indexes kept, so
    // data-day still points into forecastData. (All past = a broken copy: show it.)
    const dated = forecast.slice(0, 3).map((day, di) => ({ day, di }));
    const ahead = dated.filter(({ day }) => !day?.date || day.date >= now.date);
    const shown = ahead.length ? ahead : dated;

    // Every hour in words, for anyone who cannot see the colour or the position.
    const VERDICT = { good: 'Worth it', moderate: 'Careful', critical: 'Hard pass' };
    const hourData = (day, h) => day?.hourly?.[String(h)] ?? day?.hourly?.[h];
    const scoreAt = (day, di, h) => isNowCell(day, di, h) ? observed : khmRating(hourData(day, h));
    function hourName(day, di, h, dayName) {
      const hd = hourData(day, h);
      if (!hd) return `${dayName}, ${formatHourDisplay(h)}, no forecast`;
      if (!daylightHour(hd, h)) return `${dayName}, ${formatHourDisplay(h)}, after dark, not scored`;
      const r = scoreAt(day, di, h);
      return `${dayName}, ${formatHourDisplay(h)}, ${isNowCell(day, di, h) ? 'observed' : 'forecast'}, ` +
        (r === null ? 'no score' : `${VERDICT[khmSeverity(r)]}, ${r} of 5`);
    }

    // The best stretch ahead, not "the best hour": neighbours in the same band within
    // half a point are inside the score's own typical error (0.6), so naming one of
    // them would claim a precision it has not got. Never drawn under Careful: the
    // best of a bad day is not a recommendation.
    function bestSpan() {
      if (!best) return null;
      const di = best.dayIndex, day = forecast[di], top = khmRating(hourData(day, best.hour));
      if (top === null || top < 2.7) return null;
      const good = (h) => {
        const hd = hourData(day, h), r = khmRating(hd);
        const isAhead = T ? T.isAhead(day, h, now, di) : (di > 0 || h > now.hour);
        return hd && isAhead && daylightHour(hd, h) && r !== null && r >= top - 0.5 && khmSeverity(r) === khmSeverity(top);
      };
      let a = KHM_HOURS.indexOf(best.hour), b = a;
      if (a < 0) return null;
      while (a > 0 && good(KHM_HOURS[a - 1])) a--;
      while (b + 1 < KHM_HOURS.length && good(KHM_HOURS[b + 1])) b++;
      return { di, from: KHM_HOURS[a], to: KHM_HOURS[b] };
    }
    const span = bestSpan();

    const daysHTML = shown.map(({ day, di }) => {
      // Labelled from the forecast's own (lake-local) date, not the viewer's calendar.
      const labels = (T && day?.date) ? T.dayLabels(day.date, now) : null;
      const d = new Date(); d.setDate(d.getDate() + di);
      const primary   = labels ? labels.primary : (di === 0 ? 'Today' : di === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US',{weekday:'short'}));
      const secondary = labels ? labels.secondary : d.toLocaleDateString('en-US',{month:'short',day:'numeric'});
      const gradient  = buildGradient(day, di);

      const bestHere = span && span.di === di ? span : null;
      const bestText = bestHere ? (bestHere.from === bestHere.to
        ? `Best hour ${formatHourDisplay(bestHere.from)}`
        : `Best ${formatHourDisplay(bestHere.from)} to ${formatHourDisplay(bestHere.to)}`) : '';

      // Current-hour marker — only today, only within range.
      // AUDIT-2026-09-18 #6: this used to read "NOW", the same word the hero
      // chip used, while the two carry different numbers (Trinity River:
      // 33.9 °C observed vs 35.4 °C forecast for the same hour). The hero is
      // an observation; every cell of this strip is a FORECAST. The marker now
      // says which hour it is, and the strip says what it is.
      const isLakeToday = T ? T.isToday(day, now, di) : di === 0;
      const nowPct = (isLakeToday && currentHour >= KHM_HOURS[0] && currentHour <= KHM_HOURS[KHM_HOURS.length-1])
        ? khmPct(currentHour) : null;

      // Invisible hit-zones, one per hour. One Tab stop a day; arrows move between hours.
      const usable = KHM_HOURS.filter(h => hourData(day, h));
      const first = isLakeToday && usable.includes(currentHour) ? currentHour
        : (usable.find(h => daylightHour(hourData(day, h), h)) ?? usable[0]);
      const hits = KHM_HOURS.map(h => {
        const hd  = hourData(day, h);
        const w   = (1 / KHM_SPAN * 100).toFixed(2);
        const l   = Math.max(0, parseFloat(khmPct(h)) - parseFloat(w)/2).toFixed(2);
        return `<button type="button" class="khm-hit" data-day="${di}" data-hour="${h}"
          style="left:${l}%;width:${w}%" tabindex="${h === first ? 0 : -1}" aria-expanded="false" aria-controls="khm-p${di}"
          aria-label="${hourName(day, di, h, primary)}"${!hd?' disabled':''}></button>`;
      }).join('');

      const ticksHTML = TICKS.map(h => {
        const isFirst = h === TICKS[0], isLast = h === TICKS[TICKS.length-1];
        return `<span class="khm-tick${isFirst?' khm-tick--first':isLast?' khm-tick--last':''}"
          style="left:${khmPct(h)}%">${TICK_LABELS[h]}</span>`;
      }).join('');

      return `
        <div class="khm-day" data-day="${di}">
          <div class="khm-day-label">
            <strong>${primary}</strong><span>${secondary}</span>${bestText ? `<em class="khm-best-tag">${bestText}</em>` : ''}
          </div>
          <div class="khm-bar-shell">
            <div class="khm-bar" data-day="${di}" style="background:${gradient}" role="group" aria-label="${primary}, by the hour">
              ${nowPct !== null ? `<div class="khm-now${parseFloat(nowPct) > 62 ? ' khm-now--flip' : ''}" style="left:${nowPct}%" aria-label="Current hour — ${observed !== null ? 'observed' : 'forecast'}"><span>THIS HOUR</span></div>` : ''}
              ${bestHere ? `<div class="khm-best-line" aria-hidden="true" style="left:${khmPct(bestHere.from)}%;width:${Math.max(1.5, khmPct(bestHere.to) - khmPct(bestHere.from))}%"></div>` : ''}
              <div class="khm-cursor" aria-hidden="true"></div>
              ${hits}
            </div>
            <div class="khm-ticks" aria-hidden="true">${ticksHTML}</div>
          </div>
          <div class="khm-panel" id="khm-p${di}" aria-live="polite" hidden></div>
        </div>`;
    }).join('');

    // The forecast is cached for hours and the strip never said so (it was 3.5
    // hours old on 16 Nov 2026). Under 20 minutes is "now" to anyone planning.
    const fetchedAt = Date.parse(forecastData?.metadata?.cacheTime || forecastData?.metadata?.timestamp || '');
    const fetchedMin = Number.isFinite(fetchedAt) ? Math.round((Date.now() - fetchedAt) / 60000) : null;
    const fetchedText = fetchedMin !== null && fetchedMin >= 20
      ? ` <span class="khm-source khm-fetched">Fetched ${fetchedMin < 90 ? fetchedMin + ' min' : Math.round(fetchedMin / 60) + ' hr'} ago</span>` : '';
    // When no daylight hour ahead reaches "Careful", say it in words. The strip
    // showed three red bars and left the reader to conclude that for themselves;
    // the "best window" marker (findBestWindow) rightly stays silent then.
    let aheadMax = null;
    forecast.forEach((day, di) => {
      Object.keys(day?.hourly || {}).forEach((k) => {
        const hd = day.hourly[k], h = Number(k), r = parseFloat(hd?.rating ?? hd?.prediction?.rating);
        if (!hd || hd.isDay === false || isNaN(r)) return;
        if (T && T.isAhead && !T.isAhead(day, h, now, di)) return;
        aheadMax = aheadMax === null ? r : Math.max(aheadMax, r);
      });
    });
    const noWindow = aheadMax !== null && aheadMax < 2.7
      ? `<p class="khm-none">${shown.length === 1 ? 'Nothing above Hard pass today.' : `Nothing above Hard pass in the next ${shown.length} days.`}</p>` : '';

    container.innerHTML = `
      <div class="khm-wrap">
        <div class="khm-head">
          <div>
            <span class="khm-eyebrow">${shown.length}-day forecast</span>
            <span class="khm-source">${observed !== null ? 'This hour observed, later hours forecast' : 'Forecast, not observed conditions'}</span>${fetchedText}
          </div>
          <div class="khm-legend">
            <span><i class="khm-dot" style="background:#bd3b2b"></i>Hard pass</span>
            <span><i class="khm-dot" style="background:#c59a61"></i>Careful</span>
            <span><i class="khm-dot" style="background:#316d43"></i>Worth it</span>
          </div>
        </div>
        ${noWindow}
        ${daysHTML}
      </div>`;

    const setOpen = (hit) => container.querySelectorAll('.khm-hit')
      .forEach(h => h.setAttribute('aria-expanded', String(h === hit)));

    // ── Interactions ────────────────────────────────────────────────────
    container.querySelectorAll('.khm-hit:not([disabled])').forEach(hit => {
      hit.addEventListener('click', () => {
        const di    = parseInt(hit.dataset.day, 10);
        const hour  = parseInt(hit.dataset.hour, 10);
        const bar   = container.querySelector(`.khm-bar[data-day="${di}"]`);
        const cursor = bar?.querySelector('.khm-cursor');
        const panel = container.querySelector(`#khm-p${di}`);
        const wasActive = hit.classList.contains('is-active');

        // Close other days
        forecast.forEach((_, idx) => {
          if (idx === di) return;
          container.querySelectorAll(`.khm-hit[data-day="${idx}"]`).forEach(h => h.classList.remove('is-active'));
          const ob = container.querySelector(`.khm-bar[data-day="${idx}"]`);
          if (ob) ob.classList.remove('has-sel');
          ob?.querySelector('.khm-cursor')?.classList.remove('visible');
          const op = container.querySelector(`#khm-p${idx}`);
          if (op) op.hidden = true;
        });

        // Clear this day's hits
        container.querySelectorAll(`.khm-hit[data-day="${di}"]`).forEach(h => h.classList.remove('is-active'));

        if (wasActive) {
          bar?.classList.remove('has-sel');
          cursor?.classList.remove('visible');
          if (panel) panel.hidden = true;
          setOpen(null);
          return;
        }

        hit.classList.add('is-active');
        setOpen(hit);
        container.querySelectorAll(`.khm-hit[data-day="${di}"]`).forEach(h => { h.tabIndex = h === hit ? 0 : -1; });
        bar?.classList.add('has-sel');

        // Place the cursor at the tapped hour, THEN reveal it. When it is
        // already showing on this bar, hide → move → show so it never slides.
        if (cursor) {
          const wasVisible = cursor.classList.contains('visible');
          cursor.classList.remove('visible');
          const place = () => {
            cursor.style.left = `${khmPct(hour)}%`;
            void cursor.offsetWidth;            // commit the position before the fade-in
            cursor.classList.add('visible');
          };
          if (wasVisible) setTimeout(place, 90); else place();
        }

        // Build panel
        const hd = forecast[di]?.hourly?.[String(hour)] ?? forecast[di]?.hourly?.[hour];
        if (!hd || !panel) return;
        // Previous / next hour: the hour strips are 18-23px wide on a phone.
        const row = [...container.querySelectorAll(`.khm-hit[data-day="${di}"]:not([disabled])`)];
        const at = row.indexOf(hit);
        const step = (to, cls, text) => to
          ? `<button type="button" class="khm-step ${cls}" data-to="${to.dataset.hour}" aria-label="${to.getAttribute('aria-label')}">${text(formatHourDisplay(to.dataset.hour))}</button>`
          : '<span></span>';
        const stepsHTML = `<div class="khm-steps">${step(row[at - 1], 'khm-step--prev', t => `‹ ${t}`)}${step(row[at + 1], 'khm-step--next', t => `${t} ›`)}</div>`;
        const wireSteps = () => panel.querySelectorAll('.khm-step').forEach(btn => btn.addEventListener('click', (e) => {
          e.stopPropagation();   // this button is about to be replaced; the page must not take it for a click outside
          const cls = btn.classList.contains('khm-step--prev') ? '.khm-step--prev' : '.khm-step--next';
          row.find(h => h.dataset.hour === btn.dataset.to)?.click();
          (panel.querySelector(cls) || panel.querySelector('.khm-step'))?.focus({ preventScroll: true });
        }));
        if (!daylightHour(hd, hour)) {
          panel.hidden = false;
          panel.innerHTML = `
            <div class="khm-panel-inner" style="--pc:#8a7a55">
              <div class="khm-panel-hdr">
                <div class="khm-panel-left">
                  <span class="khm-panel-time">${formatHourDisplay(hour)}</span>
                  <span class="khm-panel-kind">After dark</span>
                  <span class="khm-panel-verdict">Not scored</span>
                </div>
              </div>
              <p class="khm-panel-night">Kaayko scores daylight paddling only.</p>
              ${stepsHTML}
            </div>`;
          wireSteps();
          return;
        }
        const nowCell = isNowCell(forecast[di], di, hour);
        const c      = currentData?.conditions || {};
        const score  = nowCell ? observed : khmRating(hd);
        // A missing score is "No score", never the worst verdict.
        const sev    = score !== null ? khmSeverity(score) : null;
        const col    = sev ? khmColor(sev) : '#8a7a55';
        const label  = sev ? VERDICT[sev] : 'No score';
        const macros = khmMacros(nowCell
          ? { windSpeed: c.windSpeed, windDirection: c.windDirection, gustSpeed: c.gustSpeed, precipChancePercent: c.precipChancePercent, airTemp: c.temperature, uvIndex: c.uvIndex, humidity: c.humidity, visibility: c.visibility, waterTemp: c.waterTemp }
          : hd);

        panel.hidden = false;
        panel.innerHTML = `
          <div class="khm-panel-inner" style="--pc:${col}">
            <div class="khm-panel-hdr">
              <div class="khm-panel-left">
                <span class="khm-panel-time">${formatHourDisplay(hour)}</span>
                <span class="khm-panel-kind">${nowCell ? 'Observed' : 'Forecast'}</span>
                <span class="khm-panel-verdict"><i class="khm-dot" style="background:${col}"></i>${label}</span>
              </div>
              <div class="khm-panel-scale">${score != null && window.KaaykoPrefs?.scoreScale ? window.KaaykoUtil.escapeHtml(window.KaaykoPrefs.scoreScale(score)) : '—'}</div>
            </div>
            ${(() => {
              const P = window.KaaykoPrefs;
              const ex = nowCell ? currentData?.paddleScore?.explanations : hd.prediction?.explanations;
              const pd = nowCell ? currentData?.paddleScore?.penaltyDetails : hd.prediction?.penaltyDetails;
              const why = P && P.scoreReason ? P.scoreReason(ex, score, pd, currentData?.paddleScore?.alerts?.[0]?.event) : null;
              return why ? `<p class="khm-panel-why">${window.KaaykoUtil.escapeHtml(why)}</p>` : '';
            })()}
            <div class="khm-macros">
              ${macros.map(m=>`
                <div class="khm-macro">
                  <span class="khm-macro-icon" aria-hidden="true">${window.KaaykoIcons ? window.KaaykoIcons.get(m.icon) : ''}</span>
                  <div class="khm-macro-body">
                    <span class="khm-macro-label">${m.label}</span>
                    <span class="khm-macro-value">${m.value}</span>
                  </div>
                </div>`).join('')}
            </div>
            ${stepsHTML}
          </div>`;
        wireSteps();
      });

      hit.addEventListener('keydown', (e) => {
        const row = [...container.querySelectorAll(`.khm-hit[data-day="${hit.dataset.day}"]:not([disabled])`)];
        const i = row.indexOf(hit);
        const to = e.key === 'ArrowRight' ? row[i + 1] : e.key === 'ArrowLeft' ? row[i - 1]
          : e.key === 'Home' ? row[0] : e.key === 'End' ? row[row.length - 1] : null;
        if (!to) return;
        e.preventDefault();
        row.forEach(h => { h.tabIndex = h === to ? 0 : -1; });
        to.focus();
      });
    });
  }

  /** Show one hour's detail (idempotent) and bring it into view. */
  function open(container, dayIndex, hour) {
    const hit = container?.querySelector(`.khm-hit[data-day="${dayIndex}"][data-hour="${hour}"]:not([disabled])`);
    if (!hit) return false;
    if (!hit.classList.contains('is-active')) hit.click();
    hit.focus({ preventScroll: true });
    const calm = global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    hit.closest('.khm-day')?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    return true;
  }

  global.KonditionsHeatmap = { render, open, findBestWindow, formatHourDisplay, scoreLabel };
})(window);
