/**
 * pages/search.js — Search controller for /paddlingout/search
 *
 * The map is the input. Three ways in, one path out:
 *   type → suggestions → pick (map flies there, search runs)
 *   tap the map → pin drops, search runs at the tap
 *   locate me → pin drops at the device, search runs
 * …→ searchAt(lat, lng, label, radiusKm) → /nearbyWater → rows + pins → batch scores.
 *
 * One `state`, one `render()`. Every DOM write goes through render() or a
 * small render* helper; handlers only change state and call the action.
 *
 * Depends on (load order in search.html): prefs.js, util.js, services/geo.js,
 * kaayko-icons.js, Leaflet, components/PinPicker.js, components/PaddleCard.js.
 */
(function () {
  'use strict';
  var U = window.KaaykoUtil, G = window.KaaykoGeo, P = window.KaaykoPrefs, I = window.KaaykoIcons;
  var API = U.apiBase();

  // ── State ──────────────────────────────────────────────────────────────────
  var state = {
    mode: 'idle',          // idle · locating · searching · results · empty · error
    query: '',
    center: null,          // { lat, lng }
    radiusKm: 30,
    label: '',
    bodies: [],            // generic water bodies from /nearbyWater
    coveredNear: [],       // curated spots within radius
    scores: new Map(),     // "lat,lng" → score block { rating, night, daylight, … } | null
    scoreNote: '',         // e.g. daily limit reached
    cached: false, sources: [],
    suggestions: [],       // [{ value, lat, lng, radiusKm, covered, id }]
    suggestIndex: -1,
    covered: [],           // every curated spot (loaded once)
    error: ''
  };
  var gen = 0;                       // invalidates late responses
  var rows = new Map();              // key → row element (for setScore)
  var picker = null;

  // ── DOM ────────────────────────────────────────────────────────────────────
  var $ = function (id) { return document.getElementById(id); };
  var inputEl = $('search-input'), clearBtn = $('search-clear'), gpsBtn = $('btn-gps'),
      suggestEl = $('search-suggest'), statusEl = $('search-status'), hintEl = $('search-map-hint'),
      hereBtn = $('search-here-btn'), popularSection = $('popular-section'), popularChips = $('popular-chips'),
      coveredEl = $('covered-section'), resultsHeader = $('results-header'), resultsCount = $('results-count'),
      resultsHint = $('results-hint'), resultsList = $('results-list'), refreshBtn = $('refresh-btn'),
      saveAreaBtn = $('save-area-btn'), areaChip = $('my-area-chip'), areaLabel = $('my-area-label'), areaChange = $('my-area-change');

  var POPULAR = [
    { name: 'Lavon Lake, TX', lat: 33.0815, lng: -96.4775 }, { name: 'Lewisville Lake, TX', lat: 33.1439, lng: -96.9759 },
    { name: 'Lake Washington, WA', lat: 47.6553, lng: -122.2571 }, { name: 'Lake Tahoe, CA', lat: 39.0931, lng: -120.0325 },
    { name: 'Yellowstone Lake, WY', lat: 44.4759, lng: -110.5886 }, { name: 'Lake Ontario, NY', lat: 43.9520, lng: -76.1743 },
    { name: 'London, UK', lat: 51.5085, lng: -0.1257 }, { name: 'Sydney, AU', lat: -33.8688, lng: 151.2093 }
  ];
  var MY_AREA_KEY = 'kaayko_my_area';
  var keyOf = function (lat, lng) { return Number(lat).toFixed(6) + ',' + Number(lng).toFixed(6); };

  // ── Map ────────────────────────────────────────────────────────────────────
  picker = window.PinPicker && window.PinPicker.create($('search-map'), {
    // Draggable: the pin lands where the geocoder thinks the lake is, and the
    // launch you care about is somewhere along the shore. Dragging it re-runs
    // the search from where you put it, exactly like tapping the map does.
    center: [39.5, -98.35], zoom: 4, pickable: true, draggable: true,
    onPick: function (lat, lng, how) {
      var r = U.clamp(picker.radiusKm(), 10, 30);
      searchAt(lat, lng, how === 'drag' ? 'this spot' : lat.toFixed(3) + ', ' + lng.toFixed(3), r,
        { pin: how !== 'drag', fly: false });
    },
    // Only after the PERSON moves the map. The fly-to and fit that follow
    // every search used to raise it at once (phone audit, 21 Oct 2026),
    // covering the pins with a button nobody had asked for yet.
    onMove: function () { if (userMoved && (state.mode === 'results' || state.mode === 'empty')) hereBtn.hidden = false; }
  });
  var userMoved = false;
  if (picker && picker.map) {
    picker.map.on('dragstart', function () { userMoved = true; });
    var mapEl = picker.map.getContainer();
    mapEl.addEventListener('wheel', function () { userMoved = true; }, { passive: true });
    mapEl.addEventListener('touchstart', function (e) { if (e.touches && e.touches.length > 1) userMoved = true; }, { passive: true });
    mapEl.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.leaflet-control-zoom')) userMoved = true; });
  }
  hereBtn.addEventListener('click', function () {
    if (!picker) return;
    var c = picker.center();
    hereBtn.classList.add('busy');
    searchAt(c.lat, c.lng, 'this area', U.clamp(picker.radiusKm(), 10, 60), { pin: false, fly: false, force: true })
      .finally(function () { hereBtn.classList.remove('busy'); });
  });

  // ── Covered (curated) spots — loaded once, matched by name and by distance ─
  var coveredReady = U.fetchJson(API + '/paddlingOut', { timeoutMs: 12000 }).then(function (r) {
    var list = Array.isArray(r.data) ? r.data : [];
    state.covered = list.map(function (s) {
      var loc = s.location || {};
      return { id: s.id, name: s.title || s.lakeName || s.id || '', subtitle: s.subtitle || '',
        lat: Number(loc.latitude), lng: Number(loc.longitude), rating: s.paddleScore && s.paddleScore.rating != null ? s.paddleScore.rating : null,
        score: s.paddleScore && typeof s.paddleScore === 'object' ? s.paddleScore : null, status: s.status || null };
    }).filter(function (s) { return s.name && Number.isFinite(s.lat) && Number.isFinite(s.lng); });
  }).catch(function () {});

  function matchCovered(q) {
    q = String(q || '').toLowerCase().trim();
    if (q.length < 2) return [];
    var toks = q.split(/\s+/).filter(Boolean);
    return state.covered.map(function (s) {
      var name = s.name.toLowerCase(), hay = (s.name + ' ' + s.subtitle).toLowerCase(), score = 0;
      if (name.indexOf(q) === 0) score += 100; else if (name.indexOf(q) !== -1) score += 60;
      var matched = toks.filter(function (t) { return hay.indexOf(t) !== -1; }).length;
      score += matched * 20;
      return { s: s, score: score, all: matched === toks.length };
    }).filter(function (x) { return x.score > 0 && x.all; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 4).map(function (x) { return x.s; });
  }
  /**
   * The spot someone named outright: every word of its name is there, and every
   * other word is in its place line. "Turquoise Lake" or "Turquoise Lake, Colorado"
   * is ours in Leadville; the geocoder alone answered with one in British Columbia.
   * "Turquoise Lake Banff" is somebody else's and still goes to the geocoder.
   */
  function namedCovered(q) {
    var words = function (s) { return String(s || '').toLowerCase().split(/[^a-z0-9\u00c0-\u024f]+/).filter(Boolean); };
    var typed = words(q);
    if (!typed.length) return null;
    return state.covered.find(function (s) {
      var name = words(s.name), place = words(s.subtitle);
      return name.length && name.every(function (w) { return typed.indexOf(w) !== -1; }) &&
        typed.every(function (w) { return name.indexOf(w) !== -1 || place.some(function (p) { return p.indexOf(w) === 0; }); });
    }) || null;
  }
  function coveredWithin(lat, lng, radiusKm) {
    return state.covered
      .filter(function (s) { return U.haversineKm(lat, lng, s.lat, s.lng) <= radiusKm; })
      .sort(function (a, b) { return U.haversineKm(lat, lng, a.lat, a.lng) - U.haversineKm(lat, lng, b.lat, b.lng); });
  }
  function normName(n) { return String(n || '').toLowerCase().replace(/\s+(lake|reservoir|river)$/, '').trim(); }
  function bodyIsCovered(body) {
    var bn = normName(body.name);
    return state.coveredNear.some(function (c) {
      var d = U.haversineKm(body.lat, body.lng, c.lat, c.lng);
      if (d < 3.2) return true;
      var cn = normName(c.name);
      return d < 19 && cn && bn && (cn === bn || cn.indexOf(bn) !== -1 || bn.indexOf(cn) !== -1);
    });
  }

  // ── Actions ────────────────────────────────────────────────────────────────
  function setStatus(msg, type) { statusEl.textContent = msg || ''; statusEl.className = 'search-status' + (type ? ' ' + type : ''); }

  var updateSuggestions = U.debounce(function () {
    var q = inputEl.value.trim();
    state.query = q;
    if (q.length < 2) { state.suggestions = []; renderSuggestions(); return; }
    var covered = matchCovered(q).map(function (s) { return { value: s.name, lat: s.lat, lng: s.lng, radiusKm: 25, covered: true, id: s.id }; });
    state.suggestions = covered; renderSuggestions();
    if (q.length < 3) return;
    G.suggest(q).then(function (list) {
      if (inputEl.value.trim() !== q) return;           // stale
      var rest = list.filter(function (x) { return !covered.some(function (c) { return c.value === x.value; }); });
      // Nearest to what the map shows first: "Lake Coleman" from a US map is Texas, not Victoria.
      var mc = picker && picker.center ? picker.center() : null;
      if (mc) rest.sort(function (a, b) { return U.haversineKm(mc.lat, mc.lng, a.lat, a.lng) - U.haversineKm(mc.lat, mc.lng, b.lat, b.lng); });
      state.suggestions = covered.concat(rest);
      state.suggestIndex = -1; renderSuggestions();
    });
  }, 300);

  function pickSuggestion(sg) {
    inputEl.value = sg.value; clearBtn.classList.add('visible');
    // Carry the water body's own name, not the whole address — it is what
    // Add-a-lake wants in its name field.
    state.query = sg.name || sg.value;
    state.suggestions = []; renderSuggestions();
    if (sg.covered && sg.id) { window.location.href = '/paddlingout/forecast?id=' + encodeURIComponent(sg.id); return; }
    searchAt(sg.lat, sg.lng, sg.value, sg.radiusKm || 30, { pin: true, fly: true });
  }

  function submitText() {
    var q = inputEl.value.trim();
    if (!q) { setStatus('Type a lake, river or city, drag the pin, or use your location.', 'error'); return; }
    // Only the debounced suggest path used to record this, so a submit that
    // skipped it (paste + Enter, a restored value, the ?q= deep link) lost the
    // name — and with it the "Add <name>" the empty state is supposed to offer.
    state.query = q;
    state.suggestions = []; renderSuggestions();
    setStatus('Finding ' + q + '…', 'loading');
    var myGen = ++gen;
    // A ?q= link runs this before our own spots have loaded, so wait for them.
    coveredReady.then(function () {
      if (myGen !== gen) return null;
      renderCovered(matchCovered(q));
      var ours = namedCovered(q);
      return ours ? { lat: ours.lat, lng: ours.lng, label: ours.name, radiusKm: 30 } : G.forward(q);
    }).then(function (geo) {
      if (myGen !== gen) return;
      if (!geo) { setStatus('Couldn’t find “' + q + '”. Try a nearby town, or tap the map.', 'error'); state.mode = 'error'; return; }
      searchAt(geo.lat, geo.lng, geo.label, geo.radiusKm, { pin: true, fly: true });
    });
  }

  function locate() {
    if (!navigator.geolocation) { setStatus('Location is not available here. Tap the map instead.', 'error'); return; }
    state.mode = 'locating'; gpsBtn.classList.add('loading'); setStatus('Finding you…', 'loading');
    navigator.geolocation.getCurrentPosition(function (pos) {
      gpsBtn.classList.remove('loading');
      var lat = pos.coords.latitude, lng = pos.coords.longitude;
      inputEl.value = lat.toFixed(4) + ', ' + lng.toFixed(4); clearBtn.classList.add('visible');
      searchAt(lat, lng, 'your location', 30, { pin: true, fly: true });
    }, function (err) {
      gpsBtn.classList.remove('loading'); state.mode = 'idle';
      setStatus(err.code === 1 ? 'Location denied. Type a place or tap the map.' : 'Couldn’t get your location. Tap the map instead.', 'error');
    }, { timeout: 10000, maximumAge: 60000 });
  }

  /** The one search path. */
  function searchAt(lat, lng, label, radiusKm, o) {
    o = o || {};
    var myGen = ++gen;
    state.center = { lat: lat, lng: lng }; state.label = label || 'this location';
    userMoved = false;
    state.radiusKm = U.clamp(parseInt(radiusKm, 10) || 30, 10, 60);
    state.mode = 'searching'; state.error = ''; state.scoreNote = ''; state.scores = new Map(); rows = new Map(); state._fitted = false;
    state.coveredNear = []; state.bodies = [];
    if (picker) {
      if (o.pin !== false) picker.setPin(lat, lng, { fly: o.fly !== false, zoom: 11 });
      hintEl.hidden = true; hereBtn.hidden = true;
    }
    render();
    return coveredReady.then(function () {
      if (myGen !== gen) return { stale: true };
      state.coveredNear = coveredWithin(lat, lng, state.radiusKm);
      // Our own spots are already here. Show them now: the lookup below can take
      // 14 s when USGS is slow, and the page sat empty for all of it (23 Dec 2026).
      if (state.coveredNear.length) { render(); renderPins(); }
      var url = API + '/nearbyWater?lat=' + lat + '&lng=' + lng + '&radius=' + state.radiusKm +
        '&q=' + encodeURIComponent(inputEl.value.trim()) + (o.force ? '&refresh=1' : '');
      // The API waits up to 12 s on USGS before falling back; 15 s here cut
      // that answer off and showed "timed out" instead of what it found.
      return U.fetchJson(url, { timeoutMs: 20000 });
    }).then(function (r) {
      if (myGen !== gen) return;
      var d = r.data || {};
      if (!r.ok || !d.success) { state.mode = 'error'; state.error = r.aborted ? 'Search timed out. Try again.' : 'Search failed. Check your connection and try again.'; render(); return; }
      state.cached = !!d.cached; state.sources = Array.isArray(d.sources) ? d.sources : [];
      // The US lake database (USGS) did not answer, so the list may be missing
      // the very lake under the pin. Say that, never "no water found".
      state.degraded = !!d.degraded;
      var bodies = (d.waterBodies || []).filter(function (b) { return Number.isFinite(Number(b.lat)) && Number.isFinite(Number(b.lng)); })
        .map(function (b) { b.lat = Number(b.lat); b.lng = Number(b.lng); return b; });
      state.bodies = bodies.slice(0, 15).filter(function (b) { return !bodyIsCovered(b); });
      state.mode = (state.bodies.length || state.coveredNear.length) ? 'results' : 'empty';
      render();
      if (state.bodies.length) fetchScores(myGen);
    });
  }

  function fetchScores(myGen) {
    var bodies = state.bodies;
    U.fetchJson(API + '/paddleScore/batch', { timeoutMs: 12000, init: {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locations: bodies.map(function (b) { return { lat: b.lat, lng: b.lng }; }), craft: P.getBoatType ? P.getBoatType() : undefined })
    } }).then(function (r) {
      if (myGen !== gen) return;
      if (r.status === 429) { state.scoreNote = 'Daily score limit reached; showing lakes without scores.'; bodies.forEach(function (b) { state.scores.set(keyOf(b.lat, b.lng), null); }); renderScores(); return; }
      if (r.ok && r.data && r.data.success && Array.isArray(r.data.scores)) {
        // Keep the whole block: the night rule needs `night` and `daylight`, not just the number.
        r.data.scores.forEach(function (s) {
          var rating = s.rating != null ? s.rating : (s.score != null ? s.score : null);
          state.scores.set(keyOf(s.lat, s.lng), rating == null && !s.night ? null : Object.assign({}, s, { rating: rating }));
        });
        bodies.forEach(function (b) { if (!state.scores.has(keyOf(b.lat, b.lng))) state.scores.set(keyOf(b.lat, b.lng), null); });
        renderScores(); return;
      }
      // Batch unavailable: a few single calls, never the whole list (they share the daily budget)
      var few = bodies.slice(0, 6);
      bodies.slice(6).forEach(function (b) { state.scores.set(keyOf(b.lat, b.lng), null); });
      Promise.all(few.map(function (b) {
        return U.fetchJson(API + '/paddleScore?lat=' + b.lat + '&lng=' + b.lng, { timeoutMs: 8000 }).then(function (rr) {
          var d = rr.data || {};
          state.scores.set(keyOf(b.lat, b.lng), rr.ok && d.paddleScore ? Object.assign({}, d.paddleScore, { conditions: d.conditions }) : null);
        });
      })).then(function () { if (myGen === gen) renderScores(); });
    });
  }

  function openForecast(body) {
    var p = new URLSearchParams({ lat: body.lat, lng: body.lng, name: body.name });
    if (body.type) p.set('type', body.type);
    window.location.href = '/paddlingout/forecast?' + p.toString();
  }
  function requestLake(body) {
    var p = new URLSearchParams();
    if (body) { if (body.name) p.set('name', body.name); if (body.type) p.set('type', body.type); if (body.lat != null) p.set('lat', body.lat); if (body.lng != null) p.set('lng', body.lng); }
    else {
      // Everything the person has already told us travels with them: the name
      // they typed and the pin they are looking at. Re-asking for both is how
      // a search that found nothing turns into a form nobody finishes.
      var typed = (state.query || '').trim();
      if (typed) p.set('name', typed);
      if (state.center) { p.set('lat', state.center.lat.toFixed(5)); p.set('lng', state.center.lng.toFixed(5)); }
    }
    setMode('add', p);
  }

  // ── Find / Add: one page, two tabs (3 Oct 2026) ────────────────────────────
  // Searching for a lake and adding one are the same job. A result we do not
  // cover becomes an "Add this spot" that opens the form here, filled in.
  var tabFind = $('mode-find'), tabAdd = $('mode-add');
  var findPane = $('find-pane'), addPane = $('add-pane');
  function setMode(mode, params, opts) {
    var add = mode === 'add';
    if (!tabFind || !addPane) {   // page without the tabs: the old handoff
      window.location.href = '/paddlingout/search?mode=add' + (params && params.toString() ? '&' + params.toString() : '');
      return;
    }
    findPane.hidden = add; addPane.hidden = !add;
    if (add) document.documentElement.setAttribute('data-lake-mode', 'add');
    else document.documentElement.removeAttribute('data-lake-mode');
    tabFind.setAttribute('aria-selected', String(!add)); tabAdd.setAttribute('aria-selected', String(add));
    tabFind.tabIndex = add ? -1 : 0; tabAdd.tabIndex = add ? 0 : -1;
    if (window.PoHeader) window.PoHeader.setTitle(add ? 'Add a spot' : 'Find a lake');
    document.title = (add ? 'Add a Spot' : 'Find Kayak & Paddle Spots Near You') + ' | Kaayko Paddling Out';
    if (add && window.KaaykoAddLake) window.KaaykoAddLake.show(params || null);
    if (!add && picker) picker.invalidate();   // a map built while hidden measured 0x0
    if (!(opts && opts.keepUrl)) {
      var u = new URLSearchParams(add && params ? params : '');
      if (add) u.set('mode', 'add');
      else if ((state.query || '').trim()) u.set('q', state.query.trim());   // a refresh keeps the search
      try { history.replaceState(null, '', '/paddlingout/search' + (u.toString() ? '?' + u.toString() : '')); } catch (e) {}
    }
    if (!(opts && opts.noScroll)) window.scrollTo({ top: 0 });
  }
  if (tabFind) {
    tabFind.addEventListener('click', function () { setMode('find'); });
    tabAdd.addEventListener('click', function () {
      // carry the name typed and the pin in view, as the old Request button did
      var p = new URLSearchParams(), typed = (state.query || '').trim();
      if (typed) p.set('name', typed);
      if (state.center) { p.set('lat', state.center.lat.toFixed(5)); p.set('lng', state.center.lng.toFixed(5)); }
      setMode('add', p.toString() ? p : null);
    });
    [tabFind, tabAdd].forEach(function (t) {
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault(); (t === tabFind ? tabAdd : tabFind).click(); (t === tabFind ? tabAdd : tabFind).focus();
      });
    });
  }

  // My area
  function getSavedArea() { try { return JSON.parse(localStorage.getItem(MY_AREA_KEY) || 'null'); } catch (e) { return null; } }
  function isSavedHere() { var s = getSavedArea(); return !!(s && state.center && Math.abs(s.lat - state.center.lat) < 1e-4 && Math.abs(s.lng - state.center.lng) < 1e-4); }
  function toggleArea() {
    if (isSavedHere()) { try { localStorage.removeItem(MY_AREA_KEY); } catch (e) {} }
    else if (state.center) { try { localStorage.setItem(MY_AREA_KEY, JSON.stringify({ lat: state.center.lat, lng: state.center.lng, label: state.label, radiusKm: state.radiusKm })); } catch (e) {} }
    try { window.dispatchEvent(new CustomEvent('kaayko:areachange', {})); } catch (e) {}
    renderArea();
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  function render() {
    renderArea();
    // The "?" is onboarding: once there are results it only sat on top of
    // them (and on the refresh button). It comes back on the idle screen.
    var help = document.getElementById('search-tour-help');
    if (help) help.hidden = state.mode !== 'idle';
    popularSection.style.display = (state.mode === 'idle') ? '' : 'none';
    refreshBtn.style.display = (state.mode === 'results') ? 'inline-flex' : 'none';
    if (state.mode === 'searching') {
      setStatus((state.coveredNear.length ? 'Looking for more water near ' : 'Searching near ') + state.label + '…', 'loading');
      resultsHeader.classList.remove('visible'); renderCovered(state.coveredNear);
      resultsList.innerHTML = ''; for (var i = 0; i < 5; i++) { var sk = document.createElement('div'); sk.className = 'pcard-row-skel'; resultsList.appendChild(sk); }
      return;
    }
    if (state.mode === 'error') { setStatus(state.error, 'error'); resultsHeader.classList.remove('visible'); resultsList.innerHTML = ''; return; }
    if (state.mode === 'idle' || state.mode === 'locating') return;
    setStatus('', '');
    renderCovered(state.coveredNear);
    renderPins();
    if (state.mode === 'empty') {
      resultsHeader.classList.remove('visible');
      var typed = (state.query || '').trim();
      resultsList.innerHTML = '<div class="empty-state"><div class="mat">' + (I ? I.get('search') : '') + '</div>' +
        '<h3>' + (state.degraded ? 'The lake database isn\u2019t answering' : typed ? 'We don\u2019t cover ' + U.escapeHtml(typed) + ' yet' : 'No water found near ' + U.escapeHtml(state.label)) + '</h3>' +
        '<p>' + (state.degraded
          ? 'The USGS service we read US lakes from is slow right now, so this search came back incomplete. Try again in a minute.'
          : typed
          ? 'You are on it \u2014 add it and it goes in the map for everyone. The name and the pin carry over.'
          : 'Try a larger lake name, a nearby city, or drag the pin somewhere else.') + '</p>' +
        '<button class="btn-request-lake" type="button" data-action="request">' +
        (typed ? 'Add ' + U.escapeHtml(typed) : 'Add a spot here') + '</button></div>';
      return;
    }
    var n = state.bodies.length;
    resultsCount.textContent = n ? (n + (state.coveredNear.length ? ' more ' : ' ') + (n === 1 ? 'spot' : 'spots') + ' near ' + state.label) : ('Spots we cover near ' + state.label);
    // People read "Lake data: USGS", not "FIRESTORE · cached" (phone audit, 21 Oct 2026).
    var SOURCE_NAMES = { nhd: 'USGS', usgs: 'USGS', hydrolakes: 'HydroLAKES', osm: 'OpenStreetMap' };
    var src = state.sources.map(function (s) { return SOURCE_NAMES[String(s).toLowerCase()]; }).filter(Boolean)
      .filter(function (v, i, a) { return a.indexOf(v) === i; });
    resultsHint.textContent = src.length ? 'Lake data: ' + src.join(', ') : '';
    resultsHeader.classList.add('visible');
    resultsList.innerHTML = '';
    state.bodies.forEach(function (b, idx) {
      var distKm = parseFloat(b.distanceMiles) * 1.60934;
      var bits = [b.type || 'Water', P.fmtDist(distKm) + (b.areaKm2 ? ' · ' + P.fmtArea(b.areaKm2) : '')];
      var row = window.PaddleCard.create({ id: '', title: b.name, subtitle: bits[1], paddleScore: null }, {
        variant: 'row', metaBits: bits, showFavorite: false, onOpen: function () { openForecast(b); },
        actions: [{ label: 'Add this spot', title: 'Add it to Paddling Out: the name and pin carry over', onClick: function () { requestLake(b); } },
                  { label: 'Open in Maps', icon: I ? I.get('pin') : 'Map', onClick: function () { window.open('https://www.google.com/maps/search/?api=1&query=' + b.lat + ',' + b.lng, '_blank', 'noopener'); } }]
      });
      row.style.animationDelay = (idx * 35) + 'ms';
      rows.set(keyOf(b.lat, b.lng), row);
      resultsList.appendChild(row);
    });
    if (state.degraded) { var dn = document.createElement('p'); dn.className = 'search-status error'; dn.textContent = 'The USGS lake database is slow right now, so nearby lakes may be missing. Refresh in a minute.'; resultsList.appendChild(dn); }
    if (state.scoreNote) { var note = document.createElement('p'); note.className = 'search-status error'; note.textContent = state.scoreNote; resultsList.appendChild(note); }
    renderScores();
  }

  function renderScores() {
    rows.forEach(function (row, key) {
      if (!state.scores.has(key)) return;
      var sc = state.scores.get(key);
      row.setScore(sc ? sc.rating : null, sc);
    });
    renderPins();
  }

  function renderPins() {
    if (!picker) return;
    var pins = state.coveredNear.map(function (s) {
      return { lat: s.lat, lng: s.lng, cover: true, title: s.name, tooltip: s.name + ' · we cover this',
        onClick: function () { window.location.href = '/paddlingout/forecast?id=' + encodeURIComponent(s.id); } };
    }).concat(state.bodies.map(function (b) {
      var sc = state.scores.has(keyOf(b.lat, b.lng)) ? state.scores.get(keyOf(b.lat, b.lng)) : null;
      // Same night rule as every card: after dark at THAT water, no score on the pin.
      var night = sc && window.PaddleCard ? window.PaddleCard.nightOf(sc) : null;
      if (night) {
        return { lat: b.lat, lng: b.lng, label: '\u263E', color: '#8a7a55', title: b.name,
          tooltip: b.name + ' · night there' + (night.back ? ', daylight from ' + night.back + ' local' : '') + ' · tap to open', onClick: function () { openForecast(b); } };
      }
      var sm = P.scoreMeta(sc ? sc.rating : null);
      return { lat: b.lat, lng: b.lng, label: sm.rating == null ? '–' : sm.display, color: sm.color, title: b.name,
        tooltip: b.name + (sm.rating != null ? ' · ' + sm.label : '') + ' · tap to open', onClick: function () { openForecast(b); } };
    }));
    picker.setResults(pins);
    if (!pins.length) return;
    // Fit once to our own spots while the lookup runs, and once more when it is done.
    if (state.mode === 'searching') picker.fitResults(40);
    else if (state.mode === 'results' && !state._fitted) { if (state.bodies.length && !userMoved) picker.fitResults(40); state._fitted = true; }
  }

  function renderCovered(list) {
    coveredEl.innerHTML = '';
    if (!list || !list.length) { coveredEl.classList.remove('visible'); return; }
    var head = document.createElement('div'); head.className = 'covered-head'; head.textContent = 'Spots we cover'; coveredEl.appendChild(head);
    // same order as the list page: rated first, closed / out-of-season last and greyed
    var byState = window.PaddleCard.orderForList(list.map(function (s) { return Object.assign({}, s, { id: s.id }); }));
    list = byState.active.concat(byState.paused);
    list.forEach(function (s) {
      var row = window.PaddleCard.create({ id: s.id, title: s.name, subtitle: s.subtitle, status: s.status, paddleScore: s.score || (s.rating == null ? null : { rating: s.rating }) }, {
        variant: 'row', badge: 'We cover this', onOpen: function () { window.location.href = '/paddlingout/forecast?id=' + encodeURIComponent(s.id); }
      });
      coveredEl.appendChild(row);
    });
    coveredEl.classList.add('visible');
  }

  function renderSuggestions() {
    var list = state.suggestions;
    inputEl.setAttribute('aria-expanded', list.length ? 'true' : 'false');
    if (!list.length) { suggestEl.hidden = true; suggestEl.innerHTML = ''; return; }
    suggestEl.innerHTML = list.map(function (s, i) {
      return '<div class="search-suggest-item" role="option" id="sg-' + i + '" aria-selected="' + (i === state.suggestIndex) + '" data-i="' + i + '">' +
        '<span>' + U.escapeHtml(s.label || s.value) + '</span>' + (s.covered ? '<span class="tag">We cover</span>' : '') + '</div>';
    }).join('');
    suggestEl.hidden = false;
  }

  function renderArea() {
    var saved = getSavedArea();
    saveAreaBtn.style.display = state.center ? 'inline-flex' : 'none';
    saveAreaBtn.classList.toggle('saved', isSavedHere());
    saveAreaBtn.title = isSavedHere() ? 'Saved as my area (tap to remove)' : 'Save this as my area';
    if (saved && saved.label) { areaLabel.textContent = saved.label; areaChip.classList.add('visible'); } else areaChip.classList.remove('visible');
  }

  // ── Wiring ─────────────────────────────────────────────────────────────────
  popularChips.innerHTML = POPULAR.map(function (p, i) {
    return '<button type="button" class="popular-chip" data-i="' + i + '"><span class="chip-icon" data-kicon-raw="droplet"></span>' + U.escapeHtml(p.name) + '</button>';
  }).join('');
  if (I && I.render) I.render();
  popularChips.addEventListener('click', function (e) {
    var b = e.target.closest('.popular-chip'); if (!b) return;
    var p = POPULAR[Number(b.dataset.i)]; inputEl.value = p.name; clearBtn.classList.add('visible');
    searchAt(p.lat, p.lng, p.name, 30, { pin: true, fly: true });
  });

  inputEl.addEventListener('input', function () { clearBtn.classList.toggle('visible', inputEl.value.length > 0); updateSuggestions(); });
  inputEl.addEventListener('keydown', function (e) {
    var n = state.suggestions.length;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); state.suggestIndex = (state.suggestIndex + 1) % n; renderSuggestions(); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); state.suggestIndex = (state.suggestIndex - 1 + n) % n; renderSuggestions(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (n && state.suggestIndex >= 0) pickSuggestion(state.suggestions[state.suggestIndex]); else submitText(); }
    else if (e.key === 'Escape') { state.suggestions = []; renderSuggestions(); }
  });
  inputEl.addEventListener('blur', function () { setTimeout(function () { state.suggestions = []; renderSuggestions(); }, 150); });
  suggestEl.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep input focus
  suggestEl.addEventListener('click', function (e) { var it = e.target.closest('.search-suggest-item'); if (it) pickSuggestion(state.suggestions[Number(it.dataset.i)]); });
  clearBtn.addEventListener('click', function () { inputEl.value = ''; clearBtn.classList.remove('visible'); state.suggestions = []; renderSuggestions(); renderCovered([]); inputEl.focus(); });
  gpsBtn.addEventListener('click', locate);
  refreshBtn.addEventListener('click', function () { if (state.center) searchAt(state.center.lat, state.center.lng, state.label, state.radiusKm, { pin: false, fly: false, force: true }); });
  saveAreaBtn.addEventListener('click', toggleArea);
  areaChange.addEventListener('click', function () { try { localStorage.removeItem(MY_AREA_KEY); } catch (e) {} renderArea(); inputEl.value = ''; inputEl.focus(); });
  resultsList.addEventListener('click', function (e) { if (e.target.closest('[data-action="request"]')) requestLake(null); });
  resultsList.addEventListener('keydown', function (e) {
    var row = e.target.closest('.pcard--row'); if (!row) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); var nx = row.nextElementSibling; if (nx && nx.focus) nx.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); var pv = row.previousElementSibling; if (pv && pv.focus) pv.focus(); }
    else if (e.key === 'Escape') inputEl.focus();
  });

  // ── Entry: ?lat&lng · ?q · saved area · idle ───────────────────────────────
  (function start() {
    var p = new URLSearchParams(window.location.search);
    if (p.get('mode') === 'add') { p.delete('mode'); setMode('add', p, { keepUrl: true, noScroll: true }); render(); return; }
    var lat = parseFloat(p.get('lat')), lng = parseFloat(p.get('lng')), q = (p.get('q') || '').trim();
    if (!isNaN(lat) && !isNaN(lng)) { inputEl.value = lat.toFixed(4) + ', ' + lng.toFixed(4); clearBtn.classList.add('visible'); searchAt(lat, lng, lat.toFixed(3) + ', ' + lng.toFixed(3), 30, { pin: true, fly: true }); return; }
    if (q) { inputEl.value = q; clearBtn.classList.add('visible'); submitText(); return; }
    var saved = getSavedArea();
    if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng)) {
      inputEl.value = saved.label || (saved.lat.toFixed(4) + ', ' + saved.lng.toFixed(4)); clearBtn.classList.add('visible');
      searchAt(saved.lat, saved.lng, saved.label || 'your area', saved.radiusKm || 30, { pin: true, fly: true }); return;
    }
    render();
  }());
}());
