/**
 * pages/pdp.js — glue for both product detail pages.
 *
 *   <body data-pdp="product">  /store/p/:id  and  /p/:id   → js/product.js
 *   <body data-pdp="animal">   /animals/:slug                → js/animal.js
 *
 * The two pages used to carry the same 50-line inline script each. The id
 * comes from ?id= / ?slug= (local preview) or the last path segment
 * (production rewrites).
 */
import { cartManager } from "/js/cartManager.js";           // the bag exists before the header paints its badge
import "/js/sustainabilityAlert.js";                          // window.showSustainabilityAlert for the fit picker
import { setupModalCloseHandlers, openModal } from "/js/kaayko_ui.js";

void cartManager;

const kind = document.body.dataset.pdp === "animal" ? "animal" : "product";
const params = new URLSearchParams(location.search);
let id = params.get(kind === "animal" ? "slug" : "id") || "";
if (!id) {
  const segments = location.pathname.split("/").filter(Boolean);
  const last = segments[segments.length - 1] || "";
  id = last === kind ? "" : decodeURIComponent(last);
}

setupModalCloseHandlers();

if (kind === "animal") {
  const { animalPageInit } = await import("/js/animal.js");
  animalPageInit(id, { openModal });
} else {
  const { productPageInit, productPreviewInit } = await import("/js/product.js");
  let framed = false;
  try { framed = params.get("preview") === "1" && parent !== window && parent.location.origin === location.origin; } catch (_) { /* someone else's frame */ }
  if (framed) productPreviewInit(); else productPageInit(id, { openModal });
}
