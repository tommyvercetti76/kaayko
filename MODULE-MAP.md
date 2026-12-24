# Module Map — Kaayko

**How to use:** When given a task, identify the module, then read only the files listed for that module.
**Cross-project:** CoolSchools module map → `/Users/Rohan/coolschools-web/MODULE-MAP.md`

---

## Infrastructure

| Thing | Value |
|-------|-------|
| Frontend | Static HTML + vanilla JS (`kaayko/src/`) |
| React app | Vite + React (`kaayko/kutz/src/`) — Kutz only |
| Backend | Firebase Cloud Functions — Express.js (`kaayko-api/functions/api/`) |
| Hosting | Firebase Hosting — `/api/**`, `/l/**`, `/resolve`, `/health` → Cloud Function `api`; `/a/**` and `/login` → KORTEX tenant shell |
| Database | Firestore |
| Auth | Firebase Auth (Google OAuth, email/password) |
| Storage | Firebase Cloud Storage |

**Key shared files:**
- `kaayko/src/js/prod-config.js` — `KAAYKO_API_BASE`, the ONE API base every page reads (via `KaaykoUtil.apiBase()`)
- `kaayko/src/js/services/apiClient.js` — Paddling Out forecast client (fetch wrapper with caching + fallback)
- `kaayko/src/js/services/storeApi.js` — store client (timeouts; store rebuild 12 Sep 2026)
- `kaayko/src/kreator/js/kreator-api.js` — kreator portal client (HMAC session token)
- `kaayko/src/js/header.js` — shared header component (store/site pages; Paddling Out uses `PoHeader.js`)
- `kaayko-api/functions/api/index.js` — Express app root
- `kaayko/firebase.json` — hosting rewrites (all `/api/**` → function)

(`kaayko_apiClient.js`, `main.js` and `kaayko-main.js` were deleted in the store and P9 cleanups; there is one API base now, three clients by product.)

---

## ⚠️ Security Notes

**MEDIUM:**
1. Fitbit OAuth (`/api/kutz/fitbit/initiate` → `/callback`) — no CSRF state validation visible
2. `cameras` vs `Kameras` Firestore collection name inconsistency in karma module — verify actual Firestore name before querying
3. `short_links` (actual Firestore name in code) vs `smartlinks` (old docs) — always use `short_links`

**Notes on previously flagged items (resolved/non-issues):**
- `testRoutes.js` — gated by `FUNCTIONS_EMULATOR === 'true'` both at mount (`kreatorRoutes.js:53`) and inside each handler; not live in production
- Magic link expiry — already implemented in `kreatorService.js`; `expiresAt` is stored and checked on every validation
- `tooltip-test.html` — deleted
- `reset-environment.html` — deleted (removed in the Aug 2026 admin-console overhaul; previously only set visitor's own `localStorage`)

---

## Module: `core`
> Paddle forecast app + static marketing pages.

**Pages:**
| URL | File |
|-----|------|
| `/` | `kaayko/src/index.html` — the card (was `/card` until 22 Oct 2026). Old split landing archived at `/archive/home-2026` |
| `/paddlingout` | `kaayko/src/paddlingout.html` |
| `/about` | `kaayko/src/about.html` |
| `/stories` | `kaayko/src/stories.html` → `js/stories/library.js` (the Library: "Paddling Out 2" open at Chapter III with sealed chapters listed, "Paddling Out 1" sealed with its eight lakes; no prose that is not his) |
| `/stories/never-give-up` | `kaayko/src/stories/never-give-up.html` → `js/stories/story.js` (Scroll/Book reader) |
| `/testimonials` | `kaayko/src/testimonials.html` |
| `/privacy` | `kaayko/src/privacy.html` |
| `/valentine` | `kaayko/src/valentine.html` (seasonal campaign) |
| `/redirect` | `kaayko/src/redirect.html` (spinner UI for smart link flow) |
| `/404` | `kaayko/src/404.html` |

**Kaayko Stories (static, no API):**
- `kaayko/src/css/stories.css` + `css/stories-fonts.css` — the Album design (tokens measured to 7:1 in both themes); fonts self-hosted in `src/fonts/stories/` (OFL)
- `kaayko/src/js/stories/story.js` — the reader: Scroll layout, or Book (the same article paginated by CSS columns), switching keeps the reader's place. Page turns are a paper fold: the sheet folds on the perpendicular bisector of its corner's rest point and the pointer (or an arc for taps/keys), the part past the fold is reflected to show the sheet's back; four page copies are laid out once per layout (`.turn-layer`, hidden) and a turn only changes their clip-path/transform. Page turns: four pooled copies of the article (left, beneath, front, back), their photos eager and decoded synchronously; the sheet bends over a cylinder along the fold (a gap of 0.57R shows the page beneath, shaded silhouette, lit crown); drags follow the finger, releases and taps run on gravity + air drag + a light hand; the copies stay two frames after a landing so the real page has painted. The old `/reads` paths 301 to `/stories` (firebase.json). Also: highlights (text spans per block, kept in localStorage `stories:hl:<slug>`, painted as `mark.hl` before the book copies are made, listed in the Contents menu), and the compass (each part names its place via `data-geo`; the needle points from the compass to it on the chart; it lives in the pager in Book and bottom-left in Scroll). Phone pages run taller (1.85:1), menus open as a sheet under the bar on narrow screens, a page is taken by its edge or margin so text can be selected. The pager has no page buttons or counter: an instrument strip holds the compass, the place, a measured fact (coordinates; distance and bearing from the previous part, haversine) and the scrub; in Scroll the same instrument is a pill bottom-left on wide screens and a bottom strip on phones. Video: YouTube's iframe is readied under the still when its page is in front (enablejsapi, origin); the still is pointer-events:none except shields over YouTube's links, so one tap lands on the player; the iframe API's infoDelivery state 1 fades the still. No theatre: fixed positioning inside the book's multicol column breaks. Photos are frameless and full-width; the highlighter is a Display option (off by default).
- `kaayko/src/js/stories/ripples.js` — still ripple lines traced from a lake's real shoreline (`src/stories/lakes/<lake>.json`, USGS NHD), via a distance transform The lake file also carries its bbox, places, state line and graticule; ripples.js sets them as `#chart` labels at their true positions (labels under the page's text step aside on scroll) and writes `--km` for the chart key's scale bar.
- `kaayko/src/js/stories/library.js` — the /stories Library (theme, preferred layout applied to every chapter link, ripples)
- Chapters: `<h2 class="chapter" id="ch-N">` in the story; the story's Contents menu and the Library's table of contents link to them. In Book layout each chapter opens a fresh page
- Video: a still until played, then the YouTube privacy-mode player in the same frame (`www.youtube-nocookie.com`, allowed in the hosting CSP frame-src)

**JS files (paddlingout):**
- `kaayko/src/js/pages/po-list.js` + `src/css/po-list.css` — the list page since 30 Oct 2026 (HUD cards: verdict chip from the half-point rating, best 3-hour daylight window today/tomorrow at the lake's clock, single-day heat strip; tap opens photos + hour readout + one link to `forecast?id=…#heatmapContainer`; search, sort, region/water chips, dead ends hand off to map search or Add). Two requests: `/paddlingOut`, then `/fastForecast/list`
- `kaayko/src/js/paddlingout.js` — the OLD list controller; no page loads it since 30 Oct 2026 (kept only for `tests/paddlingoutListCache.test.mjs`)
- `kaayko/src/js/pages/search.js` — Search controller: one `state`, one `render()`; map is the input (tap / type / locate)
- `kaayko/src/js/util.js` — `KaaykoUtil`: escapeHtml, debounce, haversineKm, num, fetchJson, apiBase (the ONLY copies)
- `kaayko/src/js/services/geo.js` — `KaaykoGeo`: forward / suggest / reverse geocode via the API proxies, memoised, abortable
- `kaayko/src/js/components/PinPicker.js` — `PinPicker`: the ONE Leaflet wrapper (tap-to-pick, draggable pin, result pins) — used by Search and Add-a-lake
- `kaayko/src/js/components/PaddleCard.js` — `PaddleCard.create(spot, {variant: minimal|full|row})` — every lake on screen, search results included
- `kaayko/src/js/components/PoHeader.js` — the one page header
- `kaayko/src/css/tokens.css` — the only token sheet; `css/po-system.css` — chamfers + field styles (po-tokens.css was folded into these); `css/search.css` — search layout (map panel pinned only on screens ≥700 px tall)
- `kaayko/src/js/pages/search.js` — Find tab; `js/pages/addlake.js` + `css/addlake.css` — Add a lake + Suggest an edit
- `kaayko/src/paddlingout/scouts.html` + `scouts/rules.html` + `css/scouts.css` + `js/pages/scouts.js` — /paddlingout/scouts: Kaayko Scouts (29 Oct 2026; was Mapmakers, `/paddlingout/mapmakers` 301s here). Static, ~140 words, no API call (the live count and countdown were cut 30 Oct 2026); one photo in `assets/scouts/`; the rules on their own page. Internal names (`mapmaker_*` collections, `services/mapmakers.js`, `/admin/mapmakers/*` routes, kaay.link/m) stay as they were
- `kaayko/src/js/services/apiClient.js` — fetch wrapper with fallback generation + caching
- `kaayko/src/js/components/RatingHero.js` — paddle score display
- `kaayko/src/js/components/SafetyWarnings.js` — safety alerts
- `kaayko/src/js/advancedModal.js` — spot detail modal

**APIs used:**
```
GET  /api/paddlingOut                          → all PUBLIC paddle spots + cached scores (+ `addedByName` on a community lake) (no `tags`: removed 13 Oct 2026, schema in kaayko-api `spotSchema.js`)
GET  /api/paddlingOut/{id}                    → single spot detail (404 if hidden); `addedBy` {name, lakes} on a community lake (null on curated) — Kaayko Scouts, contributors.js
GET  /api/paddlingOut/geocode?q=              → cached Nominatim forward proxy
GET  /api/paddlingOut/reverse-geocode?lat=&lng= → cached Nominatim reverse → {city,region,country,water}
GET  /api/paddlingOut/locate?lat=&lng=        → water near the pin (USGS NHD, ranked by distance to shore; inside/edgeM) + place (Census TIGERweb: town, county, state); OSM/HydroLAKES outside the US (spotLocate.js)
POST /api/paddlingOut/submitEntry             → community spot (multipart, 1–5 photos, EXIF stripped, honeypot `website`); place derived server-side from the pin; returns a one-time detailsToken
POST /api/paddlingOut/submissions/{id}/details → JSON {token, note, parkingAvl, restroomsAvl, email, creditName, mapmakerOptIn} after submit; 24 h, pending only (communityEdits.js). creditName = "Added by" (2–40 chars, never "Kaayko"); mapmakerOptIn needs an email
POST /api/paddlingOut/spots/{id}/suggest      → suggested edit to a live spot (multipart, 0–5 photos) → paddling_lake_submissions kind:'edit'; photos wait in images/paddling_out_pending/
--- platform admin only (requireAuth + requireAdmin + requirePlatformAdmin; the X-Admin-Key way in was removed 3 Oct 2026) ---
GET  /api/paddlingOut/admin/submissions       → review queue, new lakes and edits (+ possibleDuplicateOf, place/water sources; edits carry proposed + live)
POST /api/paddlingOut/admin/submissions/{id}/validate → new: publish; refuses an incomplete spot (spotSchema.publicSpotProblems); water type from pick/USGS/hint/name; warms score inline; body `creditName` (the review card's box) → spot `addedBy`, submission `contributorId` (HMAC of the normalised email) + links that person's earlier lakes. edit: body {fields:[…]} applies only those changes, copies ticked photos in under the spot's naming rule, audits
kaay.link/m, /m/<token>, /m/home, /m/pick/{id}[/piece/{productId}|/claim], /m/claimed, /m/lake/{id}/{action} → the finder's own page: sign in with email + Scout code (SC-…; MK-… codes from before the rename still read) or an emailed link; follow, opt in/out of picks, take name off, withdraw (in review) or ask to take down (live); choose a store piece and claim it at $0 via Stripe Checkout (api/kortex/mapmakerRouter.js + mapmakerPages.js → services/mapmakers.js, services/mapmakerPicks.js)
POST /api/paddlingOut/spots/{id}/reports → a report from a paddler (multipart: kind, type, seenOn, note?, creditName?, email?, 1 photo, token for a spot still in review) → spot_reports; GET same path → approved reports from the last year + the vocabulary (components/SpotReports.js on the spot page and at the end of Add a spot)
GET /api/paddlingOut/admin/reports?status= · POST /api/paddlingOut/admin/reports/{id}/approve|reject → Kortex → Submissions → Reports (platform admin)
POST /api/paddlingOut/admin/mapmakers/send-link {submissionId} → Kortex "Send their link" (platform admin)
POST /api/paddlingOut/admin/mapmakers/takedown {submissionId, decision: remove|keep, note} → Kortex "Take it down" / "Keep it" on a finder's take-down request; the finder is emailed either way (platform admin)
POST /api/admin/orders/cancel on a pick's $0 order (parentOrderId cs_…) → withdraws the pick (no refund to make; finder emailed)
GET|POST /api/paddlingOut/admin/mapmakers/picks[/{id}/resend|release|revoke] → Kortex → Submissions: Pick, and the Picks tab (platform admin). The monthly picks ended 6 Nov 2026: Approve now mints a one-use 20% store code (`services/scoutRewards.js` → `arcade_rewards/SCOUT-…`) for any approved spot with an email, sent in the live mail; the picks routes only serve picks made before then
POST /api/paddlingOut/admin/submissions/{id}/reject   → new: hide + delete every prefixed photo; edit: live spot untouched, pending photos deleted; body {rejectionReason}
GET  /api/paddlingOut/admin/spots[/{id}]      → whole catalogue incl. hidden, with isPublic/photos/hasCachedScore
PATCH /api/paddlingOut/admin/spots/{id}       → edit whitelisted fields, archived (publish toggle); live spots must stay complete; audit → paddling_spot_audit
GET  /api/paddlingOut/admin/fact-proposals?status= → Kortex → Facts: official-feed (NPS) changes awaiting review → spot_fact_proposals, spot_fact_runs
GET  /api/paddlingOut/admin/accuracy        → Kortex → Accuracy: forecast_verification_summary/latest (daily job forecastVerification, NWS stations in data/verification-stations.json as the yardstick only)
POST /api/paddlingOut/admin/fact-proposals/{id}/approve|reject → approve writes through spotFacts gate (body {as:'closure'} only for NPS "Park Closure"); daily job spotSourcesRefresh fills the queue
POST /api/paddlingOut/admin/spots/{id}/images (multipart) / DELETE …/images?path=  → photo add/remove (ownership-checked)
POST /api/paddlingOut/admin/spots/{id}/warm-score → recompute cached score now
GET  /api/paddleScore?location={lat},{lon}    → ML score for custom location
GET  /api/fastForecast?lat=&lng=              → cached weather (free); location.timeZone = the lake's IANA zone (contract: src/js/contracts/paddling.js); `&view=list` = compact hours (~25 KB not ~110 KB)
GET  /api/fastForecast/list?spotIds=a,b,…      → {spots: {id: list view}} for ≤40 known spots in ONE request (the list page; one call per lake hit the 120/10 min limit)
GET  /api/forecast?location=...               → premium on-demand weather
GET  /api/nearbyWater?lat=&lon=               → find nearby lakes/rivers
GET  /api/valentine                            → valentine campaign data
GET  /api/health                               → API health check
GET  /api/docs                                 → API spec (spec.yaml / spec.json)
```

**API files (all under `kaayko-api/functions/api/weather/`):**
- `kaayko-api/functions/api/weather/paddlingout.js` — paddle spots route
- `kaayko-api/functions/api/weather/spotLocate.js` — /locate: USGS water + Census place for a pin (also used by submit and edits)
- `kaayko-api/functions/api/weather/communityEdits.js` — details-after-submit + suggest-an-edit + approve/reject of edits
- `kaayko-api/functions/api/weather/nominatim.js` — the one Nominatim queue (≤1 req/s) for geocode, reverse-geocode and locate
- `kaayko-api/functions/api/weather/paddleScore.js` — ML scoring model
- `kaayko-api/functions/api/weather/fastForecast.js` — cached weather
- `kaayko-api/functions/api/weather/forecast.js` — premium on-demand
- `kaayko-api/functions/api/weather/nearbyWater.js` — nearby water search
- `kaayko-api/functions/api/core/` — health check, docs endpoints

**Firestore collections:** `paddlingSpots`, `paddling_lake_submissions` (review record per community spot AND per suggested edit — `kind: 'new'|'edit'`; edits are `edit-<hex>` with `spotId` = the spot they would change), `paddling_lake_submission_keys` (7-day dedupe), `lake_submission_rate_limits`, `paddle_score_cache`, `paddling_spot_audit` (append-only admin edit log), Mapmakers: `contributors` (one per finder: email + Mapmaker code hash), `mapmaker_links` (sign-in link hashes, 14 days), `mapmaker_picks`, `mapmaker_pick_counts`, `mapmaker_address_claims`, `mapmaker_audit` (kaayko-api CLAUDE.md has the fields), `spot_reports` (reports from paddlers: wildlife, hazards, access, with the day seen), `forecast_cache`, `current_conditions_cache`, `public_paddle_ratings`, `rate_limits`
**Admin UI:** Kortex SPA → Submissions (`src/admin/views/submissions/`) and Spots (`src/admin/views/spots/`, shared editor `spot-editor.js`)
**External services:** Open-Meteo API (free, no auth), Marine API
**Auth required:** No

---

## Module: `store`
> E-commerce: product catalog, voting, cart, Stripe checkout. Two hosting sites serve the same files: kaayko.com (`/store/...`) and kaay.store (`/`, `/p/:id`, `/about`, `/privacy`).

**Pages → page module:**
| URL | File | Module |
|-----|------|--------|
| `/store` (kaay.store `/`) | `kaayko/src/store.html` | `js/pages/store.js` |
| `/store/p/:id` (kaay.store `/p/:id`) | `kaayko/src/product.html` (`data-pdp="product"`), served by the `api` function with the product's own `<head>` (`kaayko-api/functions/api/products/productPage.js`, 9 Nov 2026) | `js/pages/pdp.js` → `js/product.js` |
| `/animals/:slug` | `kaayko/src/animal.html` (`data-pdp="animal"`) | `js/pages/pdp.js` → `js/animal.js` → `location.replace('/store/p/<id>')` — forwards only, nothing rendered |
| `/cart` | `kaayko/src/cart.html` | `js/pages/cart.js` |
| `/order-success` | `kaayko/src/order-success.html` | `js/pages/order-success.js` |
| `/store/about` (kaay.store `/about`) | `kaayko/src/store-about.html` | inline (5 lines) → `js/store-about.js` |
| `/store/privacy` (kaay.store `/privacy`) | `kaayko/src/store-privacy.html` | — |
| `/shipping`, `/fly` | `kaayko/src/shipping.html` | `js/pages/shipping.js` |
| `/` (was `/card`; 301 since 22 Oct 2026) | `kaayko/src/index.html` | `js/pages/card.js` |
| `/testimonials` | `kaayko/src/testimonials.html` | `js/testimonials.js` |

Every store page loads, in this order: `js/prod-config.js` (the API base, in `<head>`), `css/tokens.css` before any other stylesheet, then classic `js/header.js` (theme toggle, cart badge) and ONE page module. `scripts/check-store-pages.js` enforces ≤ 30 inline JS lines per page.

**One source per concern (12 Sep 2026):**
- `kaayko/src/js/util.js` + `js/kit.js` — `esc`, `debounce`, `fetchJson`, `apiBase`, footer year (classic global · ES-module face)
- `kaayko/src/js/services/storeApi.js` — every store API call, timeouts, `ApiError`; `request()` for the checkout's status branching
- `kaayko/src/js/priceMap.js` — integer cents; `priceCents(product)` = `actualPrice` or null (the tier symbol is gone since 13 Sep 2026); `money(cents)`
- `kaayko/src/js/productTypes.js` — the storefront's view of the type registry the API sends with `GET /products` (`productTypes`): labels, order, the "Coming soon" line. Server table: `kaayko-api/functions/config/productTypes.js` (prices, sizes, tax codes, status) — read by pricing, the public/admin/kreator product routes and `scripts/store_uploader` (fetched from `GET /products/types`)
- `kaayko/src/js/cartManager.js` — the bag (`priceCents`, max 2 products, `kaayko:cartchange` event, `window.cartManager` for classic scripts)
- `kaayko/src/js/components/Toast.js` + `css/toast.css` — the one notice
- `kaayko/src/js/header.js` — theme toggle, cart badge, home link
- `kaayko/src/js/kaayko_ui.js` — the grid (a staggered wall: per-type tile shapes, `stagger()` row spans) under a picture shelf of kinds (`buildShelf()`), ONE browse state (sort · type · search · themes · tags; folded haystack per card, word-prefix search, `?q=`/`?type=`), image modal, the private heart; `js/fitPicker.js` — THE size/fit picker; `js/kaaykoFilterModal.js` — the Refine dialog (theme + tags) driving that same state
- `kaayko/src/order-status.html` → `js/pages/order-status.js` — `/order/:number?t=…` on both hosts; `order-success.html` → `js/pages/order-success.js` asks `/orders/lookup` for the number
- `kaayko/src/js/product.js`, `js/animal.js`, `js/store-about.js`, `js/store-satire.js` — PDP renderers and copy
- `kaayko/src/js/inspect/inspect3d.js` — the PDP's 3D frame for mugs and magnets (three.js r165, vendored `js/vendor/three/`); which products have one is `js/inspect/index.json`, written with the textures by `scripts/store_uploader/inspect_textures.py`. No API, no Firestore
- `kaayko/src/js/services/promo.js` — promo codes (a maker's `?promo=` link, the cart's code field): `GET /promo/{code}`, held under `kaayko.promo`. The store has NO games (all deleted 24 Oct 2026). Kaayko Shipping (`/fly`, `/shipping` on kaayko.com only, unlinked, noindex) is `js/pages/shipping.js` → `js/shipping/{game,board}.js`
- `kaayko/src/js/storeAccess.js`, `js/secretStore.js` — invite gate (classic)
- Deleted: `kaayko_apiClient.js`, `kaayko-main.js`, `about-dynamic.js`

**APIs used:**
```
# Catalogue
GET  /products                         → { products: [...] }
GET  /products/{id}                    → { product }
POST /products/{id}/vote               → body: { voteChange: 1 | -1 }
GET  /animals/{slug}                   → { animal, products }

# Checkout (browser origin must be first-party or a Firebase preview channel — config/origins.js)
POST /createPaymentIntent              → { checkoutSession, promoCode, items:[{productId,size,gender,quantity}] }  (discounts: api/checkout/discounts.js — promo or patron, whichever helps more; 2 orders/month/email)
POST /createPaymentIntent/tax          → { paymentIntentId, address }
POST /createPaymentIntent/updateEmail  → { paymentIntentId, email, phone }
POST /createPaymentIntent/webhook      → Stripe webhook (no auth, raw body)

# The customer's own order (no account; 13 Sep 2026)
GET  /orders/:number?t=<token>         → { order } — token minted at the webhook, carried only by the receipt link; wrong = 404
POST /orders/lookup                    → { paymentIntentId, clientSecret } → { orderNumber, statusPath } or { pending } (success page)
POST /admin/orders/refund              → platform admin; { parentOrderId, amountCents?, reason? } through Stripe
POST /admin/orders/cancel              → platform admin; full refund + every line cancelled, refuses shipped orders

# Promo codes
GET  /promo/{code}                     → { success, kind:'promo', valid, percent, scope:'store'|'cart', storeSlug, label, expired }  (404 NO_PROMO)
```

**Checks:** `cd kaayko && npm run check && npm test` (see `package.json`).

**API files:**
- `kaayko-api/functions/api/products.js`
- `kaayko-api/functions/api/checkout.js`

**Firestore collections:** `kaaykoproducts` (price = `actualPrice`; `productType` is a registry key; no `price` field), `product_audit`, `product_drafts` (unpublished edits, one per product per person's save; the server reads and writes it, rules deny everyone else), `orders`, `payment_intents` — every frozen line item and order doc carries `kreatorId` (null for house products), `productType`, `imgSrc` (the image the shopper saw) and `orderNumber` (`KAAY-nnnn`) since 13 Sep 2026; `payment_intents` also holds `statusToken` (server-only, the credential behind `/order/:number`); `counters/orders` is the order-number counter
**Firebase Storage:** `kaaykoStoreTShirtImages/{productID}/`
**External services:** Stripe
**Auth required:** No (browsing + checkout); admin order ops require auth

---

## Module: `kortex`
> Multi-tenant smart link manager, tenant alias router, campaign links, and admin portal.

Agent command (full file map, routes, collections, change patterns): `.claude/commands/kortex.md`
Product brief: `kaayko-api/functions/docs/KORTEX_PRODUCT_BRIEF.md`
Product brief (marketing feature inventory): `kaayko-api/functions/docs/KORTEX_PRODUCT_BRIEF.md`

**Pages:**
| URL | File |
|-----|------|
| `/kortex` | `kaayko/src/kortex.html` (marketing + login → redirects to `/admin/kortex`) |
| `/admin/kortex` | `kaayko/src/admin/kortex.html` (admin SPA shell — views below) |
| `/login` | `kaayko/src/tenant.html` |
| `/a/:code` | `kaayko/src/tenant.html` |
| `/a/:tenantSlug/admin` | `kaayko/src/tenant.html` |
| `/a/:tenantSlug/register` | `kaayko/src/tenant.html` |
| `/a/:tenantSlug/campaigns/:campaignSlug` | `kaayko/src/tenant.html` |
| `/admin/login` | `kaayko/src/admin/login.html` (→ /kortex; also 301 in `firebase.json`) |
| `/admin/tenant-registration` | `kaayko/src/admin/tenant-registration.html` |
| `/admin/kortex-backlog` | `kaayko/src/admin/kortex-backlog.html` |
| `/admin/views/roots` | `kaayko/src/admin/views/roots/index.html` |
| `/admin/views/roots/translations` | `kaayko/src/admin/views/roots/translations/index.html` |
| `/admin/views/roots-v2` | `kaayko/src/admin/views/roots-v2/index.html` |

**Admin SPA views** — `.js`/`.css` modules lazy-loaded into `/admin/kortex` by the hash router (`kaayko/src/admin/js/router.js`); NOT standalone pages (only the `roots*` dirs above have their own `index.html`):
| Hash route | View module |
|-----|------|
| `#/dashboard` | `kaayko/src/admin/views/dashboard/dashboard.js` |
| `#/create` | `kaayko/src/admin/views/create-link/create-link.js` |
| `#/links` | `kaayko/src/admin/views/all-links/all-links.js` |
| `#/links/:code` (link detail) | `kaayko/src/admin/views/link-detail/link-detail.js` |
| `#/campaigns` | `kaayko/src/admin/views/campaigns/campaigns.js` |
| `#/qrcodes` | `kaayko/src/admin/views/qr-codes/qr-codes.js` |
| `#/analytics` | `kaayko/src/admin/views/analytics/analytics.js` |
| `#/billing` | `kaayko/src/admin/views/billing/billing.js` |
| `#/tenant-onboarding` | `kaayko/src/admin/views/tenant-onboarding/tenant-onboarding.js` |

**APIs used:**
```
# KORTEX — canonical
GET    /api/kortex/health
GET    /api/kortex/tenants/resolve
GET    /api/kortex/tenants/:tenantSlug/bootstrap
GET    /api/kortex/links/:code/resolve
POST   /api/kortex/events
POST   /api/kortex/tenant-links
GET    /api/kortex/tenants/:tenantId/analytics
GET    /api/kortex/analytics/portfolio
GET    /api/kortex/links/:code/analytics
POST   /api/kortex/tenant-registration
POST   /api/kortex
GET    /api/kortex
GET    /api/kortex/:code
PUT    /api/kortex/:code
DELETE /api/kortex/:code
GET    /api/kortex/r/:code

# KORTEX compatibility
/api/smartlinks/* → same router as /api/kortex/*

# Campaigns
GET/POST/PUT/DELETE /api/campaigns...
GET    /:campaignSlug/:code                  → public campaign namespace resolver

# Public short links
GET    /l/:id                                → universal short link redirect

# Admin orders
GET  /api/admin/getOrder?id={id}
GET  /api/admin/listOrders
POST /api/admin/updateOrderStatus   body: { orderId, status, notes }

# Billing
GET/POST/PUT/DELETE /api/billing/subscriptions
```

**API files:**
- `kaayko-api/functions/api/kortex/smartLinks.js` — canonical KORTEX router
- `kaayko-api/functions/api/kortex/v2LinkIntents.js` — tenant aliases, destination types, event ledger, tenant bootstrap
- `kaayko-api/functions/api/kortex/smartLinkService.js` — short link CRUD and V2 field storage
- `kaayko-api/functions/api/kortex/redirectHandler.js` — device-aware and intent-aware redirect logic
- `kaayko-api/functions/api/kortex/clickTracking.js` — click event recording
- `kaayko-api/functions/api/kortex/channelAnalytics.js` — visits by where a link was posted (`src`/`campaign` tags): `GET /kortex/analytics/channels`, `GET /kortex/links/:code/channels`; console panel and "Copy link for…" in `src/admin/js/channels.js`
- `kaayko-api/functions/api/kortex/linkAnalytics.js` — per-link analytics drilldown (reads raw `click_events`)
- `kaayko-api/functions/api/kortex/portfolioAnalytics.js` — portfolio-wide analytics rollup
- `kaayko-api/functions/api/campaigns/*` — campaign management and public namespace resolver
- `kaayko-api/functions/api/kortex/deeplinkRoutes.js` — `/l/:id` and legacy universal link handling
- `kaayko-api/functions/api/admin/` — order management
- `kaayko-api/functions/api/billing/` — subscriptions

**Smart link data shape:**
```js
{
  code,
  publicCode,
  shortUrl,
  tenantId,
  campaignId,
  destinationType,
  requiresAuth,
  audience,
  source,
  intent,
  conversionGoal,
  destinations: { web, ios, android },
  metadata,
  utm,
  clickCount,
  enabled
}
```

**Firestore collections:**
- `short_links` — smart link definitions (⚠️ actual name in code; old docs say `smartlinks`)
- `tenants` — tenant configuration (slug, domains, plan, features)
- `campaigns` — campaign definitions
- `campaign_links` — campaign ↔ link associations
- `campaign_memberships` — campaign role-based access
- `link_analytics` — analytics events
- `click_events` — click records
- `link_answers` — one answer per person per code that asks (`{code}_{visitor}`): choice, guests, `name` when the code asks for names, `days`, `approved` (true let in · false waiting · null nothing gated it), `expiresAt` = 30 days after the code's end (TTL policy on)
- `link_answer_stats` — `{code}` → counts per answer, waiting, heads, heads per day, `rev`; what a page may show without reading every answer; moved in the answer's transaction
- `link_answer_nets` — `{code}_{network}` → answers and wrong invite codes from one network (12 answers; 5 wrong codes per 15 min)
- `retired_link_names` — a deleted link's name, held a year so it cannot be pointed at a stranger's page
- Invitations (14 Nov 2026): a link with `invite` is its own page at kaay.link/<name> (API `invitePage.js`; static files `src/i/`), answered through kaay.link/<name>/rsvp, hosted at kaay.link/<name>/host. Made on kaay.link (`js/kaaylink-invite.js`) or in the console's Create form ("This is an invitation")
- `install_events` — app install tracking
- `custom_events` — custom event logging
- `ctx_tokens` — attribution context tokens (legacy cookie/ctx resolution)
- `api_keys` — public developer API keys
- `security_alerts` — bot/abuse detection alerts
- `webhook_subscriptions` — webhook config
- `webhook_deliveries` — delivery log
- `pending_tenant_registrations` — tenant signup queue
- `kortex_events` — V2 event ledger for tenant links, registration, campaigns, and philanthropy
- `kortex_audit_logs` — who did what to which link/workspace (actor, before/after); written by `auditLog.recordAudit`
- `kortex_appeals` — review requests from held/blocked link owners (public `POST /kortex/appeals`)
- `kortex_abuse_reports` — public abuse reports (`POST /kortex/report`); two distinct reporters auto-hold a guest link
- `kortex_support_requests` — support queue with plan-aware targets (`POST /kortex/support`)
- `kortex_blocked_hosts`, `kortex_known_domains`, `kortex_safety_meta` — destination safety engine (manual blocklist, learned domains, feed snapshot metadata)
- `pending_emails` — outbound email queue / delivery log (`services/emailDelivery.js`)
- `admin_users` — admin profiles (shared with kreator module)
- `admin_audit_logs` — admin activity log
- `orders` — e-commerce orders
- `subscriptions` — billing

**External services:** None
**Auth required:** Admin ops: Firebase `admin` custom claim. Public API: `requireApiKey(['create:links'])`. Redirect + click: public.

---

## Module: `kreator`
> Independent sellers ("Kreators") on kaay.store — apply, get approved, list, sell.
> Rebuilt 26 Oct 2026 from an end-to-end run with fictional sellers on the emulators
> (`kaayko-api/emulator-seed/`). Flow: apply → owner alert email → **Kortex → Kreators**
> (approve + choose the shop address) → activation email → set password → sign in →
> list (waits for **listing review**) → live at `kaay.store/kreator/<handle>` and
> `kaay.link/<handle>` → sale email to the seller, Orders in the dashboard.
> Every approved piece also gets its own code, `kaay.link/<handle>/<piece>` (QR codes,
> 26 Oct 2026, `services/productLinks.js`): made on approval, 25 per shop unless raised,
> shown with scan counts under **QR codes** in the dashboard.
> **Lessons** (27 Oct 2026, `services/lessons.js`): a listing of type `lesson` (category
> `services`) sold in dated sessions with seats, in person or online. Booking closes 24 h
> before; full refund for a cancellation 48 h+ before (the owner refunds the line in
> Kortex); a teacher's "Cancel session" refunds every booking automatically. The meeting
> point / video link is private: emailed to buyers, never in the public API.

**Pages:**
| URL | File |
|-----|------|
| `/kreator` | `kaayko/src/kreator/index.html` |
| `/kreator/kreator-login` | `kaayko/src/kreator/kreator-login.html` (email + password, or Google) |
| `/kreator/apply` | `kaayko/src/kreator/apply.html` |
| `/kreator/check-status` | `kaayko/src/kreator/check-status.html` |
| `/kreator/onboarding` | `kaayko/src/kreator/onboarding.html` (the emailed activation link) |
| `/kreator/dashboard` | `kaayko/src/kreator/dashboard.html` (`#products`, `#qr`, `#orders`, … name the view) |
| `/kreator/add-product` | `kaayko/src/kreator/add-product.html` |
| `/kreator/forgot-password` | `kaayko/src/kreator/forgot-password.html` (Firebase Auth reset email) |
| `/kreator/admin` | removed 3 Oct 2026; 301 → `/kreator`. Review is **Kortex → Kreators** (`src/admin/views/kreators/`) |
| `kaay.store/kreator/<handle>` | a shop: `store.html` (kaay.store's catch-all); `/Kreator/<h>` 301s to lower case |
| `kaay.link/<handle>/<piece>` | a piece's QR code → `kaay.store/store/p/<id>` (`kaayLinkRouter.js`; stored as code `<handle>--<piece>`) |
| `kaay.link/<handle>` | the shop's short link (house-tenant Kortex link) + `kaay.link/qr/<handle>.png` |
| ~~`/kreator/apply-old-social`~~ | `kaayko/src/kreator/apply-old-social.html` (legacy) |
| ~~`/kreator/dashboard-old-influencer`~~ | `kaayko/src/kreator/dashboard-old-influencer.html` (legacy) |

**APIs used:**
```
# Public (rate: 5/hr/IP for apply, 10/min for status)
POST /api/kreators/apply                           → submit application (emails a receipt + the owner)
GET  /api/kreators/applications/{id}/status?email= → check application status
POST /api/kreators/auth/signin                     → Firebase email/password ID token → seller session (bound by uid)
POST /api/kreators/auth/google/signin              → Google ID token → seller session
GET  /api/kreators/health                          → says whether SESSION_SECRET is set
GET  /api/products/store/{handle}                  → a shop's public name/description/open

# Magic link onboarding (rate: 20/min)
POST /api/kreators/onboarding/verify              → verify activation link
POST /api/kreators/onboarding/complete            → set password, activate account

# Authenticated kreator (HMAC session)
GET  /api/kreators/me                             → profile incl. storeHandle/storeUrl/storeLink/storeQr
PUT  /api/kreators/me                             → name, phone, location, bio (bio → storeBio on listings)
DELETE /api/kreators/me                           → unlists everything, retires the shop link, deletes the sign-in
GET  /api/kreators/orders                         → their sold lines (money + piece, never buyer data)
GET  /api/kreators/qr-codes                       → shop code + one per approved piece, with scans (all time, 30 days) and opens
GET|POST|PUT|DELETE /api/kreators/products        → listings (multipart from req.rawBody; review on create/edit)
POST /api/kreators/auth/logout                    → revokes every session (sessionVersion)
POST /api/kreators/products/{id}/sessions/{sid}/cancel {reason?} → teacher cancels a lesson session: full refund + email per booking
POST /api/kreators/auth/google/connect {idToken}  → a Google sign-in at the seller's own email turns Google on
POST /api/kreators/auth/google/disconnect         → googleSignInOff: Google no longer opens the account

# Platform admin (Kortex → Kreators)
GET  /api/kreators/admin/applications?status=     → applications
PUT  /api/kreators/admin/applications/{id}/approve {handle} → creates seller, shop address, kaay.link, emails link
PUT  /api/kreators/admin/applications/{id}/reject  {reason} → emails the applicant
POST /api/kreators/admin/{uid}/resend-link
GET  /api/kreators/admin/list?status=active|pending_password
GET  /api/kreators/admin/listings?status=pending|approved
PUT  /api/kreators/admin/listings/{id}/review     {decision, note} → on the store / sent back (emails seller)
GET  /api/kreators/admin/store-address?name=|handle= → address + availability
POST /api/kreators/admin/{uid}/store-address      {handle} → give/finish a shop address (also makes waiting piece codes)
PUT  /api/kreators/admin/{uid}/qr-limit           {limit}  → product QR codes a shop may hold (default 25)
```

**API files:**
- `kaayko-api/functions/api/kreators/kreatorRoutes.js` — onboarding, sessions, profile, orders, admin
- `kaayko-api/functions/api/kreators/kreatorProductRoutes.js` — listings (one validator, the house editor's rules)
- `kaayko-api/functions/services/storeHandles.js` — shop addresses (registry, reserved words, kaay.link link)
- `kaayko-api/functions/services/productLinks.js` — a piece's own kaay.link + QR (make on approval, limit, retire, scans)
- `kaayko-api/functions/services/lessons.js` — lesson sessions: time zones, labels, what a seller may change, what is bookable
- `kaayko-api/functions/config/kreatorTerms.js` — the Kreator Seller Terms as numbers (15%, 37 days, 5 business days, US only, maker dispute reasons, `shipByMs`); the page is `kaayko/src/legal/kreator-terms.html`
- `kaayko-api/functions/services/kreatorRatings.js` + `api/kortex/ratingPage.js` — buyers rate Kreators at kaay.link/r/<token> (GET shows, POST records); rubric, summaries, standing, safety pause
- `kaayko-api/functions/services/kreatorEarnings.js` / `kreatorPayouts.js` — the earnings ledger and Stripe Connect Express statements/transfers; routes in `api/kreators/kreatorMoneyRoutes.js`
- `kaayko-api/functions/scheduled/kreatorOps.js` — hourly rating requests, daily maker ship watch, monthly payout statements
- `kaayko-api/functions/services/lessonBookings.js` — booked lines: `refundBookedLine` (full refund once — teacher cancel, or a payment that landed after its session was cancelled/moved/started) and `updateBookedDetails` (an approved change of where/how to join reaches everyone booked, by email)
- `kaayko-api/functions/services/listingPhotos.js` — listing photos wait in `kreator_pending/` (download-token URL only) until approved; unsold photos are deleted
- `kaayko-api/functions/api/kreators/testRoutes.js` — mounted only when the emulator runs Auth AND Firestore too

**Firestore collections:** `kreator_applications` (`teaching`, `termsVersion`, `city`/`state`, `links`), `kreators`, `kreator_earnings`, `kreator_payouts`, `kreator_ratings`, `rating_summaries`, `rating_tokens`, `store_handles` (`{handle}` → `{kreatorId, storeName, status: active|retired, linkCode}`; never released), `kaaykoproducts` (kreator listings carry `kreatorId`, `storeSlug` = handle, `reviewStatus`, `reviewHistory`, `storeBio`, `taxCode`, `qrCode`/`qrLink`/`qrImage`/`qrStatus`; a lesson also `lesson` {format, area, details (private), durationMin, timeZone} and `sessions` [{id, startsAt, seats, booked, cancelled}]), `kreators.qrLimit`, order lines' `lesson` + `seatBooked`/`seatReleased`/`seatStale`/`teacherCancelRefund`, `short_links` (`{handle}`, `metadata.kind: 'kreator_store'`; `{handle}--{piece}`, `metadata.kind: 'kreator_product'` — both kinds settable only by the Kreator code, `createShortLink(data, {kreatorLink: true})`), `click_events` (scans: `metadata.source == 'qr'`), `orders`/`payment_intents` lines (`kreatorId`, `storeSlug`, `storeName`, `discountShareCents`), `admin_audit_logs`
**External services:** Firebase Auth (password + Google), the `mail` queue
**Auth required:** Public: apply, check-status, shop pages. Activation link: onboarding. Seller session: dashboard, add-product. `requirePlatformAdmin`: /api/kreators/admin/*
**Production prerequisite:** the `SESSION_SECRET` secret (bound to `api` in `functions/index.js`)

---

## Module: `kutz`
> KaleKutz — Vite React nutrition tracker SPA.

**Pages / tabs:**
| URL | File |
|-----|------|
| `/kutz` | `kaayko/kutz/src/App.jsx` |
| Today tab | `kaayko/kutz/src/App.jsx` (inline `TodayView`) |
| Week tab | `kaayko/kutz/src/components/WeekView.jsx` |
| Trends tab | `kaayko/kutz/src/components/TrendsView.jsx` |
| Settings tab | `kaayko/kutz/src/components/SettingsView.jsx` |

**APIs used:**
```
# Food parsing & suggestions (Claude AI on backend)
POST /api/kutz/parseFoods              → text → macro breakdown
     body: { text, meal, date }
POST /api/kutz/parsePhoto              → image → food items (Vision API)
     body: { base64Image, date, meal }
GET  /api/kutz/searchFoods?q=query    → search Open Food Facts (CORS proxy)
POST /api/kutz/suggest                 → meal suggestions
     body: { dateKey, preferences, constraints }
POST /api/kutz/weeklyReport            → nutrition summary
     body: { startDate, endDate, format: 'json'|'pdf' }

# Fitbit integration
GET  /api/kutz/fitbit/initiate         → get OAuth URL
GET  /api/kutz/fitbit/callback         → OAuth callback
POST /api/kutz/fitbit/sync             → sync steps/calories
GET  /api/kutz/fitbit/status           → connection status
POST /api/kutz/fitbit/disconnect       → remove authorization
```

**Direct external (client-side):**
```
GET  https://world.openfoodfacts.org/api/v0/product/{barcode}.json  → barcode lookup
```

**API files:**
- `kaayko-api/functions/api/kutz.js`

**Firestore collections (all under `users/{uid}/`):**
```
kutzProfile/data         → BMR, targets, height/weight/age, activity level
kutzDays/{YYYY-MM-DD}   → daily totals, locked state, Fitbit sync
  └─ foods/{id}          → individual food entries per day
kutzFrequentFoods/{key}  → quick-add frequent foods
kutzWeightLog/{date}     → weight entries
kutzRecipes/{id}         → user recipes with macros
kutzProductDB/{key}      → custom product/brand overrides
kutzDays/{date}/exercises/{id}  → exercise log
```

**External services:** Claude API (Anthropic), Open Food Facts, Fitbit API
**Auth required:** Yes — Firebase token (Google OAuth or email/password)

---

## Module: `karma`
> Community/school programs — photography and media education.

**Pages:**
| URL | File |
|-----|------|
| `/karma` | 301 → https://kaay.school (karma.html removed) |
| `/karma/kameras/**` | `kaayko/src/karma/kameras/index.html` |
| `/karma/mp3/**` | `kaayko/src/karma/mp3/index.html` |
| `/karma/schools/somalwar/**` | → Cloud Run `cool-schools` service (no local file) |

**APIs used:**
```
GET  /api/cameras                      → camera list with specs
GET  /api/cameras/{id}                → camera detail
GET  /api/lenses                       → lens list
GET  /api/lenses/{id}                 → lens detail
GET  /api/presets                      → photography presets
GET  /api/presets/{id}                → preset detail
GET  /api/presets/smart               → smart preset recommendations (EV calc)
POST /api/presets                      → create preset (auth required)
```

**API files:**
- `kaayko-api/functions/api/cameras.js`
- `kaayko-api/functions/api/lenses.js`
- `kaayko-api/functions/api/presets.js`

**Firestore collections:** `cameras` (⚠️ may be `Kameras` — casing inconsistency in code), `lenses`, `presets`
**External services:** None
**Auth required:** No (read); Firebase token (create presets)

---

## Firestore Collections Quick Reference

| Collection | Module | Description |
|------------|--------|-------------|
| `kaaykoproducts` | store | Product catalog |
| `product_votes` | store | One doc per visitor love: `{HMAC(VOTE_PEPPER, product|visitor)}` → `{productId, ipKey, createdAt}`. Written only by `api/products/votes.js` in a transaction with `kaaykoproducts.votes` (24 Oct 2026) |
| `product_vote_ips` | store | Distinct visitors per network per product (cap 5; IPv6 by /64), keyed by HMAC — never an IP |
| `orders` | store, kortex | Checkout orders |
| `payment_intents` | store | Stripe payment intents |
| `paddlingSpots` | core | Paddle forecast spots. Enrichment fields (v2.1+): `waterType` (lake\|river\|ramp), `cellCoverage` (FCC BDC-derived, null until computed), `localTips[]` (editorial), `hydrology` (river gauge, Phase 6) — seeded via `kaayko-api/functions/scripts/seed-spot-enrichment.js` from `data/spot-enrichment.json`, never community-supplied |
| `forecast_cache` | core | Cached weather data (TTL-based) |
| `current_conditions_cache` | core | Cached current conditions |
| `short_links` | kortex | Smart link definitions (code uses `short_links`, NOT `smartlinks`) |
| `tenants` | kortex | Tenant configuration |
| `campaigns` | kortex | Campaign definitions |
| `campaign_links` | kortex | Campaign ↔ link associations |
| `campaign_memberships` | kortex | Campaign role-based access |
| `ctx_tokens` | kortex | Attribution context tokens |
| `api_keys` | kortex | Public developer API keys |
| `security_alerts` | kortex | Bot/abuse detection alerts |
| `link_analytics` | kortex | Analytics events |
| `click_events` | kortex | Click records |
| `link_answers` | kortex | Answers to a code's question (RSVP), one per person; a name when the code asks for one; deleted 30 days after the code ends |
| `link_answer_stats` | kortex | Totals per code (counts, waiting, heads, per day) |
| `link_answer_nets` | kortex | Per-network answer and wrong-code counts per code |
| `retired_link_names` | kortex | Names of deleted links, held a year |
| `kortex_rollups` | kortex | Counts-only daily totals per link (outlive the 30-day event TTL; paid history reads them). `bySource` = visits per channel + campaign tag, read by `channelAnalytics.js` |
| `kortex_status` | kortex | `probe`: what the 15-minute redirect probe saw; read by GET /kortex/guest/status |
| `install_events` | kortex | App install tracking |
| `custom_events` | kortex | Custom event logging |
| `webhook_subscriptions` | kortex | Webhook config |
| `webhook_deliveries` | kortex | Delivery log |
| `pending_tenant_registrations` | kortex | Tenant signup queue |
| `subscriptions` | kortex | Kortex billing |
| `kreatorApplications` | kreator | Pending applications |
| `kreators` | kreator | Active creators |
| `kreatorProducts` | kreator | Creator-submitted products |
| `admin_users` | kortex, kreator | Admin profiles (shared) |
| `admin_audit_logs` | kortex, kreator | Admin activity log (shared) |
| `users/{uid}/kutz*` | kutz | All nutrition data (`kutzProfile`, `kutzDays` — a locked day accepts only the unlock flag per write) |
| `users/{uid}/kutzPrivate/fitbit` | kutz | Fitbit OAuth tokens. Server-only: `firestore.rules` denies every client read/write; the API reads/writes with the Admin SDK. Added 13 Sep 2026 (tokens used to sit in the client-readable `kutzProfile/fitbit`; legacy docs migrate on first use) |
| `cameras` | karma | Camera reference (⚠️ may be `Kameras`) |
| `lenses` | karma | Lens reference |
| `presets` | karma | Photography presets |

---

## Environment Variables Quick Reference

```bash
# Firebase (client)
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET

# External APIs (server/functions)
ANTHROPIC_API_KEY        # Claude — food parsing, meal suggestions (kutz)
STRIPE_SECRET_KEY        # Stripe payments (store)
STRIPE_WEBHOOK_SECRET    # Stripe webhook verification (store)
FITBIT_CLIENT_ID         # Fitbit OAuth (kutz)
FITBIT_CLIENT_SECRET     # Fitbit OAuth (kutz)
```
