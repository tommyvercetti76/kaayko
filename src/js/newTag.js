/**
 * newTag.js: the one rule for what is new, and the one tag that says so (24 Dec 2026).
 *
 * Rohan: "highlight New products with tag, no matter where they appear". A piece is new
 * for its first NEW_DAYS days in the catalogue (`createdAt`); one with no date never is.
 * Cards, product pages, "You may also like", the About exhibits and the bag all ask here.
 */
export const NEW_DAYS = 30;

const ms = (c) => {
  const s = c?._seconds ?? c?.seconds;
  const t = typeof s === "number" ? s * 1000 : c ? new Date(c).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};

export function isNew(item, now = Date.now()) {
  const made = ms(item?.createdAt);
  return made > 0 && now - made < NEW_DAYS * 864e5;
}

/** The tag as markup; "" when the piece is not new. `is-inline` sits beside words, not on a photo. */
export const newTagHtml = (item, inline = false) =>
  isNew(item) ? `<span class="new-tag${inline ? " is-inline" : ""}">New</span>` : "";

/** The tag as an element, or null. */
export function newTag(item) {
  if (!isNew(item)) return null;
  const el = document.createElement("span");
  el.className = "new-tag";
  el.textContent = "New";
  return el;
}
