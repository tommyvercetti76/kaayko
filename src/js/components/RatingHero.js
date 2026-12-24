/**
 * Rating Hero Component
 * Displays a donut-ring score + paddler's briefing with real condition analysis
 */
class RatingHero {
  constructor() {
    this.element = null;
    // Default to imperial (°F/mph) until the user chooses; their choice persists.
    this.useMetric = localStorage.getItem('kaayko_units') === 'metric';
    this.lastRenderData = null;
    this.rawValues = {};
    this._feedbackSpotId = null;
    this._feedbackPredictedScore = null;
    this._feedbackSubmitted = false;
  }

  render(rating, interpretation, weather = {}, forecastData = null, spotId = null) {
    this.lastRenderData = { rating, interpretation, weather };
    this._feedbackSpotId = spotId;
    this._feedbackPredictedScore = rating;
    this._feedbackSubmitted = false;

    // Extract weather values
    const temp          = weather?.temperature ?? '--';
    const wind          = weather?.windSpeed   ?? '--';
    const windDirection = weather?.windDirection || null;   // unknown stays unknown, never "N"
    const uvIndex       = weather?.uvIndex     !== undefined ? weather.uvIndex   : '--';
    const cloudCover    = weather?.cloudCover  !== undefined ? weather.cloudCover : '--';

    // Water temperature is MEASURED OR NOTHING.
    //
    // This used to fall back to "air - 3C" when the API published nothing, and
    // the hero rendered that invented figure directly under the heading
    // "Measured now at the nearest station". On 18 Sep 2026 every one of the 18
    // live spots had no water sensor, so every one of them was showing a
    // fabricated temperature labelled as measured. A user who catches that is
    // right to distrust the score next to it.
    //
    // There was a post-render patch (markEstimatedWaterTemp in forecast.html)
    // meant to overwrite the tile with "No sensor", but it ran one
    // requestAnimationFrame after render, lost the race against the hero's own
    // stat markup, found no label and returned silently. Patching a wrong value
    // afterwards is the wrong shape anyway: the value is never invented now.
    const rawWt = weather?.waterTemp;
    const hasWaterTemp = rawWt !== undefined && rawWt !== null && !isNaN(parseFloat(rawWt));
    const waterTemp = hasWaterTemp ? parseFloat(rawWt) : null;

    // Store raw values for unit switching
    this.rawValues = {
      temp:      temp !== '--' ? parseFloat(temp)  : null,
      waterTemp,
      wind:      wind !== '--' ? parseFloat(wind)  : null,
      windDirection,
      uvIndex:   uvIndex !== '--' ? parseFloat(uvIndex)     : null,
      cloudCover: cloudCover !== '--' ? parseFloat(cloudCover) : null
    };

    // Unit display via the shared formatters (single source of truth)
    const P = window.KaaykoPrefs;
    const dispTempStr  = P.fmtTemp(temp);
    const dispWindStr  = P.fmtWind(wind);
    // No reading -> say so, in the tile itself. Never a number, never an em dash
    // that reads as "loading".
    const dispWaterStr = hasWaterTemp ? P.fmtTemp(waterTemp) : 'No sensor';
    const waterTempClass = hasWaterTemp ? '' : ' wt-none';
    const waterTempTitle = hasWaterTemp
      ? ''
      : 'No water-temperature sensor covers this spot. We do not publish a figure we have not measured.';
    // Shared line-icons (single icon language across the app)
    const ic = (n) => (window.KaaykoIcons ? window.KaaykoIcons.get(n) : '');
    // The conditions block draws Forge's icons (js/kaayko-icons-forge.js, traced from
    // renders Rohan picked, 16 Nov 2026). Where that file is not loaded, the line
    // icon of the same meaning stands in, so a row is never without its mark.
    const fx = (n, fallback) => ic('fx-' + n) || ic(fallback);

    // HOW OLD THIS READING ACTUALLY IS.
    //
    // The hero used to say "OBSERVED · NOW" and "Measured now at the nearest
    // station" over a number that is not from now and was never going to be.
    // Scores are pre-computed on a 15-minute schedule and stored; this page
    // deliberately re-reads the SAME stored score the card showed, so the two
    // can never disagree. Measured 21 Sep 2026: the hero said "NOW" over a
    // value computed twelve minutes earlier. The label now carries the age it
    // actually has. When nothing tells us the age, we say "observed" and stop,
    // rather than asserting a freshness we cannot support.
    const computedAt = weather?.computedAt ? Date.parse(weather.computedAt) : NaN;
    const ageMin = Number.isFinite(computedAt) ? Math.max(0, Math.round((Date.now() - computedAt) / 60000)) : null;
    const ageText = ageMin === null ? ''
      : ageMin < 2 ? ' · JUST NOW'
      : ageMin < 90 ? ` · ${ageMin} MIN AGO`
      : ` · ${Math.round(ageMin / 60)} HR AGO`;
    // 16 Nov 2026: that age is the SCORE's (when it was recomputed). The reading
    // under it has its own, older clock, and "OBSERVED · 8 MIN AGO" claimed the
    // score's age for the observation. When the API says when the provider last
    // updated the reading (conditions.observedAt), "OBSERVED" carries THAT age and
    // the score's goes on the line below. When it does not, the label says what
    // the age really is: when this was scored.
    const fmtAge = (min) => min < 2 ? 'JUST NOW' : min < 90 ? `${min} MIN AGO` : `${Math.round(min / 60)} HR AGO`;
    const obsAt = weather?.observedAt ? Date.parse(weather.observedAt) : NaN;
    const obsMin = Number.isFinite(obsAt) ? Math.max(0, Math.round((Date.now() - obsAt) / 60000)) : null;
    const nowLabel = obsMin !== null ? `OBSERVED · ${fmtAge(obsMin)}` : ageMin !== null ? `SCORED · ${fmtAge(ageMin)}` : 'OBSERVED';
    const sourceText = ageMin === null
      ? 'Measured at the nearest station'
      : obsMin !== null
        ? `Nearest station · scored ${fmtAge(ageMin).toLowerCase()}`
        : 'Nearest station · rescored every 15 minutes';
    // Every reading is placed by NAME. A second pass in forecast.js used to pick
    // rows by position; when Gusts joined the list it read "5 mph" as a compass
    // point and drew every wind arrow due north (found 24 Dec 2026).
    const esc = (t) => window.KaaykoUtil.escapeHtml(String(t));
    const cell = (icon, label, value, o = {}) => `
              <div class="cond-cell${o.cls ? ' ' + o.cls : ''}"${o.title ? ` title="${esc(o.title)}"` : ''}>
                <span class="cond-icon" aria-hidden="true">${icon}</span>
                <div class="cond-text">
                  <span class="cond-label">${label}</span>
                  <span class="cond-value${o.valueCls || ''}">${value}</span>${o.sub ? `
                  <span class="cond-sub">${o.sub}</span>` : ''}
                </div>
              </div>`;
    // Gusts are what tip a boat: always beside the wind, always the provider's own figure.
    const gustKph = parseFloat(weather?.gustSpeed);
    const windText = dispWindStr + (windDirection ? ` from ${esc(windDirection)}` : '');
    const rainPct = parseFloat(weather?.precipChancePercent);
    const uvNum = parseFloat(uvIndex), visKm = parseFloat(weather?.visibility);
    const humid = parseFloat(weather?.humidity), cloudNum = parseFloat(cloudCover);
    const uvCell = Number.isFinite(uvNum) && uvNum > 0 ? cell(ic('sun'), 'UV index', esc(uvIndex)) : '';
    const visCell = Number.isFinite(visKm) && P.fmtDist ? cell(ic('eye'), 'Visibility', P.fmtDist(visKm)) : '';
    // UV and visibility come up beside the wind when they are part of the decision
    // (the briefing's own lines: UV 6 and over, under 9 km); otherwise they wait in the details.
    const uvMatters = uvNum >= 6, visMatters = visKm < 9;
    const primary = [
      cell(fx('wind', 'wind'), 'Wind', windText, { sub: Number.isFinite(gustKph) ? `Gusts ${P.fmtWind(gustKph)}` : '' }),
      cell(fx('thermometer', 'thermometer'), 'Air', dispTempStr),
      cell(fx('water-temp', 'water-temp'), 'Water temp', dispWaterStr, { valueCls: waterTempClass, title: waterTempTitle }),
      Number.isFinite(rainPct) ? cell(fx('rain', 'rain'), 'Rain chance', `${Math.round(rainPct)}%`) : '',
      // A river's flow is as much "the conditions" as its wind.
      weather?.flow?.text ? cell(fx('flow', 'droplet'), 'River flow', esc(weather.flow.text), { title: weather.flow.title }) : '',
      uvMatters ? uvCell : '', visMatters ? visCell : ''
    ].join('');
    const more = [
      Number.isFinite(cloudNum) ? cell(fx('cloud', 'cloud'), 'Cloud cover', `${Math.round(cloudNum)}%`) : '',
      Number.isFinite(humid) ? cell(ic('humidity'), 'Humidity', `${Math.round(humid)}%`) : '',
      uvMatters ? '' : uvCell, visMatters ? '' : visCell
    ].join('');

    const heroHTML = `
      <div class="skill-level-section">
        <div class="header-content">

          <!-- ── Score Ring ── -->
          <div class="rating-section">
            <div class="paddle-score-label">Paddle Score</div>
            ${this.buildScoreRing(rating, weather)}
            <!-- AUDIT-2026-09-18 #6: this hero reads an OBSERVATION
                 (current.json). The 3-day strip below it reads a FORECAST.
                 They legitimately disagree — on Trinity River, 33.9 °C here vs
                 35.4 °C in the same hour of the forecast. Both used to say
                 "NOW", so the page read as broken. Each side now names its own
                 source instead of pretending to agree. -->
            <div class="now-indicator">${nowLabel}</div>
            <div class="reading-source">${sourceText}</div>
          </div>

          <!-- ── Conditions ── -->
          <div class="skill-info">
            <div class="cond-grid">${primary}
            </div>${more ? `
            <details class="cond-more"><summary>More weather</summary><div class="cond-grid">${more}
            </div></details>` : ''}
            <!-- Units are now chosen in Settings (kaayko_units); no per-page toggle here.
                 Display still honors that preference via this.useMetric. -->
          </div>
        </div>

      </div>

      <!-- ── Feedback widget ── -->
      <div class="paddle-feedback" data-submitted="false"${Number.isFinite(parseFloat(rating)) ? '' : ' hidden'}>
        <span class="feedback-prompt">Was this score accurate?</span>
        <div class="feedback-buttons">
          <button class="feedback-btn" data-vote="5"    title="Way better than predicted">👍👍</button>
          <button class="feedback-btn" data-vote="up"   title="Better than predicted">👍</button>
          <button class="feedback-btn" data-vote="ok"   title="About right">👌</button>
          <button class="feedback-btn" data-vote="down" title="Worse than predicted">👎</button>
          <button class="feedback-btn" data-vote="1"    title="Way worse than predicted">👎👎</button>
        </div>
        <span class="feedback-thanks" style="display:none">Thanks for the feedback!</span>
      </div>
    `;

    // ONE root for both blocks. This used to keep only firstElementChild, so
    // the "Was this score accurate?" widget below the score was never put on
    // the page and never wired: not one vote was ever recorded (found
    // 14 Oct 2026). Those votes are the only real-world check on the score.
    const container = document.createElement('div');
    container.className = 'rating-hero-root';
    container.innerHTML = heroHTML;
    this.element = container;

    this.setupFeedback();
    return this.element;
  }

  // ── SVG Donut Ring ────────────────────────────────────────────────────────

  buildScoreRing(rating, weather = {}) {
    // No number is not a zero: "Hard pass, 0 of 5" would be an invented verdict.
    if (!Number.isFinite(parseFloat(rating))) {
      return '<div class="score-mark is-unscored"><div class="score-mark-verdict">No score</div>' +
        '<div class="score-mark-reason">The data for one is missing right now</div></div>';
    }
    const r = Math.max(0, Math.min(5, parseFloat(rating)));
    const color = this.getRingColor(r);
    const label = this.getScoreLabel(r);
    const display = Number(r).toFixed(1);

    // The band leads and the reason follows; the number is an aside with its
    // typical error. "3.0 / 5" in a 5 rem numeral claimed a precision the
    // model (±0.6) does not have, and said nothing about why (14 Oct 2026).
    const P = window.KaaykoPrefs;
    const reason = P.scoreReason ? P.scoreReason(weather.explanations, r, weather.reasonPenalties, weather.alertName) : null;
    const scale = P.scoreScale ? P.scoreScale(r, weather.uncertainty) : `${display} of 5`;
    const esc = (t) => window.KaaykoUtil.escapeHtml(t);
    const word = label.charAt(0) + label.slice(1).toLowerCase();
    return `
      <div class="score-mark" role="img" aria-label="${esc(word)}${reason ? '. ' + esc(reason) : ''}. ${esc(scale)}">
        <div class="score-mark-verdict" aria-hidden="true" style="color:${color}">${esc(word)}</div>
        ${reason ? `<div class="score-mark-reason" aria-hidden="true">${esc(reason)}</div>` : ''}
        <div class="score-mark-scale" aria-hidden="true">${esc(scale)}</div>
      </div>
    `;
  }

  getRingColor(rating) {
    // Single source of truth — tiers match the verdict label (>=3.7 / >=2.7)
    return window.KaaykoPrefs.paddleScoreColor(rating);
  }

  getScoreLabel(rating) {
    const r = parseFloat(rating);
    if (r >= 3.7) return 'WORTH IT';
    if (r >= 2.7) return 'CAREFUL';
    return 'HARD PASS';
  }

  // ── Paddler's Briefing ────────────────────────────────────────────────────

  buildPaddlerBriefing(rating, weather, forecastData) {
    const verdict    = this.getVerdict(rating);
    const conditions = this.analyzeConditions(weather, rating);

    return `
      <div class="paddler-briefing ${verdict.className}">

        <!-- Verdict header -->
        <div class="briefing-verdict">
          <div class="verdict-icon">${verdict.icon}</div>
          <div class="verdict-text">
            <div class="verdict-title">${verdict.title}</div>
            <div class="verdict-subtitle">${verdict.subtitle}</div>
          </div>
        </div>

        <!-- Condition rows -->
        ${conditions.length ? `
        <div class="briefing-conditions">
          ${conditions.map(item => `
            <div class="condition-row row-${item.severity}">
              <span class="cr-icon">${item.icon}</span>
              <div class="cr-body">
                <div class="cr-label">${item.label}</div>
                <div class="cr-detail">${item.detail}</div>
              </div>
            </div>
          `).join('')}
        </div>` : ''}

      </div>
    `;
  }

  getVerdict(rating) {
    const r = parseFloat(rating);
    if (r >= 3.7) return { icon: '✅', title: 'Worth It',   subtitle: 'Conditions look good — go paddle!',                       className: 'verdict-worthit'  };
    if (r >= 2.7) return { icon: '⚠️', title: 'Careful',     subtitle: 'Assess conditions carefully before heading out',           className: 'verdict-careful'  };
    return              { icon: '⛔', title: 'Hard Pass',   subtitle: 'Not recommended — consider postponing or sheltered water', className: 'verdict-hardpass' };
  }

  analyzeConditions(weather, rating) {
    const items = [];
    const w     = weather || {};
    const r     = parseFloat(rating) || 3;

    // ── Phase 1: Applied penalties explain WHY score was reduced ─────────────
    // These are the actual reasons the scoring pipeline docked points.
    //
    // AUDIT-2026-09-18 #22: prefer the STRUCTURED penaltyDetails[] the caller
    // resolved ({code, magnitude, delta, message}). The pre-formatted
    // `penalties` strings remain a fallback for cached responses that predate
    // penaltyDetails — parsed anchored at the END of the line, because a
    // message can carry its own signed figure ("…, +11.2 over wind: -1") and
    // the old unanchored parse read that inner number as the penalty.
    //
    // A factor with no server-supplied text is DROPPED rather than named from
    // its code: the briefing never invents a plausible-sounding reason.
    const pushPenalty = (label, magnitude) => {
      const abs = Math.abs(magnitude);
      if (!isFinite(abs) || abs < 0.1) return;
      const text = String(label || '').trim();
      if (!text) return;
      const sev = abs >= 1.5 ? 'severe' : abs >= 1.0 ? 'danger' : abs >= 0.5 ? 'warning' : 'caution';
      items.push({
        icon: sev === 'severe' ? '⛔' : sev === 'danger' ? '⚠️' : '▲',
        label: text,
        detail: `Score impact: -${abs.toFixed(1)} pts`,
        severity: sev,
        priority: abs >= 1.5 ? 0 : abs >= 1.0 ? 1 : abs >= 0.5 ? 3 : 5
      });
    };

    const details = Array.isArray(w.penaltyDetails) ? w.penaltyDetails : null;
    if (details) {
      details.forEach(d => {
        if (!d || typeof d !== 'object') return;
        const n = typeof d.magnitude === 'number' ? d.magnitude : parseFloat(d.magnitude ?? d.amount);
        pushPenalty(d.message, n);
      });
    } else {
      (w.penalties || []).filter(p => typeof p === 'string').forEach(p => {
        const m = p.match(/^(.*):\s*([-+]?\d+(?:\.\d+)?)\s*(?:pts?)?$/i);
        if (!m) return;
        const amount = parseFloat(m[2]);
        if (!(amount < -0.1)) return;   // the string format signs penalties negative
        pushPenalty(m[1], amount);
      });
    }

    // ── Phase 2: Observable hazard conditions ────────────────────────────────
    const windKph = parseFloat(w.windSpeed);
    if (!isNaN(windKph)) {
      const dir     = w.windDirection ? ` ${w.windDirection}` : '';
      const gustKph = parseFloat(w.gustSpeed) || 0;
      const gustStr = gustKph > windKph * 1.2 ? ` · gusts ${window.KaaykoPrefs.fmtWind(gustKph)}` : '';
      const B       = this.getBeaufortFromKph(windKph);
      if (windKph >= 50) {
        items.push({ icon: '🌪️', label: `Storm-force Wind — ${window.KaaykoPrefs.fmtWind(windKph)}${dir} (B${B})${gustStr}`, detail: 'No paddling under any circumstances', severity: 'severe', priority: 0 });
      } else if (windKph >= 39) {
        items.push({ icon: '⛔',  label: `Gale Wind — ${window.KaaykoPrefs.fmtWind(windKph)}${dir} (B${B})${gustStr}`,        detail: 'Impossible to paddle — capsize very likely', severity: 'severe', priority: 0 });
      } else if (windKph >= 29) {
        items.push({ icon: '💨',  label: `Strong Wind — ${window.KaaykoPrefs.fmtWind(windKph)}${dir} (B${B})${gustStr}`,      detail: 'Whitecaps forming — expert paddlers only', severity: 'danger', priority: 1 });
      } else if (windKph >= 20) {
        items.push({ icon: '🌬️', label: `Moderate Wind — ${window.KaaykoPrefs.fmtWind(windKph)}${dir} (B${B})${gustStr}`,    detail: 'Increased resistance — experienced paddlers', severity: 'warning', priority: 4 });
      }
      // calm/light wind only shown if score is good (Phase 3)
    }

    const wt = parseFloat(w.waterTemp);
    if (!isNaN(wt)) {
      if (wt < 10) {
        items.push({ icon: '🧊', label: `Extreme Cold Water — ${window.KaaykoPrefs.fmtTemp(wt)}`, detail: 'Hypothermia within minutes — drysuit + PFD essential', severity: 'severe', priority: 1 });
      } else if (wt < 15) {
        items.push({ icon: '❄️', label: `Cold Water — ${window.KaaykoPrefs.fmtTemp(wt)}`,         detail: 'Cold shock risk on immersion — wetsuit mandatory', severity: 'danger', priority: 2 });
      }
      // comfortable/warm water only shown if score is good (Phase 3)
    }

    const precip = parseFloat(w.precipMm);
    if (!isNaN(precip) && precip >= 0.1) {
      if (precip >= 5) {
        items.push({ icon: '🌧️', label: `Heavy Rain — ${window.KaaykoPrefs.fmtPrecip(precip)}`,  detail: 'Lightning hazard — seek shelter immediately', severity: 'severe', priority: 0 });
      } else if (precip >= 1) {
        items.push({ icon: '🌦️', label: `Rain — ${window.KaaykoPrefs.fmtPrecip(precip)}`,        detail: 'Reduced visibility — monitor storm development', severity: 'danger', priority: 2 });
      } else {
        items.push({ icon: '🌂', label: `Light Rain — ${window.KaaykoPrefs.fmtPrecip(precip)}`,  detail: 'Watch for developing storms', severity: 'warning', priority: 5 });
      }
    }

    const vis = parseFloat(w.visibility);
    if (!isNaN(vis) && vis < 9) {
      if (vis < 3) {
        items.push({ icon: '🌫️', label: `Very Poor Visibility — ${window.KaaykoPrefs.fmtDist(vis)}`, detail: 'Navigation hazard — stay near shore', severity: 'severe', priority: 1 });
      } else if (vis < 6) {
        items.push({ icon: '🌫️', label: `Poor Visibility — ${window.KaaykoPrefs.fmtDist(vis)}`,      detail: 'Mark your position — stay aware of other vessels', severity: 'danger', priority: 3 });
      } else {
        items.push({ icon: '🌁', label: `Reduced Visibility — ${window.KaaykoPrefs.fmtDist(vis)}`,   detail: 'Limit distance from shore', severity: 'warning', priority: 6 });
      }
    }

    const cloud = parseFloat(w.cloudCover);
    if (!isNaN(cloud) && cloud >= 90) {
      items.push({ icon: '☁️', label: `Overcast — ${cloud.toFixed(0)}%`, detail: 'Active storm system possible — monitor for lightning', severity: 'warning', priority: 6 });
    }

    const uv = parseFloat(w.uvIndex);
    if (!isNaN(uv) && uv >= 6) {
      const sev = uv >= 10 ? 'danger' : uv >= 8 ? 'warning' : 'caution';
      const tag = uv >= 10 ? 'Extreme' : uv >= 8 ? 'Very High' : 'High';
      items.push({ icon: '☀️', label: `${tag} UV — Index ${uv.toFixed(0)}`, detail: 'SPF 50+ sunscreen — reapply every 90 min', severity: sev, priority: 8 });
    }

    // ── Phase 3: Score is good — show favorable conditions as context ─────────
    if (r >= 3.0 && items.filter(i => i.severity !== 'good').length === 0) {
      if (!isNaN(windKph) && windKph < 20) {
        const dir   = w.windDirection ? ` ${w.windDirection}` : '';
        const label = windKph < 2 ? 'Glassy Calm' : windKph < 12 ? 'Light Breeze' : 'Gentle Breeze';
        items.push({ icon: '≈', label: `${label} — ${window.KaaykoPrefs.fmtWind(windKph)}${dir} (B${this.getBeaufortFromKph(windKph)})`, detail: 'Ideal paddling conditions', severity: 'good', priority: 9 });
      }
      if (!isNaN(wt)) {
        if (wt >= 20 && wt < 27) {
          items.push({ icon: '💧', label: `Comfortable Water — ${window.KaaykoPrefs.fmtTemp(wt)}`,  detail: 'Ideal paddling and swimming temperature', severity: 'good', priority: 9 });
        } else if (wt >= 15 && wt < 20) {
          items.push({ icon: '🌊', label: `Cool Water — ${window.KaaykoPrefs.fmtTemp(wt)}`,         detail: 'Wetsuit recommended for extended sessions', severity: 'caution', priority: 7 });
        } else if (wt >= 27) {
          items.push({ icon: '🌡️', label: `Warm Water — ${window.KaaykoPrefs.fmtTemp(wt)}`,         detail: 'Stay hydrated — algae possible in summer', severity: 'caution', priority: 8 });
        }
      }
    }

    // ── Phase 4: Score is poor but nothing specific explains it ──────────────
    if (r < 3.0 && items.length === 0) {
      items.push({ icon: '📊', label: 'Adverse conditions detected', detail: 'ML model identified unfavorable multi-factor pattern', severity: 'warning', priority: 0 });
    }

    if (items.length === 0) {
      items.push({ icon: '✓', label: 'Conditions look favorable', detail: 'No significant hazards detected', severity: 'good', priority: 10 });
    }

    return items.sort((a, b) => a.priority - b.priority).slice(0, 4);
  }

  getForecastSuggestion(currentRating, forecastData) {
    try {
      const forecast = forecastData?.forecast;
      if (!Array.isArray(forecast)) return null;

      const current = parseFloat(currentRating);
      // The LAKE's now (services/spotTime.js), not the viewer's clock — AUDIT-2026-10-03 F1.
      const T = window.KaaykoSpotTime;
      const now = T ? T.nowAt(forecastData?.location) : { hour: new Date().getHours() };

      for (let dayIdx = 0; dayIdx < forecast.length; dayIdx++) {
        const day = forecast[dayIdx];
        const hourly = day?.hourly || {};
        const hours  = Object.keys(hourly).map(Number).sort((a, b) => a - b);

        for (const h of hours) {
          const ahead = T ? T.isAhead(day, h, now, dayIdx) : (dayIdx > 0 || h > now.hour);
          if (!ahead) continue;
          const hData = hourly[h];
          // Never suggest an hour after dark at the lake (same rule as the heatmap and night gate).
          if (T && T.isDaylightHour ? !T.isDaylightHour(hData, h) : hData?.isDay === false) continue;
          const r = parseFloat(hData?.rating ?? hData?.prediction?.rating);
          if (!isNaN(r) && r >= current + 1.0 && r >= 3.0) {
            const dayLabel = (T && day?.date) ? T.relativeDay(day.date, now)
              : dayIdx === 0 ? 'Later today' : dayIdx === 1 ? 'Tomorrow' : (day?.date?.slice(5) || 'Day 3');
            return `Better window: <strong>${dayLabel} at ${this.formatHourDisplay(h)}</strong> — Score ${r.toFixed(1)} (${this.getScoreLabel(r)})`;
          }
        }
      }
    } catch { /* non-fatal */ }
    return null;
  }

  formatHourDisplay(hour) {
    const T = window.KaaykoSpotTime;
    if (T && T.hourLabel) return T.hourLabel(hour);   // one format everywhere: "6 AM"
    const h = parseInt(hour, 10);
    return ((h % 12) || 12) + (h < 12 ? ' AM' : ' PM');
  }

  getBeaufortFromKph(kph) {
    const k = parseFloat(kph);
    if (k < 2)   return 0;
    if (k < 6)   return 1;
    if (k < 12)  return 2;
    if (k < 20)  return 3;
    if (k < 29)  return 4;
    if (k < 39)  return 5;
    if (k < 50)  return 6;
    if (k < 62)  return 7;
    if (k < 75)  return 8;
    if (k < 89)  return 9;
    if (k < 103) return 10;
    if (k < 118) return 11;
    return 12;
  }

  // ── Feedback ──────────────────────────────────────────────────────────────

  setupFeedback() {
    if (!this.element) return;
    const feedbackEl = this.element.querySelector('.paddle-feedback');
    if (!feedbackEl) return;

    feedbackEl.querySelectorAll('.feedback-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        if (this._feedbackSubmitted) return;
        this._feedbackSubmitted = true;

        const vote      = e.currentTarget.dataset.vote;
        const predicted = parseFloat(this._feedbackPredictedScore) || 3;
        const actualScore = {
          '5':    Math.min(5, predicted + 1.5),
          'up':   Math.min(5, predicted + 0.5),
          'ok':   predicted,
          'down': Math.max(1, predicted - 0.5),
          '1':    Math.max(1, predicted - 1.5)
        }[vote] ?? predicted;

        feedbackEl.setAttribute('data-submitted', 'true');
        feedbackEl.querySelector('.feedback-buttons').style.display = 'none';
        feedbackEl.querySelector('.feedback-prompt').style.display  = 'none';
        feedbackEl.querySelector('.feedback-thanks').style.display  = 'inline';

        if (window.apiClient && this._feedbackSpotId) {
          window.apiClient.submitFeedback(
            this._feedbackSpotId, predicted, actualScore,
            { ...(this.rawValues || {}) }
          ).catch(() => {});
        }
      });
    });
  }

  // kept for backward compat
  getRatingColors(rating) {
    const r = parseFloat(rating);
    const color = this.getRingColor(rating);
    return { backgroundColor: color, textColor: '#FFFFFF', borderColor: color };
  }
}

window.RatingHero = RatingHero;
