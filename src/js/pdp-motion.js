/**
 * Store ↔ product, across real document navigations. Each history entry owns
 * its outgoing card and (on a product) its parent. Only the one pending trip
 * crosses documents in sessionStorage. A suggested product can therefore
 * return to its shelf without losing the original store's place.
 */
(function () {
  'use strict';

  const TRIP = 'kaayko:photoTrip';
  const HOLD = 450;   // the longest a finished page may wait for its photo
  const root = document.documentElement;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const product = /^\/(animals|store\/p|p)\//.test(location.pathname);
  const traversing = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  let leaving = false, departed = false;
  let incoming, returnCard, warmedPhoto, gridBuilt = false;
  let stop = null, land = null;
  let sourceCard = null, oldFrame = null, plane = null;
  let flying = null;              // the photo on its way: { frame, photo }
  let shown = false;              // the browser has presented this page (again)
  let swap = null, swapReady = false, holdTimer = 0;
  function clearOldFrame() {
    oldFrame?.removeAttribute('data-hero-source');
    oldFrame = null;
  }

  function remember(fields) {
    try { history.replaceState({ ...history.state, ...fields }, ''); } catch (_) { /* ordinary navigation still works */ }
  }
  function send(trip) {
    try { sessionStorage.setItem(TRIP, JSON.stringify({ ...trip, time: Date.now() })); } catch (_) {}
  }
  function receive() {
    try {
      const trip = JSON.parse(sessionStorage.getItem(TRIP) || 'null');
      sessionStorage.removeItem(TRIP);
      if (trip && Date.now() - trip.time < 10000 && trip.to === location.pathname) return trip;
    } catch (_) {}
    return null;
  }
  function rect(el) {
    if (!el) return null;
    const { left: x, top: y, width: w, height: h } = el.getBoundingClientRect();
    return w && h ? { x, y, w, h, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 } : null;
  }
  function visible(b) {
    return b && b.y < innerHeight && b.y + b.h > 0 && b.x < innerWidth && b.x + b.w > 0;
  }
  function slide(container) {
    return Array.from(container.querySelectorAll('img.carousel-image')).find(img => img.style.display !== 'none');
  }
  function source(img) { return img?.currentSrc || img?.src; }

  function leaveCard(container, href, browse) {
    const img = slide(container);
    const from = rect(container);   // the clipped frame, never the hover-scaled bitmap
    if (!img || !from) return;
    stop?.();
    sourceCard = container;
    const right = innerWidth > 900 && from.x + from.w / 2 > innerWidth / 2;
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    const frame = Number(img.dataset.frame);
    const keyboard = !!document.activeElement?.matches?.('.title-link:focus-visible');
    remember({ shopCard: { id, href, top: from.y, frame, browse, keyboard } });
    leaving = true;
    send({ to: href, id, from, right, src: source(img), frame, parent: location.pathname, store: !product });
  }

  // pageswap captures the last on-screen position. Older engines use pagehide.
  // A direct visit without a parent can never animate into an unrelated grid.
  function depart(event) {
    if (departed) return;
    departed = true;
    shown = false;
    const parent = history.state?.shopParent;
    const leavingSwap = event?.viewTransition;
    const next = event?.activation?.entry?.url;
    const home = product && parent && !leaving && (!next || new URL(next, location.href).pathname === parent.path);
    if (home) {
      const main = document.querySelector('.product-gallery-main');
      const flight = flying;
      const turned = document.querySelector('.pdp-inspect.is-shown');
      sourceCard = !turned && !flight ? main : null;
      send({ to: parent.path, id: parent.id, home: true,
        from: flight ? flight.frame._frame : rect(main || document.querySelector('.product-gallery-skeleton')),
        src: source(flight?.photo || main?.querySelector('img')), turned: !!turned });
    }
    // Capture the old page without its selected card. The only animated
    // photo belongs to the incoming document, on a separate viewport layer.
    if (leavingSwap) {
      if (!sourceCard || reduced?.matches || !(leaving || home)) leavingSwap.skipTransition();
      else {
        // Take the heart and 3D view that sit on the photo along with it.
        oldFrame = sourceCard.closest?.('.pdp-stage') || sourceCard;
        oldFrame.setAttribute('data-hero-source', '');
        const previous = oldFrame;
        leavingSwap.finished.then(() => { if (oldFrame === previous) clearOldFrame(); });
      }
    }
    sourceCard = null;
    stop?.();
    release();
  }

  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (!e.target.closest?.('.animal-breadcrumb a')) return;
    const parent = history.state?.shopParent;
    if (!parent?.store || history.length < 2) return;
    e.preventDefault();
    history.back();
  });

  // A reload of the grid may rebuild the cards before pageshow. Read the
  // handoff synchronously in <head>, before the page modules render anything.
  function enter(restored) {
    clearOldFrame();
    departed = leaving = false;
    const trip = receive();
    const anchor = history.state?.shopCard;
    returnCard = null;
    incoming = null;
    if (trip?.home && anchor?.id === trip.id) {
      returnCard = anchor;
      incoming = trip;
    } else if (product && trip && !trip.home && !restored && !traversing) {
      remember({ shopParent: { id: trip.id, path: trip.parent, store: trip.store, right: trip.right === true } });
      incoming = trip;
    } else if ((traversing || restored) && anchor && !anchor.restored && !trip) {
      // Storage can be unavailable. A known history entry can still recover
      // the shopper's place, even when no photo was passed between documents.
      returnCard = anchor;
    }
    // A later Back from the bag must not drag the page back to this card.
    // Keep its identity for a genuine Forward → Back round trip.
    if (returnCard) remember({ shopCard: { ...returnCard, restored: true } });
    // Set this in <head>, before either the skeleton or the final PDP lays out.
    // The same history entry keeps the column when returning from a suggestion.
    if (product && openingSide()) root.setAttribute('data-hero-right', '');
    warmedPhoto = null;
    if (incoming?.src && !reduced?.matches) {
      warmedPhoto = new Image();
      warmedPhoto.decoding = 'sync';
      warmedPhoto.src = incoming.src;
    }
  }

  function openingSide() {
    return incoming && !incoming.home ? incoming.right : history.state?.shopParent?.right;
  }

  // Between two documents the browser keeps showing the page being left. Keep
  // it there, selected photo included, until this page has its picture and
  // somewhere to land it. The photo and the backdrop then start together.
  function hold(transition) {
    release();
    swap = transition;
    swapReady = false;
    root.setAttribute('data-hero-hold', '');
    // A constant viewport-sized capture surface, filled when the photo is
    // ready. Naming the moving image would animate its geometry twice.
    plane = document.createElement('div');
    plane.className = 'hero-plane';
    plane.setAttribute('aria-hidden', 'true');
    root.appendChild(plane);
    coverScreen();
    holdTimer = setTimeout(release, HOLD);
    // Leave in the very frame the backdrop does.
    const over = () => { if (swap === transition) { swap = null; if (flying) land?.(); else release(); } };
    transition.ready.then(() => { if (swap === transition) swapReady = true; }, over);
    transition.finished.then(over, over);
  }
  // Laid over the screen without being fixed to it: iPhone Safari takes a
  // fixed layer for a page header and blinks its status bar black after it.
  function coverScreen() {
    if (!plane) return;
    plane.style.transform = `translate(${window.scrollX || 0}px,${window.scrollY || 0}px)`;
    plane.style.width = `${innerWidth}px`;
    plane.style.height = `${innerHeight}px`;
  }
  function release() {
    clearTimeout(holdTimer);
    root.removeAttribute('data-hero-hold');
    plane?.remove();
    plane = null;
    const transition = swap;
    swap = null;
    transition?.skipTransition();
  }

  const ease = t => 1 - Math.pow(1 - t, 3);
  const SIDES = ['x', 'y', 'w', 'h', 'radius'];
  function between(from, to, p) {
    const b = {};
    for (const key of SIDES) b[key] = from[key] + (to[key] - from[key]) * p;
    return b;
  }

  // One undistorted photograph behind a moving crop, as two plain transforms:
  // the frame takes the crop's box, the photo inside undoes the stretch. The
  // compositor can run both by itself, so the page being built underneath
  // never costs the flight a frame.
  function layers(b, size, natural) {
    const sx = b.w / size.w, sy = b.h / size.h;
    const cover = Math.max(b.w / natural.w, b.h / natural.h);
    const w = natural.w * cover, h = natural.h * cover;
    return [
      `translate3d(${b.x}px,${b.y}px,0) scale(${sx},${sy})`,
      `translate3d(${(b.w - w) / 2 / sx}px,${(b.h - h) / 2 / sy}px,0) scale(${w / size.photoW / sx},${h / size.photoH / sy})`
    ];
  }

  function fly(trip, target, destination) {
    if (reduced?.matches || !visible(trip.from) || !trip.src || !visible(rect(target()))) return release();
    stop?.();
    const home = !!trip.home;
    const photo = warmedPhoto || new Image();
    warmedPhoto = null;
    photo.alt = '';
    photo.decoding = 'sync';
    if (trip.turned || !photo.src) photo.src = trip.turned ? source(destination) : trip.src;
    const duration = home ? 320 : 380;
    const asked = performance.now();
    let raf, timeout, frame, size, natural, from, to, moves = [], playing = false, ended = false;
    let begun = 0, lastFrame = 0, calm = 0, uncovered = false;
    const end = () => {
      if (ended) return;
      ended = true;
      cancelAnimationFrame(raf);
      clearTimeout(timeout);
      frame?.remove();
      flying = null;
      root.removeAttribute('data-hero-flying');
      destination?.removeAttribute('data-hero-land');
      stop = land = null;
      release();
      if (!playing || departed) return;
      // The heart and dots settle onto the landed photo instead of popping.
      const settle = home ? target().querySelectorAll('.heart-button, .new-tag, .image-indicator, .image-meta-pill')
        : document.querySelectorAll('.pdp-stage > .heart-button, .pdp-stage > .new-tag');
      settle.forEach(el => el.animate([{ opacity: 0, offset: 0 }], { duration: 180, easing: 'ease-out' }));
    };
    stop = end;
    land = () => {
      const landing = destination || target()?.querySelector('img');
      if (playing && moves[0].currentTime >= duration - 34 && (!landing || landing.complete)) end();
    };

    // (Re)draw the rest of the trip from where the photo is now. `since` is
    // how far along the clock already is; the easing curve stays the same one.
    function plot(since) {
      const steps = 48, outer = [], inner = [];
      for (let i = 0; i <= steps; i++) {
        const [a, b] = layers(between(from, to, ease(i / steps)), size, natural);
        outer.push({ transform: a });
        inner.push({ transform: b });
      }
      const old = moves;
      moves = [frame.animate(outer, { duration, fill: 'both' }), photo.animate(inner, { duration, fill: 'both' })];
      for (const move of moves) {
        if (!playing) move.pause();
        move.currentTime = since;
      }
      old.forEach(move => move.cancel());
    }

    // Follow the flight, never drive it. This keeps the corner radius true
    // and notices when the landing place moves as the product replaces its
    // skeleton or late fonts settle.
    function watch() {
      if (ended) return;
      const host = target(), now = rect(host);
      coverScreen();
      if (!visible(now) || reduced?.matches) return end();
      // A page's first paint can take 100 ms, which the clock would skip over.
      // Under the held page, let it finish: two quick frames in a row, or 150 ms.
      // Then lift the page away from under the resting photo, which costs Safari
      // a frame or two of its own, and only then let the photo go.
      const clock = performance.now();
      if (swapReady) calm = lastFrame && clock - lastFrame < 26 ? calm + 1 : 0;
      lastFrame = clock;
      const rested = !swap || (swapReady && (calm > 1 || clock - begun > 150));
      if (rested && swap && !uncovered) {
        uncovered = true;
        calm = 1;
        begun = clock - 50;
        root.removeAttribute('data-hero-hold');
      } else if (rested && !playing) {
        playing = true;
        moves.forEach(move => move.play());
      }
      const time = Math.min(duration, Number(moves[0].currentTime) || 0), t = time / duration;
      if (SIDES.some(key => Math.abs(now[key] - to[key]) > .25)) {
        // Bend toward the new place without a step at this instant.
        const at = between(from, to, ease(t)), left = 1 - ease(t);
        to = now;
        from = left > .001 ? between(to, at, 1 / left) : to;
        plot(time);
      }
      const b = between(from, to, ease(t));
      frame._frame = b;
      frame.style.borderRadius = `${b.radius * size.w / b.w}px / ${b.radius * size.h / b.h}px`;
      // When someone changed pictures on the PDP, finish into the original
      // tile rather than replacing the viewed photo at the start of Back.
      const landing = destination || host.querySelector('img');
      if (t > .65 && landing?.naturalWidth && source(landing) !== source(photo)) {
        root.removeAttribute('data-hero-flying');
        frame.style.opacity = String((1 - t) / .35);
      }
      // Leave only once the backdrop has gone too, onto a drawn picture.
      if (t < 1 || swap || (landing && !landing.complete)) raf = requestAnimationFrame(watch);
      else end();
    }

    function begin() {
      clearTimeout(holdTimer);
      from = trip.from;
      to = rect(target());
      natural = { w: photo.naturalWidth, h: photo.naturalHeight };
      // Lay out at the larger end, so the photo is only ever scaled down.
      const big = from.w > to.w ? from : to;
      const cover = Math.max(big.w / natural.w, big.h / natural.h);
      size = { w: big.w, h: big.h, photoW: natural.w * cover, photoH: natural.h * cover };
      frame = document.createElement('div');
      frame.className = 'hero-fly';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.width = `${size.w}px`;
      frame.style.height = `${size.h}px`;
      photo.style.width = `${size.photoW}px`;
      photo.style.height = `${size.photoH}px`;
      frame.appendChild(photo);
      flying = { frame, photo };
      destination?.setAttribute('data-hero-land', '');
      root.setAttribute('data-hero-flying', home ? 'home' : 'out');
      begun = performance.now();
      plot(0);
      (plane || document.body).appendChild(frame);
      timeout = setTimeout(end, duration + 750);
      watch();
    }

    // Behind a held page there is time for the product itself to be drawn, so
    // no placeholder shows. A page already on screen starts at once.
    function wait() {
      if (ended) return;
      const waited = performance.now() - asked;
      const drawn = home || !swap || waited > 180 || document.querySelector('.product-gallery-main');
      if (photo.complete && drawn) return photo.naturalWidth && visible(rect(target())) ? begin() : end();
      // Late images must never fly backwards from an already painted page.
      if (!swap && waited > 120) return end();
      raf = requestAnimationFrame(wait);
    }
    wait();
  }

  function restoreTop(container, top) {
    const current = rect(container);
    if (!current || !Number.isFinite(top)) return;
    const delta = current.y - Math.max(-current.h + 32, Math.min(top, innerHeight - 32));
    if (Math.abs(delta) < 1) return;
    // The store scrolls body. On a product page the suggestions scroll with
    // the document. Smooth scrolling either one would move the landing pad.
    let scroller = container.parentElement;
    while (scroller && scroller !== root) {
      if (scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY)) break;
      scroller = scroller.parentElement;
    }
    if (!scroller || scroller === root) scroller = document.scrollingElement || root;
    scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: 'instant' });
  }

  // Browser scroll restoration, the staggered wall and late fonts can each
  // nudge the rows above. Hold the card still while the photo lands, and let
  // go the moment the shopper takes over.
  let placing = null;
  function keepPlace(container, top) {
    const until = performance.now() + 700, hold = placing = {};
    (function again() {
      requestAnimationFrame(() => {
        if (placing !== hold || departed || !container.isConnected || performance.now() > until) return;
        restoreTop(container, top);
        again();
      });
    })();
  }
  for (const input of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(input, () => { placing = null; }, { passive: true, capture: true });
  }

  function restoreGrid() {
    if (!returnCard || !gridBuilt || (!shown && 'onpagereveal' in window)) return;
    const b = returnCard, trip = incoming;
    returnCard = incoming = null;
    root.removeAttribute('data-hero-wait');
    const link = Array.from(document.querySelectorAll('.carousel-item .title-link'))
      .find(a => a.pathname === b.href && a.closest('.carousel-item').getClientRects().length);
    const container = link?.closest('.carousel-item').querySelector('.img-container');
    const img = container && slide(container);
    if (!img) return release();
    img.loading = 'eager';
    restoreTop(container, b.top);
    // Keep the keyboard's place; draw its ring only for someone using one.
    // After a tap, iPhone Safari scrolls to a focused link whatever
    // preventScroll says, pulling the page out from under the landing photo.
    const touch = window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches;
    if (!b.keyboard) {
      link.setAttribute('data-hero-quiet', '');
      link.addEventListener('blur', () => link.removeAttribute('data-hero-quiet'), { once: true });
    }
    if (b.keyboard || !touch) link.focus({ preventScroll: true });
    keepPlace(container, b.top);
    if (trip && (swap || Date.now() - trip.time < 900)) fly(trip, () => container, img);
    else release();
  }

  function gallery() {
    return document.querySelector('.product-gallery-main, .product-gallery-skeleton');
  }
  function reveal() {
    if (departed) enter(true);   // restored from the back/forward cache
    // The browser announces the moment before a page's first frame. Starting
    // earlier would set the photo off without the backdrop it travels over.
    if (!shown && 'onpagereveal' in window) return;
    if (returnCard) { restoreGrid(); return; }
    if (!incoming || incoming.home || !document.body) return;
    const host = gallery();
    if (!host) return;
    const trip = incoming;
    incoming = null;
    if (!host.querySelector('img') && trip.src) {
      const preview = new Image();
      preview.className = 'pdp-hero-preview';
      preview.alt = '';
      preview.src = trip.src;
      host.appendChild(preview);
    }
    fly(trip, gallery);
  }

  enter(false);
  // On a cold history traversal a brief wait avoids painting the grid at
  // scroll zero. Slow data can still restore position after this expires.
  if (returnCard && !reduced?.matches) {
    root.setAttribute('data-hero-wait', '');
    setTimeout(() => root.removeAttribute('data-hero-wait'), 260);
  }
  const opening = incoming && !incoming.home ? incoming : null;
  window.kaaykoMotion = {
    leaveCard,
    returnBrowse: () => returnCard?.browse,
    returnFrame: href => href && href === returnCard?.href ? returnCard.frame : null,
    gridReady() { gridBuilt = true; restoreGrid(); },
    // Heavy extras (the 3D view) wait here so they never share the flight.
    async landed() {
      for (let i = 0; i < 25 && (swap || stop || incoming); i++) await new Promise(next => setTimeout(next, 40));
    },
    openingFrame(previews) {
      if (!opening) return null;
      const matches = src => {
        try { return !!src && new URL(src, location.href).href === opening.src; }
        catch (_) { return false; }
      };
      if (matches(previews[opening.frame])) return opening.frame;
      const index = previews.findIndex(matches);
      return index < 0 ? null : index;
    }
  };
  window.addEventListener('pageswap', depart);
  window.addEventListener('pagehide', depart);
  window.addEventListener('pagereveal', event => {
    if (departed) enter(true);
    shown = true;
    const transition = event?.viewTransition;
    // A direct visit or an unrelated navigation gets ordinary page rendering.
    if (transition) {
      if (incoming?.src && !reduced?.matches && visible(incoming.from)) hold(transition);
      else transition.skipTransition();
    }
    reveal();
  });
  document.addEventListener('readystatechange', () => {
    if (document.readyState === 'interactive') reveal();
  });
  window.addEventListener('pageshow', reveal);
  document.addEventListener('DOMContentLoaded', reveal, { once: true });

  if (window.HTMLScriptElement?.supports?.('speculationrules')) {
    const rules = document.createElement('script');
    rules.type = 'speculationrules';
    rules.textContent = JSON.stringify({ prefetch: [{ where: { href_matches: '/store/p/*' }, eagerness: 'moderate' }] });
    document.head.appendChild(rules);
  }
})();
