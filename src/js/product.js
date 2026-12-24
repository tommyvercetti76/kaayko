/**
 * THE product page — every type, one layout. (/animals/<slug> forwards here.)
 *
 * Three things live here and nowhere else on this route:
 *   - the gallery (main image + thumbs, click to zoom), and for a mug, a magnet or a bottle a
 *     3D frame you can hold and turn over (js/inspect/inspect3d.js)
 *   - the buy block, which mounts the shared fit picker from /js/fitPicker.js
 *     directly beside the product rather than in a modal over it
 *   - "the file": the satirical dossier (or, for wildlife pieces, the field
 *     note) supplied by /js/store-satire.js
 *
 * The main image keeps the class `product-gallery-main` because
 * css/pdp-motion.css names it for the shared-element transition from the grid.
 */

import { priceCents } from "/js/priceMap.js";
import { priceSpan, repaint, currencyReady, mountCurrencySwitch } from "/js/services/currency.js";
import { createFitPicker, needsPicker, coloursOf, photoIndexOf, kidsCutOf, defaultSelection, addDirect, inBagAsShown, isSoldOut, isLessonItem } from "/js/fitPicker.js";
import { satireFor } from "/js/store-satire.js";
import { sellerNote } from "/js/seller.js";
import { productFirst, catalogueFirst, friendlyMessage } from "/js/services/storeApi.js";
import { cartManager } from "/js/cartManager.js";
import { esc, linkify, yourTime } from "/js/kit.js";
import { labelForType } from "/js/productTypes.js";
import { pickSuggestions } from "/js/suggest.js";
import { mountProductGrid, createLikeButton } from "/js/kaayko_ui.js";
import { newTag } from "/js/newTag.js";
import { show as showToast } from "/js/components/Toast.js";

/** A web address in already-escaped story text becomes a link; it used to print as
 *  a bare URL (the India Post line on every stamp piece). Trailing punctuation stays text. */

// It borrowed the animal page's `.animal-empty`, which only that page styles, so a
// mistyped product link showed bare browser text and a blue link (25 Oct 2026).
function renderError(root, msg) {
  document.title = `${msg} · Kaayko`;
  root.innerHTML = `
    <section class="pdp-missing">
      <h1>${esc(msg)}</h1>
      <p>It may have sold out or moved. Everything we make is in the store.</p>
      <a class="pdp-missing-cta" href="/store">Browse the store</a>
    </section>`;
}

/* ── What search engines read ────────────────────────────────────
   Every product page used to carry the same description, no canonical
   address (kaayko.com and kaay.store serve the same page twice) and no
   product data. Since 9 Nov 2026 the server writes these same tags first
   (kaayko-api api/products/productPage.js, behind the /store/p/** rewrite),
   so a share card shows the product; this is the refresh with live data,
   and the whole of the head when that server read failed. Keep the two in
   step: a tag added here is a tag added there. */
const CANONICAL_ORIGIN = 'https://kaayko.com';

function describe(product, image) {
  const url = `${CANONICAL_ORIGIN}/store/p/${encodeURIComponent(product.id)}`;
  const text = String(product.description || '').replace(/\s+/g, ' ').trim();
  const summary = text.length > 155 ? `${text.slice(0, 152).replace(/\s+\S*$/, '')}…` : text;
  const head = document.head;
  const meta = (attr, key, value) => {
    if (!value) return;
    let m = head.querySelector(`meta[${attr}="${key}"]`);
    if (!m) { m = document.createElement('meta'); m.setAttribute(attr, key); head.appendChild(m); }
    m.setAttribute('content', value);
  };
  const imageUrl = image ? new URL(image, location.href).href : '';
  const cents0 = priceCents(product);
  meta('name', 'description', summary);
  meta('property', 'og:type', 'product');
  meta('property', 'og:site_name', 'Kaayko');
  meta('property', 'og:title', `${titleFor(product)} · Kaayko`);
  meta('property', 'og:description', summary);
  meta('property', 'og:url', url);
  if (imageUrl) meta('property', 'og:image', imageUrl);
  if (Number.isFinite(cents0) && cents0 > 0) {
    meta('property', 'product:price:amount', (cents0 / 100).toFixed(2));
    meta('property', 'product:price:currency', 'USD');
  }
  meta('name', 'twitter:card', 'summary_large_image');
  meta('name', 'twitter:title', `${titleFor(product)} · Kaayko`);
  meta('name', 'twitter:description', summary);
  if (imageUrl) meta('name', 'twitter:image', imageUrl);

  let canonical = head.querySelector('link[rel="canonical"]');
  if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; head.appendChild(canonical); }
  canonical.href = url;

  const cents = priceCents(product);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    sku: product.id,
    description: text || undefined,
    image: (product.previewSrc || product.imgSrc || []).slice(0, 3).map((u) => new URL(u, location.href).href),
    url,
    brand: { '@type': 'Brand', name: product.byMaker && product.storeName ? product.storeName : 'Kaayko' },
    // The API sends a rating only once it is fair to show (lessons: 5 verified ratings).
    aggregateRating: product.rating && product.rating.count > 0 ? {
      '@type': 'AggregateRating',
      ratingValue: Number(product.rating.average).toFixed(1),
      ratingCount: product.rating.count,
      bestRating: 5,
      worstRating: 1
    } : undefined,
    offers: Number.isFinite(cents) && cents > 0 ? {
      '@type': 'Offer',
      url,
      priceCurrency: 'USD',
      price: (cents / 100).toFixed(2),
      itemCondition: 'https://schema.org/NewCondition',
      availability: isSoldOut(product) ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock'
    } : undefined
  };
  let ld = head.querySelector('script[data-pdp-ld]');
  if (!ld) { ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.dataset.pdpLd = ''; head.appendChild(ld); }
  ld.textContent = JSON.stringify(data);
}

/** A maker's piece names its maker wherever the house would otherwise be assumed. */
function titleFor(product) {
  return product.byMaker && product.storeName ? `${product.title} by ${product.storeName}` : product.title;
}

/** "Originals · T-Shirt" — theme first, then what the thing physically is (registry name). */
/** How long, where, and how many sessions are open, for a lesson. */
function lessonFacts(product) {
  const l = product.lesson || {};
  const min = Number(l.durationMin) || 0;
  const length = !min ? "" : min % 60 === 0 ? `${min / 60} hour${min === 60 ? "" : "s"}` : `${min} minutes`;
  const where = l.format === "online"
    ? "Online · the link is emailed when you book"
    : `${l.area || "In person"} · the meeting point is emailed when you book`;
  const sessions = Array.isArray(l.sessions) ? l.sessions : [];
  const row = (k, v) => (v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : "");
  // Always name the dates: with one session there is no picker to show it.
  // The label is the teacher's zone; a buyer elsewhere (online, usually) also sees their own.
  const dates = sessions.slice(0, 4).map((x) => `${esc(x.label)}${esc(yourTime(x.startsAt, l.timeZone))} · ${x.seatsLeft} seat${x.seatsLeft === 1 ? "" : "s"} left`);
  const more = sessions.length > 4 ? `<br>${sessions.length - 4} more below` : "";
  const sessionsRow = sessions.length
    ? `<div><dt>${sessions.length === 1 ? "Session" : "Sessions"}</dt><dd>${dates.join("<br>")}${more}${sessions.length > 1 ? "<br><span class=\"pdp-lesson-hint\">Pick one below.</span>" : ""}</dd></div>`
    : row("Sessions", "None open right now");
  const LEVEL = { all: "All levels", beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
  const forWhom = l.audience === "with_guardian" ? "All ages; under-18s come with a parent or guardian" : "Adults (18+)";
  // The API sends a rating only once it is fair to show (5 verified ratings, two sessions),
  // as a snapshot renewed every few ratings.
  const rating = product.rating
    ? `${product.rating.average.toFixed(1)} / 5 from ${product.rating.count} people who came`
    : "";
  return `<dl class="pdp-lesson">
      ${row("Length", length)}
      ${row("Where", where)}
      ${row("Level", LEVEL[l.level] || "")}
      ${row("Who", forWhom)}
      ${row("Bring", l.bring || "")}
      ${l.language && l.language !== "English" ? row("Taught in", l.language) : ""}
      ${row("Rated", rating)}
      ${sessionsRow}
    </dl>`;
}

function eyebrowFor(product) {
  const type = labelForType(product.productType, { singular: true })
    || (String(product.category || "").toLowerCase() === "apparel" ? "T-Shirt" : "");
  const lead = product.byMaker ? product.storeName : product.theme;
  return [lead, type].filter(Boolean).join(" · ") || "Kaayko";
}

function renderProduct(product, openModalFn) {
  const root = document.getElementById('product-root');
  if (!product.imgSrc?.length) {
    renderError(root, "No images yet for this product");
    return;
  }

  document.title = `${titleFor(product)} · Kaayko`;

  // Preview tier for thumbnails and the main display; zoom opens full res.
  const previews = (product.previewSrc && product.previewSrc.length === product.imgSrc.length)
    ? product.previewSrc
    : product.imgSrc;
  describe(product, previews[0]);

  const copy = satireFor(product);
  const cents = priceCents(product);

  // Thumbnails are real buttons so keyboard users can reach every image
  // (2.1.1). The button carries the name; the picture inside is decorative.
  // a mug, magnet or bottle gets its "3D" thumb in the first paint, waiting, so the row
  // never reflows when the 3D view arrives (it shifted the page 0.06 on a phone)
  const has3d = INSPECT_TYPES.has(product.productType);
  // A piece sold in colours: its row holds the photos of the colour chosen, then the
  // ones that belong to no colour. The other colours wait behind their buttons.
  const colours = coloursOf(product);
  const VIEWS = { men: 'unisex', women: "women's", youth: 'youth tee', toddler: 'toddler tee', bib: 'bib' };
  const owner = new Map(colours.flatMap((c) => Object.keys(VIEWS).filter((v) => Number.isInteger(c[v])).map((v) => [c[v], { label: `${c.name}, ${VIEWS[v]}`, name: c.name, view: v }])));
  // Card slide numbers omit secondary views. The shared photo uses its
  // catalogue index, so opening another colour never flashes the cover first.
  const opened = window.kaaykoMotion?.openingFrame(previews);
  const initial = opened ?? 0;
  let colour = owner.get(opened)?.name ?? (colours.length ? defaultSelection(product).color : null);
  const shown = (i) => !owner.has(i) || owner.get(i).name === colour;
  const photoLabel = (i) => (owner.has(i) ? `Show ${owner.get(i).label}` : `Show image ${i + 1} of ${previews.length}`);
  const thumbs = previews.map((url, i) => `
    <button type="button" class="product-thumb${i === initial ? ' active' : ''}" data-idx="${i}" aria-label="${esc(photoLabel(i))}" aria-pressed="${i === initial}"${shown(i) ? '' : ' hidden'}>
      <img src="${esc(url)}" alt="" loading="lazy" />
    </button>`).join("");

  const rows = copy.rows.map(([label, value]) => `
    <div class="pdp-row">
      <dt>${esc(label)}</dt>
      <dd>${esc(value)}</dd>
    </div>`).join("");

  root.innerHTML = `
    <article class="pdp">
      <div class="pdp-gallery">
        <div class="pdp-stage">
          <div class="product-gallery-main pdp-main" id="pg-main" role="button" tabindex="0" aria-label="${esc(product.title)} — open full-size image">
            <img id="pg-main-img" src="${esc(previews[initial])}" alt="${esc(product.title)}" />
          </div>
        </div>
        ${previews.length > 1 || has3d ? `<div class="product-thumbs${colours.length ? " is-mannequins" : ""}">${has3d ? THUMB_3D_PENDING : ""}${thumbs}</div>` : ""}
      </div>

      <div class="pdp-buy">
        <p class="pdp-eyebrow">${esc(eyebrowFor(product))}</p>
        <h1 class="pdp-title">${esc(product.title)}</h1>
        ${product.byMaker && product.storeSlug ? `<p class="pdp-seller">Sold by <a href="/store?store=${encodeURIComponent(product.storeSlug)}">${esc(product.storeName || "an independent maker")}</a>, ${esc(sellerNote(product))}</p>` : ""}
        ${product.byMaker && !isLessonItem(product) && product.rating ? `<p class="pdp-seller">Rated ${product.rating.average.toFixed(1)} / 5 by ${product.rating.count} buyers</p>` : ""}
        ${copy.hook ? `<p class="pdp-hook">${esc(copy.hook)}</p>` : ""}
        <p class="pdp-price">${priceSpan(cents)}</p>
        <p class="pdp-fx-charge" data-charge-cents="${cents || ''}" data-charge-style="pdp" hidden></p>
        ${isLessonItem(product) ? lessonFacts(product) : ""}
        <div class="pdp-picker" id="pdp-picker"></div>
        <p class="pdp-reassure">${isLessonItem(product)
          ? `One seat per booking · Booking closes ${product.lesson?.bookingCutoffHours || 24} hours before · <a href="/legal/returns#lessons">Full refund up to ${product.lesson?.cancelHours || 48} hours before</a>`
          : product.byMaker
          ? `Made by ${esc(product.storeName || "the maker")} · Free US shipping`
          : `Printed to order, on its way within 10 business days · Free US shipping · <a href="/legal/returns">30-day returns</a>`}</p>
        ${isLessonItem(product) ? `<p class="pdp-reassure">Lessons are teaching, not therapy or medical, legal or financial advice. In a crisis, call or text 988.</p>` : ""}
        <button type="button" class="pdp-share" id="pdp-share">Share this ${isLessonItem(product) ? "lesson" : "piece"}</button>
      </div>

      <aside class="pdp-file" data-voice="${esc(copy.voice)}">
        <h2 class="pdp-file-head">${isLessonItem(product) ? "About this lesson" : "What inspired this piece"}</h2>
        <p class="pdp-story">${linkify(esc(copy.story))}</p>
        <dl class="pdp-rows">${rows}</dl>
        ${copy.atRisk ? `<p class="pdp-flag">On the IUCN Red List. We print them while they are still here.</p>` : ""}
      </aside>
    </article>`;

  // ── Gallery ──────────────────────────────────────────────
  // One place sets the frame: thumbs, a swipe on the picture, and the arrow keys
  // all go through it, so the active thumb can never disagree with the image.
  repaint(root);                 // the "You pay $… in US dollars" line, when prices show in ₹
  const mainImg = document.getElementById('pg-main-img');
  const soon = document.createElement('p');
  soon.className = 'pdp-soon';
  soon.setAttribute('role', 'status');
  soon.hidden = true;
  root.querySelector('.pdp-stage').append(soon);
  let picker = null, picking = false;
  // The picture is the choice: looking at the toddler tee with Unisex S still picked
  // is how someone buys the wrong shirt.
  const WIRE = { men: 'Unisex', women: 'Female', youth: 'Youth', toddler: 'Toddler', bib: 'Bib' };
  const priceEl = root.querySelector('.pdp-price'), chargeEl = root.querySelector('.pdp-fx-charge');
  function showPrice(gender) {
    const c = kidsCutOf(product, gender)?.priceCents ?? cents;
    if (chargeEl.dataset.chargeCents === String(c || '')) return;
    priceEl.innerHTML = priceSpan(c);
    chargeEl.dataset.chargeCents = c || '';
    repaint(root);
  }
  const thumbEls = [...root.querySelectorAll('.product-thumb:not(.product-thumb-3d)')];
  let frame = initial;
  function setFrame(i) {
    const n = previews.length, dir = i < frame ? -1 : 1;
    frame = ((i % n) + n) % n;
    for (let hops = 0; !shown(frame) && hops < n; hops++) frame = (frame + dir + n) % n;   // skip the other colours
    mainImg.src = previews[frame];
    // A cut that is not on sale yet says so on its own picture.
    const view = owner.get(frame)?.view, only = view && view !== 'men' && view !== 'women' && !kidsCutOf(product, WIRE[view])?.onSale;
    soon.hidden = !only;
    if (only) soon.textContent = `${VIEWS[view][0].toUpperCase()}${VIEWS[view].slice(1)} · not on sale yet`;
    thumbEls.forEach((x, k) => {
      x.classList.toggle('active', k === frame);
      x.setAttribute('aria-pressed', k === frame ? 'true' : 'false');
    });
    inspect?.hide();
    if (view && picker && !picking) picker.chooseFit(WIRE[view]);
  }
  thumbEls.forEach(t => t.addEventListener('click', () => setFrame(parseInt(t.dataset.idx, 10))));
  const inspect = mountInspectFrame(product, root, thumbEls);
  function showChoice(sel) {
    let i = photoIndexOf(product, sel.color, sel.gender);
    showPrice(sel.gender);
    if (i === null) return;
    // A new colour keeps the picture being looked at: a toddler tee stays a toddler tee.
    const view = owner.get(frame)?.view;
    if (sel.color !== colour && view) i = colours.find((c) => c.name === sel.color)[view] ?? i;
    colour = sel.color;
    thumbEls.forEach((x, k) => { x.hidden = !shown(k); });
    picking = true;
    setFrame(i);
    picking = false;
  }

  // Zoom on click, and on Enter/Space since the wrapper acts as a button.
  // Share the page as the shopper sees it: the phone's own share sheet where
  // there is one, else the address on the clipboard.
  document.getElementById('pdp-share')?.addEventListener('click', async () => {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) { await navigator.share({ title: `${product.title} · Kaayko`, url }); return; }
      await navigator.clipboard.writeText(url);
      showToast('Link copied.', { kind: 'good' });
    } catch (err) {
      if (err && err.name === 'AbortError') return;      // the shopper closed the sheet
      showToast('Could not share from this browser. Copy the address bar instead.', { kind: 'notice' });
    }
  });

  const main = document.getElementById('pg-main');
  // The zoom opens on the photo being looked at, and never mixes in another colour.
  const zoomable = () => {
    if (!colours.length) return product;
    const order = previews.map((_, k) => k).filter(shown), at = order.indexOf(frame);
    return { ...product, imgSrc: [...order.slice(at), ...order.slice(0, at)].map((k) => product.imgSrc[k]) };
  };
  // The piece can be loved on its own page. The heart was only on the cards, so
  // someone who opened a piece to look at it had to go back to the store to say so.
  const loveStage = root.querySelector('.pdp-stage');
  if (loveStage) loveStage.append(createLikeButton(product), ...(product.soldOut ? [] : [newTag(product)].filter(Boolean)));
  let swiped = false;
  main.addEventListener('click', () => { if (swiped) { swiped = false; return; } openModalFn(zoomable()); });
  main.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openModalFn(zoomable()); }
    if (previews.length > 1 && e.key === 'ArrowRight') { e.preventDefault(); setFrame(frame + 1); }
    if (previews.length > 1 && e.key === 'ArrowLeft') { e.preventDefault(); setFrame(frame - 1); }
  });

  // Swipe on the picture. Axis-locked like the store cards: a mostly-horizontal
  // drag of 40px changes the frame and swallows the click that follows it; a
  // vertical one is the page scrolling and is left alone.
  if (previews.length > 1) {
    let x0 = 0, y0 = 0, axis = null, active = false;
    main.style.touchAction = 'pan-y';
    main.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      x0 = e.clientX; y0 = e.clientY; axis = null; active = true;
    });
    main.addEventListener('pointermove', (e) => {
      if (!active || axis) return;
      const dx = Math.abs(e.clientX - x0), dy = Math.abs(e.clientY - y0);
      if (dx > 8 || dy > 8) axis = dx > dy ? 'x' : 'y';
    });
    const end = (e) => {
      if (!active) return;
      active = false;
      if (axis !== 'x') return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) < 40) return;
      swiped = true;
      setFrame(frame + (dx < 0 ? 1 : -1));
    };
    main.addEventListener('pointerup', end);
    main.addEventListener('pointercancel', () => { active = false; });
    mainImg.draggable = false;
  }

  // ── Buy ──────────────────────────────────────────────────
  // Sizes belong next to the thing being bought, not behind a modal, so the
  // picker is rendered inline and open. Its own confirm button is the CTA.
  const slot = document.getElementById('pdp-picker');

  // Sold out replaces the whole buy control — offering a size for something we
  // cannot ship is the wrong kind of helpful.
  if (isSoldOut(product)) {
    const note = document.createElement('p');
    note.className = 'pdp-sold-out';
    note.textContent = isLessonItem(product) ? 'No sessions open right now. The teacher adds new dates here.' : 'Sold out';
    slot.appendChild(note);
    return;
  }

  if (needsPicker(product)) {
    picker = createFitPicker(product, { onChange: showChoice, showComing: true, initialColor: colour });
    slot.appendChild(picker.el);
    if (opened != null) setFrame(opened);
    else if (colours.length) showChoice(picker.selection());
    return;
  }

  // Nothing to choose: one button, and it says what it will do.
  const cta = document.createElement('button');
  cta.type = 'button';
  cta.className = 'fitp-confirm pdp-single-cta';
  const syncCta = () => {
    const inBag = inBagAsShown(product);
    // A lesson in the bag for a session that has closed: this one takes its place.
    const swap = !inBag && cartManager.hasProduct(product.id);
    // the price is a repaintable span, so a $ / ₹ switch updates the button too
    if (inBag) cta.textContent = 'In your bag · View bag';
    else cta.innerHTML = `<span class="fitp-confirm-label">${swap ? 'Book this session instead' : 'Add to bag'}</span>${cents ? `<span class="fitp-confirm-price"><span class="fitp-sep"> · </span>${priceSpan(cents)}</span>` : ''}`;
  };
  cta.addEventListener('click', () => addDirect(product));
  syncCta();
  cartManager.subscribe(syncCta);
  slot.appendChild(cta);
}

/* ── 3D ───────────────────────────────────────────────────────
   A mug, a magnet or a bottle with textures in /js/inspect/index.json gets a frame you can
   hold: a "3D" thumb first in the row, and a layer over the photo frame (a sibling,
   so the photo's own zoom and swipe never see the stage's drags). Nothing loads —
   not the index, not three.js — for any other product, and if WebGL is missing the
   thumb never appears. The magnet's Round / Square choice turns the stage's shape. */
// Not the T-shirts: Rohan took their 3D view off on 23 Dec 2026. They are shown on mannequins.
const INSPECT_TYPES = new Set(['mug', 'magnet', 'bottle', 'tote']);
const THUMB_3D_PENDING = '<button type="button" class="product-thumb product-thumb-3d is-pending" aria-pressed="false" disabled aria-label="3D view loading"><span aria-hidden="true">3D</span></button>';

function mountInspectFrame(product, root, thumbEls) {
  if (!INSPECT_TYPES.has(product.productType)) return null;
  const stage = root.querySelector('.pdp-stage');
  let layer = null, view = null;
  const thumb = root.querySelector('.product-thumb-3d');
  // no 3D after all (not in the index, or no WebGL): the waiting thumb goes, and with a
  // single photograph the row it held open goes too
  const drop = () => {
    const row = thumb?.parentElement;
    thumb?.remove();
    if (row && row.querySelectorAll('.product-thumb').length <= 1) row.remove();
  };

  const pickedShape = () => {
    const v = root.querySelector('#pdp-picker .fitp-sizes [aria-checked="true"]')?.dataset.value || '';
    return /square/i.test(v) ? 'square' : 'round';
  };

  // The layer stays laid out the whole time and only fades (CSS .is-shown): the
  // canvas keeps its size, so choosing 3D is a crossfade with no blank frame.
  function show() {
    if (!layer) return;
    layer.classList.add('is-shown');
    stage.classList.add('is-3d');
    thumbEls.forEach((x) => { x.classList.remove('active'); x.setAttribute('aria-pressed', 'false'); });
    thumb.classList.add('active'); thumb.setAttribute('aria-pressed', 'true');
  }
  function hide() {
    if (!layer) return;
    layer.classList.remove('is-shown');
    stage.classList.remove('is-3d');
    thumb.classList.remove('active'); thumb.setAttribute('aria-pressed', 'false');
  }

  (async () => {
    await window.kaaykoMotion?.landed();   // building the scene takes the page's full attention
    let entry;
    try {
      const res = await fetch('/js/inspect/index.json');
      entry = res.ok ? (await res.json())[product.id] : null;
    } catch (_) { entry = null; }
    if (!entry) { drop(); return; }
    const { mountInspect } = await import('/js/inspect/inspect3d.js');

    // laid out from the start and transparent until it is drawn and chosen (CSS
    // .is-ready.is-shown): built while hidden it rendered at a stand-in size, and
    // the resize on showing cleared it to a blank stage for a frame
    layer = document.createElement('div');
    layer.className = 'pdp-inspect';
    const hint = entry.kind === 'magnet' ? 'Drag to tilt it in the light' : entry.kind === 'tee' || entry.kind === 'tote' ? 'Drag to turn it, and watch it swing' : 'Drag to turn it any way';
    layer.innerHTML = `<p class="pdp-inspect-hint">${hint}</p>`;
    stage.appendChild(layer);
    view = await mountInspect(layer, {
      kind: entry.kind, wrap: entry.wrap, faces: { round: entry.round, square: entry.square },
      shape: pickedShape(), title: product.title,
      // a tee or a tote: the print, and the cloth it is on
      print: entry.print, color: entry.color || (product.colors || [])[0], printW: entry.printW, printTop: entry.printTop,
    });
    if (!view) { layer.remove(); layer = null; drop(); return; }   // no WebGL: photographs only
    layer.addEventListener('pointerdown', () => layer.classList.add('was-held'), { once: true });

    thumb.disabled = false;
    thumb.classList.remove('is-pending');
    thumb.setAttribute('aria-label', `Hold and turn the ${entry.kind} in 3D`);
    // 3D waits to be asked for. Switching to it on its own swapped the photo the
    // shopper had just tapped for a smaller render on another ground (25 Oct 2026).
    thumb.addEventListener('click', show);

    if (entry.kind === 'magnet') {
      const picker = root.querySelector('#pdp-picker');
      new MutationObserver(() => view.setShape(pickedShape()))
        .observe(picker, { subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
    }
  })().catch((err) => { console.warn('3D view unavailable:', err); drop(); });

  return { hide };
}

/* ── You may also like ───────────────────────────────────────
   Under every product: the same animal in its other forms, then the same part of the
   world (or theme), then the same kind of thing (js/suggest.js), drawn with the store's
   own cards. Loaded after the product, so it never holds the page up; if the catalogue
   cannot be reached the section simply does not appear. */
async function mountSuggestions(product, root) {
  let items;
  try { items = (await catalogueFirst()).products; } catch (_) { return; }
  const picks = pickSuggestions(product, items, 8);
  if (!picks.length) return;
  const section = document.createElement('section');
  section.className = 'pdp-suggest';
  section.setAttribute('aria-labelledby', 'pdp-suggest-head');
  section.innerHTML = '<h2 class="pdp-suggest-head" id="pdp-suggest-head">You may also like</h2>';
  root.appendChild(section);
  mountProductGrid(section, picks);
}

export async function productPageInit(productID, { openModal }) {
  const root = document.getElementById('product-root');
  if (!root || !productID) return renderError(root, "Product not found");

  try {
    // from the kept catalogue when it is there: the page opens on its details at once;
    // a quiet refresh redraws it only if this product has changed meanwhile
    mountCurrencySwitch(document.querySelector('.site-footer'), 'is-footer');
    const [product] = await Promise.all([
      productFirst(productID, {
        onFresh: (fresh) => {
          if (!fresh) return renderError(root, "This piece is no longer available");
          renderProduct(fresh, openModal); mountSuggestions(fresh, root);
        }
      }),
      currencyReady({ timeoutMs: 900 }),   // ₹ for India: the price draws once, in rupees
    ]);
    renderProduct(product, openModal);
    mountSuggestions(product, root);
  } catch (err) {
    if (err?.status === 404) return renderError(root, "Product not found");
    console.error('product fetch failed:', err);
    renderError(root, friendlyMessage(err, "Couldn't load this product"));
  }
}

/**
 * Kortex → Products → Preview shows this very page in a frame, drawn from an edit that is
 * not published. Same origin only, and everything that leaves the page is switched off:
 * no bag, no likes, no links, nothing sent anywhere.
 */
export function productPreviewInit() {
  document.documentElement.classList.add('is-preview');
  const stop = (e) => { if (e.target.closest('a[href], form, .pdp-share, .fitp-actions')) { e.preventDefault(); e.stopImmediatePropagation(); } };
  document.addEventListener('click', stop, true);
  document.addEventListener('submit', stop, true);
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent || e.data?.type !== 'kaayko-preview') return;
    renderProduct(e.data.product, () => {});
  });
  parent.postMessage({ type: 'kaayko-preview-ready' }, location.origin);
}
