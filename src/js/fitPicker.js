/**
 * fitPicker.js — the one fit-and-size control for the whole storefront.
 *
 * Replaces three drifting copies of the same picker (the grid card in
 * kaayko_ui.js, the PDP in product.js, the animal PDP in animal.js). Every
 * decision about "what may this shopper choose, and what do we send to
 * checkout" lives here and nowhere else.
 *
 * THREE RULES THIS FILE EXISTS TO ENFORCE
 *
 * 1. Wire values are not display labels. resolveGender() in
 *    kaayko-api/functions/api/checkout/pricing.js validates `gender` against a
 *    frozen enum (Male/Female/Teen/Child/Infant/Unisex) and rejects the WHOLE
 *    cart on a miss. So each fit carries a `wire` value from that enum plus a
 *    `label` the shopper actually reads. Renaming a label is free; changing a
 *    wire value needs a server deploy.
 *
 * 2. We only offer sizes the SKU stocks. resolveSize() validates the posted
 *    size against the product's `availableSizes`, so a hopeful invented "XL"
 *    fails at the last step of checkout. Sizes come from the product document,
 *    never from a hardcoded run.
 *
 * 3. We only offer a fit we can actually ship. Each fit owns its own size
 *    vocabulary and is offered only when the SKU stocks at least one size from
 *    it. This is why Teen/Child/Infant disappeared: no SKU carries youth or
 *    baby sizes, so the old picker happily took an "Infant, size S" order that
 *    could only ever be fulfilled as an adult S. Stock a "3-6M" and the Baby
 *    fit comes back on its own, with no code change.
 */

import { priceCents } from "/js/priceMap.js";
import { priceSpan } from "/js/services/currency.js";
import { cartManager, MAX_DISTINCT, carryBag } from "/js/cartManager.js";
import { get as storeGet, set as storeSet } from "/js/services/safeStorage.js";
import { esc } from "/js/kit.js";
import { show as showToast } from "/js/components/Toast.js";

/* ==========================================================================
   Vocabulary
   ========================================================================== */

/**
 * A fit is an audience plus the size vocabulary that audience is sold in.
 * `wire` MUST stay inside ALLOWED_GENDERS in the API's pricing.js.
 */
const FITS = Object.freeze([
  { wire: "Unisex", label: "Unisex",  sizes: ["XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL"] },
  { wire: "Female", label: "Women's", sizes: ["XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL"] },
  { wire: "Teen",   label: "Youth",   sizes: ["YXS", "YS", "YM", "YL", "YXL"] },
  { wire: "Child",  label: "Kids",    sizes: ["2T", "3T", "4T", "5T", "6", "7", "8"] },
  { wire: "Infant", label: "Baby",    sizes: ["NB", "0-3M", "3-6M", "6-12M", "12-18M", "18-24M"] }
]);

/** Older carts hold retired wire values; map them onto a fit we still offer. */
const LEGACY_FIT = Object.freeze({ Male: "Unisex", Men: "Unisex", Women: "Female" });

/**
 * Approximate body chest, in inches, for the standard unisex crew these are
 * printed on. Shown as guidance, not as a garment spec — it is the single
 * biggest cause of sizing returns, so it is worth the eight lines.
 */
const SIZE_GUIDE = Object.freeze({
  XS: "32–34", S: "34–37", M: "38–41", L: "42–45", XL: "46–49", XXL: "50–53", "2XL": "50–53", "3XL": "54–57"
});

const FIT_PREF_KEY = "kaayko.lastFit";
// One limit, in cartManager.js (five since 24 Oct 2026). This file kept its own
// copy, set to 2, which refused a third piece after the bag itself allowed five.
const MAX_UNIQUE_PRODUCTS = MAX_DISTINCT;

let pickerSeq = 0;

/* ==========================================================================
   Catalogue questions
   ========================================================================== */

const norm = (s) => String(s ?? "").trim();

/** Sizes the SKU actually stocks. "One Size" is not a choice, so it is not one. */
export function stockedSizes(product) {
  return (product?.availableSizes || [])
    .map(norm)
    .filter(Boolean)
    .filter((s) => !/^one\s*size$/i.test(s));
}

/**
 * Apparel gets a fit row; a tote with two sizes does not. Category is the
 * catalogue's own answer, with productType (tshirt, hoodie) as the fallback.
 */
function isApparel(product) {
  // A maker's clothing is not cut to our blanks: no fit row (it would put a
  // "Women's" on an order the maker never offered) and no chest guide below.
  if (product?.byMaker) return false;
  if (/^apparel$/i.test(norm(product?.category))) return true;
  return /^(tshirt|t-shirt|tee|hoodie|sweatshirt)$/i.test(norm(product?.productType));
}

/**
 * Off sale but still on display. Distinct from `isAvailable: false`, which
 * removes the product from the storefront entirely — the server no longer even
 * returns it. Checkout enforces this independently in pricing.js, so a stale
 * tab cannot buy round it.
 */
export function isSoldOut(product) {
  return product?.soldOut === true;
}

/**
 * Does this product need a choice before it can go in the bag?
 *
 * Keyed on the sizes the SKU actually stocks, not on productType: a type with
 * one size needs no picker, and a new apparel type needs no code here.
 */
/** What the choice is called: a magnet's options are its shape (24 Oct 2026). */
export const SHAPES = new Set(["round", "square"]);
/** A lesson: sold in dated sessions, one seat per booking (27 Oct 2026). */
export const isLessonItem = (p) => String(p?.productType || "").toLowerCase() === "lesson";
/** What "nothing left" is called: a lesson with no open session is not "sold out". */
export const soldOutText = (p) => (isLessonItem(p) ? "Fully booked" : "Sold out");
export function optionLabel(product) {
  if (isLessonItem(product)) return "Session";   // a lesson's options are its dated sessions
  const opts = stockedSizes(product);
  return opts.length && opts.every((o) => SHAPES.has(String(o).toLowerCase())) ? "Shape" : "Size";
}

export function needsPicker(product) {
  return stockedSizes(product).length > 1 || coloursOf(product).length > 0;
}

/**
 * The colours this piece is sold in: [{name, hex, men, women}], where men/women are
 * positions in imgSrc (23 Dec 2026; services/colorOptions.js on the API). Empty for a
 * piece with no choice, and nothing about colour is then shown or sent.
 */
export function coloursOf(product) {
  return Array.isArray(product?.colorOptions) ? product.colorOptions : [];
}

/**
 * The photos a store card pages through, as positions in imgSrc: one per colour, then
 * the ones that belong to no colour. The women's, youth, toddler and bib views of each
 * colour are on the product page.
 */
export function cardPhotos(product) {
  const all = (product?.imgSrc || []).map((_, i) => i);
  const second = new Set(coloursOf(product).filter((c) => Number.isInteger(c.men)).flatMap((c) => [c.women, c.youth, c.toddler, c.bib]));
  return all.filter((i) => !second.has(i));
}

/** Which photo shows this colour on this fit, or null. */
export function photoIndexOf(product, color, gender) {
  const c = coloursOf(product).find((o) => o.name === color);
  if (!c) return null;
  const cut = (product.kidsCuts || []).find((k) => k.wire === gender);
  const i = cut ? c[cut.view] : gender === "Female" ? (c.women ?? c.men) : (c.men ?? c.women);
  return product.imgSrc?.[i] ? i : null;
}

/** The fits this SKU can actually be shipped in, in catalogue order. */
export function fitsFor(product) {
  if (!isApparel(product)) return [];
  const sizes = stockedSizes(product).map((s) => s.toUpperCase());
  return FITS.filter((f) => f.sizes.some((s) => sizes.includes(s.toUpperCase())));
}

/**
 * Youth, toddler and bib (24 Dec 2026): cuts of the same design with their own sizes and
 * price, sent by the API (config/kidsCuts.js there). `onSale: false` can be looked at on
 * the product page and never bought; checkout refuses it too.
 */
export function kidsCutOf(product, gender) {
  return (Array.isArray(product?.kidsCuts) ? product.kidsCuts : []).find((k) => k.wire === gender) || null;
}

/* ==========================================================================
   Remembered preference
   ========================================================================== */

export function readFitPref() {
  try {
    const parsed = JSON.parse(storeGet(FIT_PREF_KEY) || "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) {
    return null;
  }
}

export function saveFitPref(gender, size) {
  try {
    storeSet(FIT_PREF_KEY, JSON.stringify({ gender, size }));
  } catch (_) { /* private mode / quota — losing a convenience is not an error */ }
}

/**
 * Opening selection: whatever is already in the bag, else the last fit this
 * shopper used, else the first thing we stock. Always returns a valid pair, so
 * "Add to bag" is live the moment the picker opens.
 */
export function defaultSelection(product) {
  const fits = [...fitsFor(product), ...(product.kidsCuts || []).filter((k) => k.onSale)];
  const inBag = cartManager.getItem(product.id) || null;
  const pref = readFitPref() || {};

  const wanted = [inBag?.gender, LEGACY_FIT[inBag?.gender], pref.gender, LEGACY_FIT[pref.gender]]
    .filter(Boolean)
    .find((w) => fits.some((f) => f.wire === w));

  const gender = wanted || fits[0]?.wire || null;
  const sizes = kidsCutOf(product, gender)?.sizes || stockedSizes(product);
  const wantedSize = [inBag?.size, pref.size]
    .filter(Boolean)
    .find((s) => sizes.some((x) => x.toLowerCase() === String(s).toLowerCase()));

  return {
    gender,
    size: wantedSize || sizes[0] || "One Size",
    color: (coloursOf(product).find((c) => c.name === inBag?.color) || coloursOf(product)[0])?.name || null
  };
}

/* ==========================================================================
   Adding to the bag
   ========================================================================== */

/**
 * The bag holds MAX_DISTINCT unique products. Check BEFORE opening a picker so nobody
 * is rejected after choosing a fit and a size.
 * @returns {boolean} true when the cap blocks this product (alert already shown)
 */
export function bagCapReached(product) {
  const cm = cartManager;
  if (!cm || cm.hasProduct(product.id)) return false;
  const count = cm.getCount();
  if (count < MAX_UNIQUE_PRODUCTS) return false;
  window.showSustainabilityAlert?.({ attemptedProduct: product.title, cartCount: count });
  return true;
}

/**
 * The photo of what was chosen, at preview size: a magnet's photos are one per shape
 * in the order of its sizes (Round, Square), so a Square magnet shows square in the
 * bag — it showed the round one until 24 Oct 2026. The server freezes the same choice
 * onto the order (pricing.imageForChoice). The bag drew a 3600px original as a 70px
 * thumbnail; the preview is what it needs.
 */
function photoFor(product, size, color, gender) {
  const shown = photoIndexOf(product, color, gender);
  if (shown !== null) return product.previewSrc?.[shown] || product.imgSrc[shown];
  const sizes = Array.isArray(product?.availableSizes) ? product.availableSizes : [];
  // House magnets only; a maker's photos are in the maker's own order (26 Oct 2026).
  const i = !product?.byMaker && String(product?.productType || "").toLowerCase() === "magnet" && sizes.length > 1 ? Math.max(0, sizes.indexOf(size)) : 0;
  return product?.previewSrc?.[i] || product?.imgSrc?.[i] || product?.previewSrc?.[0] || product?.imgSrc?.[0] || "";
}

/**
 * Put a product in the bag with an explicit selection. The single write path —
 * every surface goes through here so the toast, the remembered fit and the
 * bag cap can never drift apart.
 * @returns {boolean} whether the item made it into the bag
 */
export function addToBag(product, { size, gender, color } = {}) {
  const cm = cartManager;
  if (!cm) return false;
  if (isSoldOut(product)) return false;
  const cut = kidsCutOf(product, gender);
  if (cut && !cut.onSale) return false;
  if (bagCapReached(product)) return false;

  const chosen = size || stockedSizes(product)[0] || "One Size";
  const ok = cm.addItem({
    productId: product.id,
    title: product.title,
    subtitle: product.description,
    priceCents: cut ? cut.priceCents : priceCents(product),
    imgSrc: photoFor(product, chosen, color, gender),
    size: chosen,
    gender: gender || null,
    color: color || null,
    storeName: product.byMaker ? product.storeName : null,
    sellerTeam: product.byMaker && product.sellerTeam === true,
    createdAt: product.createdAt || null,
    kind: isLessonItem(product) ? "lesson" : null
  });

  if (!ok) {
    window.showSustainabilityAlert?.({ attemptedProduct: product.title });
    return false;
  }
  if (gender && size) saveFitPref(gender, size);
  showToast(`${product.title} added to bag`, { kind: "good", action: { label: "Go to bag", href: "/cart" } });
  return true;
}

/**
 * In the bag as this page offers it. A lesson whose bagged session has closed is
 * not: the one open session replaces it, rather than sending the shopper back to
 * a bag that refuses it.
 */
export function inBagAsShown(product) {
  const item = cartManager.getItem(product.id);
  if (!item) return false;
  return !isLessonItem(product) || stockedSizes(product).includes(item.size);
}

/**
 * One-tap path for SKUs with nothing to choose (totes, magnets, prints).
 * A product already in the bag routes to the bag rather than silently
 * re-adding or — as an earlier version did — silently deleting itself.
 */
export function addDirect(product) {
  if (isSoldOut(product)) return false;
  if (inBagAsShown(product)) {
    window.location.href = carryBag("/cart");
    return true;
  }
  return addToBag(product, { size: stockedSizes(product)[0] || "One Size", gender: null });
}

/* ==========================================================================
   The control
   ========================================================================== */


/**
 * Mutually exclusive chips, done to the ARIA radiogroup pattern: one tab stop
 * for the group, arrow keys move between options, Home/End jump to the ends.
 * @param {HTMLElement} group the [role="radiogroup"] element
 * @param {(value: string) => void} onSelect
 */
function wireRadioGroup(group, onSelect) {
  const radios = () => Array.from(group.querySelectorAll('[role="radio"]'));

  function select(radio, { focus = false } = {}) {
    radios().forEach((r) => {
      const on = r === radio;
      r.setAttribute("aria-checked", String(on));
      r.tabIndex = on ? 0 : -1;
      r.classList.toggle("is-selected", on);
    });
    if (focus) radio.focus();
    onSelect(radio.dataset.value);
  }

  group.addEventListener("click", (e) => {
    const radio = e.target.closest('[role="radio"]');
    if (radio && !radio.hasAttribute("aria-disabled")) select(radio);
  });

  group.addEventListener("keydown", (e) => {
    const all = radios();
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (keys[e.key]) {
      e.preventDefault();
      select(all[(i + keys[e.key] + all.length) % all.length], { focus: true });
    } else if (e.key === "Home") {
      e.preventDefault();
      select(all[0], { focus: true });
    } else if (e.key === "End") {
      e.preventDefault();
      select(all[all.length - 1], { focus: true });
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      select(all[i]);
    }
  });

  return { select };
}

/**
 * Build a fit picker for a product.
 *
 * @param {object} product catalogue product
 * @param {object} [opts]
 * @param {(sel: {size: string, gender: string|null}) => void} [opts.onConfirm]
 *        called when the shopper commits; omit to use the built-in add-to-bag
 * @param {(sel: object) => void} [opts.onChange] called with every new choice, so a page can show it
 * @param {boolean} [opts.showComing] also offer the children's cuts not on sale yet, to look at
 * @param {string} [opts.initialColor] colour of the photo opened on the shelf
 * @param {boolean} [opts.showAction] render the confirm button (default true)
 * @returns {{el: HTMLElement, selection: () => object, focusFirst: () => void, refresh: () => void}}
 */
export function createFitPicker(product, { onConfirm, onChange, showComing = false, showAction = true, initialColor } = {}) {
  const uid = ++pickerSeq;
  const sizes = stockedSizes(product);
  const fits = [...fitsFor(product), ...(product.kidsCuts || []).filter((k) => showComing || k.onSale)];
  const el = document.createElement("div");
  el.className = "fitp";

  let sel = defaultSelection(product);
  if (coloursOf(product).some(c => c.name === initialColor)) sel.color = initialColor;
  const sizesNow = () => kidsCutOf(product, sel.gender)?.sizes || sizes;
  const sizeBoxes = () => sizesNow().map((s) => `<button type="button" class="fitp-box${s === sel.size ? " is-selected" : ""}" role="radio" aria-checked="${s === sel.size}" tabindex="${s === sel.size ? 0 : -1}" data-value="${esc(s)}">${esc(s)}</button>`).join("");

  const fitRow = fits.length > 1 ? `
    <div class="fitp-row">
      <div class="fitp-legend" id="fitp-fit-${uid}">Fit</div>
      <div class="fitp-opts" role="radiogroup" aria-labelledby="fitp-fit-${uid}" data-group="fit">
        ${fits.map((f) => `<button type="button" class="fitp-chip${f.wire === sel.gender ? " is-selected" : ""}" role="radio" aria-checked="${f.wire === sel.gender}" tabindex="${f.wire === sel.gender ? 0 : -1}" data-value="${esc(f.wire)}">${esc(f.label)}</button>`).join("")}
      </div>
    </div>` : "";

  const colours = coloursOf(product);
  const colourRow = colours.length ? `
    <div class="fitp-row">
      <div class="fitp-legend"><span id="fitp-colour-${uid}">Colour</span><span class="fitp-colour-name">${esc(sel.color)}</span></div>
      <div class="fitp-opts fitp-colours" role="radiogroup" aria-labelledby="fitp-colour-${uid}" data-group="color">
        ${colours.map((c) => `<button type="button" class="fitp-swatch${c.name === sel.color ? " is-selected" : ""}" role="radio" aria-checked="${c.name === sel.color}" tabindex="${c.name === sel.color ? 0 : -1}" data-value="${esc(c.name)}" aria-label="${esc(c.name)}" title="${esc(c.name)}" style="--swatch:${/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : "#888888"}"></button>`).join("")}
      </div>
    </div>` : "";

  const guideRows = (product?.byMaker ? [] : sizes)
    .filter((s) => SIZE_GUIDE[s.toUpperCase()])
    .map((s) => `<tr><th scope="row">${esc(s)}</th><td>${SIZE_GUIDE[s.toUpperCase()]}"</td></tr>`)
    .join("");

  el.innerHTML = `
    ${colourRow}
    ${fitRow}
    <div class="fitp-row">
      <div class="fitp-legend" id="fitp-size-${uid}">
        <span>${esc(optionLabel(product))}</span>
        ${guideRows ? `<button type="button" class="fitp-guide-toggle" aria-expanded="false" aria-controls="fitp-guide-${uid}">Size guide</button>` : ""}
      </div>
      <div class="fitp-opts fitp-sizes" role="radiogroup" aria-labelledby="fitp-size-${uid}" data-group="size">
        ${sizeBoxes()}
      </div>
    </div>
    ${guideRows ? `
    <div class="fitp-guide" id="fitp-guide-${uid}" hidden>
      <table>
        <caption>Approximate body chest, in inches. Standard unisex crew.</caption>
        <thead><tr><th scope="col">Size</th><th scope="col">Chest</th></tr></thead>
        <tbody>${guideRows}</tbody>
      </table>
      <p>Between sizes? Take the larger one — these are cut close.</p>
    </div>` : ""}
    ${showAction ? `<div class="fitp-actions"><button type="button" class="fitp-confirm"></button></div>` : ""}
  `;

  const confirmBtn = el.querySelector(".fitp-confirm");

  function syncConfirm() {
    if (!confirmBtn) return;
    const inBag = !!cartManager.hasProduct(product.id);
    const cut = kidsCutOf(product, sel.gender);
    const cents = cut ? cut.priceCents : priceCents(product);
    // the price is a repaintable span: a $ / ₹ switch updates the button in place
    if (cut && !cut.onSale) confirmBtn.textContent = "Not on sale yet";
    else if (inBag) confirmBtn.textContent = "Update bag";
    // label and price are separate pieces, so a narrow card can put the price on its own
    // line instead of cutting it off ("ADD TO BAG · ≈ ₹2,3" at 320 px; audit, 26 Oct 2026)
    else confirmBtn.innerHTML = `<span class="fitp-confirm-label">Add to bag</span>${cents ? `<span class="fitp-confirm-price"><span class="fitp-sep"> · </span>${priceSpan(cents)}</span>` : ""}`;
    confirmBtn.disabled = !sel.size || (!!cut && !cut.onSale);
    confirmBtn.classList.toggle("is-coming", !!cut && !cut.onSale);
  }

  /** Each cut has its own sizes, and the chest guide is the adult shirt's. */
  function syncSizes() {
    const list = sizesNow();
    if (!list.includes(sel.size)) sel.size = list[0] || "One Size";
    el.querySelector('[data-group="size"]').innerHTML = sizeBoxes();
    const adult = !kidsCutOf(product, sel.gender);
    const toggle = el.querySelector(".fitp-guide-toggle");
    if (!toggle) return;
    toggle.hidden = !adult;
    if (!adult) { toggle.setAttribute("aria-expanded", "false"); el.querySelector(".fitp-guide").hidden = true; }
  }

  const groups = {};
  el.querySelectorAll('[role="radiogroup"]').forEach((group) => {
    const key = { fit: "gender", color: "color" }[group.dataset.group] || "size";
    groups[key] = wireRadioGroup(group, (value) => {
      sel = { ...sel, [key]: value };
      if (key === "gender") syncSizes();
      if (key === "color") el.querySelector(".fitp-colour-name").textContent = value;
      onChange?.({ ...sel });
      syncConfirm();
    });
  });

  const guideToggle = el.querySelector(".fitp-guide-toggle");
  if (guideToggle) {
    const guide = el.querySelector(".fitp-guide");
    guideToggle.addEventListener("click", () => {
      const open = guideToggle.getAttribute("aria-expanded") === "true";
      guideToggle.setAttribute("aria-expanded", String(!open));
      guide.hidden = open;
    });
  }

  if (confirmBtn) {
    confirmBtn.addEventListener("click", () => {
      if (confirmBtn.disabled) return;
      if (onConfirm) onConfirm({ ...sel });
      else addToBag(product, sel);
    });
  }

  if (kidsCutOf(product, sel.gender)) syncSizes();
  syncConfirm();
  // cartManager.subscribe returns its own unsubscribe; hold onto it so a
  // picker that is rebuilt (every card open) does not leave a listener behind.
  const unsubscribe = cartManager.subscribe(syncConfirm) || (() => {});

  return {
    el,
    selection: () => ({ ...sel }),
    /** Pick a fit from outside: the page's photos are the same choice. */
    chooseFit: (wire) => {
      const chip = [...el.querySelectorAll('[data-group="fit"] [role="radio"]')].find((r) => r.dataset.value === wire);
      if (chip && sel.gender !== wire) groups.gender.select(chip);
    },
    focusFirst: () => el.querySelector('[role="radio"][aria-checked="true"], [role="radio"]')?.focus(),
    refresh: () => { sel = defaultSelection(product); syncConfirm(); },
    destroy: () => unsubscribe()
  };
}

/* ==========================================================================
   Expanding-card behaviour
   ========================================================================== */

/** Every picker currently expanded, so one outside click can close them all. */
const openPickers = new Set();

function closeAll(except) {
  openPickers.forEach((p) => { if (p !== except) p.close(); });
}

document.addEventListener("click", (e) => {
  if (openPickers.size === 0) return;
  openPickers.forEach((p) => { if (!p.host.contains(e.target)) p.close(); });
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || openPickers.size === 0) return;
  openPickers.forEach((p) => p.close({ restoreFocus: true }));
});

/**
 * Make a card open its own fit picker in place: the card grows to reveal the
 * choices, and a tap anywhere outside shrinks it back. Nothing overlays the
 * grid, so the options always sit on the product they belong to.
 *
 * @param {object} args
 * @param {HTMLElement} args.host   element that expands (the card)
 * @param {HTMLElement} args.trigger button that opens it
 * @param {object} args.product
 * @returns {{open: Function, close: Function, isOpen: Function}}
 */
/* On a phone a tile is half the screen, too narrow for the choices. There the tile
   lifts out of the wall and grows to the full width, then shrinks back into its own
   place (Rohan, 23 Dec 2026). A placeholder holds that place, so nothing else moves. */
const PHONE = "(max-width: 640px)";

function growTile(host, onClose) {
  const place = document.createElement("div");
  place.setAttribute("aria-hidden", "true");
  const row = host.style.gridRowEnd;
  place.style.cssText = `height:${host.offsetHeight}px;grid-row-end:${row || "auto"}`;
  const scrim = document.createElement("div");
  scrim.className = "fitp-scrim";
  scrim.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  const shut = document.createElement("button");
  shut.type = "button";
  shut.className = "fitp-close image-overlay-control";
  shut.setAttribute("aria-label", "Close");
  shut.textContent = "\u00d7";
  shut.addEventListener("click", (e) => { e.stopPropagation(); onClose(); });

  const from = host.getBoundingClientRect();
  host.before(place, scrim);
  host.append(shut);
  host.classList.add("is-sheet");

  // Scaled by width, with the rest clipped away: the type is never stretched.
  const move = (tile, opening) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !host.animate) return null;
    host.scrollTop = 0;
    const to = host.getBoundingClientRect(), k = tile.width / to.width;
    const small = { transformOrigin: "0 0", transform: `translate(${tile.left - to.left}px, ${tile.top - to.top}px) scale(${k})`, clipPath: `inset(0 0 ${Math.max(0, to.height - tile.height / k)}px 0 round 16px)` };
    const full = { transformOrigin: "0 0", transform: "none", clipPath: "inset(0 0 0 0 round 16px)" };
    const timing = { duration: opening ? 280 : 220, easing: "cubic-bezier(.2,.8,.2,1)", fill: opening ? "none" : "forwards" };
    scrim.animate({ opacity: opening ? [0, 1] : [1, 0] }, timing);
    return host.animate(opening ? [small, full] : [full, small], timing);
  };

  let anim = null, done = false;
  const settle = () => {
    if (done) return;
    done = true;
    anim?.cancel();
    // The choices fold while the tile is still off the wall: folding on it would
    // push the other tiles about.
    host.classList.remove("is-picking");
    void host.offsetHeight;
    host.classList.remove("is-sheet");
    host.style.gridRowEnd = row;
    place.remove(); scrim.remove(); shut.remove();
  };
  return {
    grow() { anim = move(from, true); },
    /** Back into its place; `after` runs once it is there. */
    shrink(after) {
      anim?.cancel();
      anim = move(place.getBoundingClientRect(), false);
      const end = () => { if (!done) { settle(); after(); } };
      if (!anim) { end(); return; }
      anim.onfinish = end;
    },
    settle
  };
}

export function attachExpandingPicker({ host, trigger, product }) {
  // Slot stays in the DOM at zero height so the open/close transition has
  // something stable to animate; `inert` keeps the collapsed controls out of
  // the tab order and off the accessibility tree.
  const slot = document.createElement("div");
  slot.className = "fitp-slot";
  const inner = document.createElement("div");
  slot.appendChild(inner);
  slot.inert = true;
  host.appendChild(slot);

  let picker = null, sheet = null;
  const controller = { host, open, close, isOpen: () => openPickers.has(controller) };

  function open() {
    if (controller.isOpen()) return;
    if (bagCapReached(product)) return;
    closeAll(controller);
    sheet?.settle();   // reopened while still shrinking
    sheet = null;
    host.classList.remove("is-picking");

    // Rebuilt on every open: the bag may have changed since last time.
    picker?.destroy();
    inner.replaceChildren();
    picker = createFitPicker(product, {
      onConfirm: (sel) => { if (addToBag(product, sel)) close({ restoreFocus: true }); },
      // the card's own photo turns to the colour being picked
      onChange: (sel) => {
        const at = cardPhotos(product).indexOf(photoIndexOf(product, sel.color, "Unisex"));
        if (at >= 0) host.querySelectorAll(".indicator-dot")[at]?.click();
      }
    });
    inner.appendChild(picker.el);

    slot.inert = false;
    if (matchMedia(PHONE).matches) sheet = growTile(host, () => close({ restoreFocus: true }));
    host.classList.add("is-picking");
    sheet?.grow();
    trigger.setAttribute("aria-expanded", "true");
    openPickers.add(controller);
    picker.focusFirst();
  }

  function close({ restoreFocus = false } = {}) {
    if (!controller.isOpen()) return;
    const refocus = restoreFocus || host.contains(document.activeElement);
    const fold = () => {
      host.classList.remove("is-picking");
      // Move focus out before `inert` applies, or the browser drops it to <body>.
      if (refocus) trigger.focus({ preventScroll: true });
      slot.inert = true;
    };
    trigger.setAttribute("aria-expanded", "false");
    openPickers.delete(controller);
    if (sheet) { const s = sheet; s.shrink(() => { if (sheet === s) sheet = null; fold(); }); }
    else fold();
  }

  // Tabbing out of the full-width tile puts it away.
  host.addEventListener("focusout", (e) => {
    if (sheet && e.relatedTarget && !host.contains(e.relatedTarget)) close();
  });

  trigger.setAttribute("aria-haspopup", "true");
  trigger.setAttribute("aria-expanded", "false");
  trigger.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSoldOut(product)) return;
    if (!needsPicker(product)) { addDirect(product); return; }
    controller.isOpen() ? close({ restoreFocus: true }) : open();
  });

  return controller;
}
