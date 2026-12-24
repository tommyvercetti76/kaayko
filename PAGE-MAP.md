# Page Map

Cross-project reference: every URL → its source file.
**For APIs + module groupings → read `MODULE-MAP.md` in this directory.**
Agents: identify the page here, then look up the module in MODULE-MAP.md for full context.

---

## CoolSchools — 32 Pages

**Project root:** `/Users/Rohan/coolschools-web/src/app/`
**Stack:** Next.js App Router, `[locale]` dynamic segment + `(standalone)` route group

### Standalone (4 — no locale prefix)

| URL | File |
|-----|------|
| `/` | `(standalone)/page.tsx` |
| `/onboarding` | `(standalone)/onboarding/page.tsx` |
| `/qa-dashboard` | `(standalone)/qa-dashboard/page.tsx` |
| `/spatial-showcase` | `(standalone)/spatial-showcase/page.tsx` |

### Core (5 — pattern `/:locale/...`)

| URL | File |
|-----|------|
| `/:locale` | `[locale]/page.tsx` |
| `/:locale/about` | `[locale]/about/page.tsx` |
| `/:locale/academics` | `[locale]/academics/page.tsx` |
| `/:locale/achievements` | `[locale]/achievements/page.tsx` |
| `/:locale/sports` | `[locale]/sports/page.tsx` |

### Special Programs (6)

| URL | File |
|-----|------|
| `/:locale/centenary` | `[locale]/centenary/page.tsx` |
| `/:locale/atl` | `[locale]/atl/page.tsx` |
| `/:locale/ncc` | `[locale]/ncc/page.tsx` |
| `/:locale/nasa` | `[locale]/nasa/page.tsx` |
| `/:locale/panache` | `[locale]/panache/page.tsx` |
| `/:locale/nurturing` | `[locale]/nurturing/page.tsx` |

### Branches (1 dynamic)

| URL | File |
|-----|------|
| `/:locale/branches/:slug` | `[locale]/branches/[slug]/page.tsx` |

### Alumni Portal (7)

| URL | File |
|-----|------|
| `/:locale/alumni` | `[locale]/alumni/page.tsx` |
| `/:locale/alumni/login` | `[locale]/alumni/login/page.tsx` |
| `/:locale/alumni/register` | `[locale]/alumni/register/page.tsx` |
| `/:locale/alumni/dashboard` | `[locale]/alumni/dashboard/page.tsx` |
| `/:locale/alumni/directory` | `[locale]/alumni/directory/page.tsx` |
| `/:locale/alumni/directory/:slug` | `[locale]/alumni/directory/[slug]/page.tsx` |
| `/:locale/admin/alumni` | `[locale]/admin/alumni/page.tsx` |

### Donations (3)

| URL | File |
|-----|------|
| `/:locale/alumni/donate` | `[locale]/alumni/donate/page.tsx` |
| `/:locale/alumni/donate/:need` | `[locale]/alumni/donate/[need]/page.tsx` |
| `/:locale/alumni/donate/item/:slug` | `[locale]/alumni/donate/item/[slug]/page.tsx` |

### ROOTS Assessment (6)

| URL | File |
|-----|------|
| `/:locale/roots/parent-assessment` | `[locale]/roots/parent-assessment/page.tsx` |
| `/:locale/roots/parent-assessment/:sessionId` | `[locale]/roots/parent-assessment/[sessionId]/page.tsx` |
| `/:locale/roots/parent-assessment/:sessionId/results` | `[locale]/roots/parent-assessment/[sessionId]/results/page.tsx` |
| `/:locale/roots/teacher-assessment` | `[locale]/roots/teacher-assessment/page.tsx` |
| `/:locale/roots/teacher-assessment/:sessionId` | `[locale]/roots/teacher-assessment/[sessionId]/page.tsx` |
| `/:locale/roots/teacher-assessment/:sessionId/results` | `[locale]/roots/teacher-assessment/[sessionId]/results/page.tsx` |

---

## Kaayko — ~40 Pages

**Project root:** `/Users/Rohan/Kaayko_v6/kaayko/src/`
**Stack:** Static HTML + Firebase Hosting + Vite React SPA (Kutz)

### Main Site (11)

| URL | File |
|-----|------|
| `/` | `src/index.html` → `js/pages/card.js` — the card (it was `/card` until 22 Oct 2026; `/card` and `/card.html` now 301 to `/`, and on kaay.store to `https://kaayko.com/`). `window.KaaykoCard.start()/stop()`; card modules carry `?v=` stamps, re-run `npm run stamp` when they change |
| `/archive/home-2026` | `src/archive/home-2026.html` → `js/pages/home-entrance.js` + `js/pages/index.js` — the split landing that was `/` until 22 Oct 2026, kept unlinked and `noindex` (not served on kaay.store) |
| `/paddlingout` | `src/paddlingout.html` — the photo-card grid (`js/paddlingout.js` + `PaddleCard` + `css/paddlingout.css` + the first-launch tour), the default again since 3 Nov 2026. Sends a visitor whose `kaayko_po_view` pref is `hud` to `/paddlingout/list` before paint; `?view=grid` is the way back. `/paddlingout/grid` 301s here |
| `/paddlingout/list` | `src/paddlingout/list.html` + `src/js/pages/po-list.js` + `src/css/po-list.css` — the HUD list (one line a spot, 30 Oct 2026; was `/paddlingout` until 3 Nov), noindex, canonical `/paddlingout`. Switch: the grid header's List action (PoHeader `data-view-switch`), the list's Grid link, Settings → Layout |
| `/paddlingout/forecast?id=` | `src/paddlingout/forecast.html` → `js/pages/forecast.js` (all page logic; lake-local time from `js/services/spotTime.js`; API shapes in `js/contracts/paddling.js`). The Spot card's first row is "Added by" on a community lake (`creditRow`). On phones `placeOutlook()` puts the hours straight under the readings |
| `/paddlingout/scouts` | `src/paddlingout/scouts.html` — Kaayko Scouts (renamed from Mapmakers 29 Oct 2026; `/paddlingout/mapmakers` 301s here, `#rules` goes on to the rules page). Cut 30 Oct 2026 to ~140 words for every paddler, no one market named: what it is + Add a spot, the safety line, what we look for, the monthly thank-you. `js/pages/scouts.js` only runs the dock |
| `/paddlingout/scouts/rules` | `src/paddlingout/scouts/rules.html` — the Kaayko Scouts rules (10 sections, static; Terms/Returns/Shipping/Kortex terms link here) |
| `/about` | `src/about.html` |
| `/store` (kaay.store `/`) | `src/store.html` → `js/pages/store.js` |
| `/cart` | `src/cart.html` → `js/pages/cart.js` |
| `/privacy` | `src/privacy.html` |
| `/stories` | `src/stories.html` → `js/stories/library.js` (the Library: each volume with cover, details and a clickable table of contents) |
| `/stories/never-give-up` | `src/stories/never-give-up.html` → `js/stories/story.js` (one article, Scroll or Book layout; chapters at `#ch-1`…`#ch-6`, `?view=book\|scroll`; photos in `src/stories/never-give-up/`) |
| `/testimonials` | `src/testimonials.html` |
| `/valentine` | `src/valentine.html` |
| `/order-success` | `src/order-success.html` → `js/pages/order-success.js` |
| `/order-status` | `src/order-status.html` → `js/pages/order-status.js` |
| `/store/p/:id` (kaay.store `/p/:id`) | `src/product.html` → `js/pages/pdp.js` — served through the `api` function, which fills the `<head>` with the product first (`kaayko-api/functions/api/products/productPage.js`, 9 Nov 2026) |
| `/animals/:slug` | `src/animal.html` → `js/pages/pdp.js` → forwards to `/store/p/:id` (one product page since 13 Sep 2026) |
| `/store/about` (kaay.store `/about`) | `src/store-about.html` |
| `/store/privacy` (kaay.store `/privacy`) | `src/store-privacy.html` |
| `/shipping`, `/fly` | `src/shipping.html` → `js/pages/shipping.js` |
| `/404` | `src/404.html` → `js/pages/not-found.js` (deals the home page's card deck via cards/render.js) |

### Kortex Admin And Tenant Portal (13)

| URL | File |
|-----|------|
| `/kortex` | `src/kortex.html` (marketing + login → redirects to `/admin/kortex`) |
| `/admin/kortex` | `src/admin/kortex.html` (admin SPA shell — views below) |
| `/login` | `src/tenant.html` |
| `/a/:code` | `src/tenant.html` |
| `/a/:tenantSlug/admin` | `src/tenant.html` |
| `/a/:tenantSlug/register` | `src/tenant.html` |
| `/a/:tenantSlug/campaigns/:campaignSlug` | `src/tenant.html` |
| `/admin/login` | `src/admin/login.html` (redirects → /kortex) |
| `/admin/tenant-registration` | `src/admin/tenant-registration.html` |
| `/admin/kortex-backlog` | `src/admin/kortex-backlog.html` |
| `/admin/views/roots` | `src/admin/views/roots/index.html` |
| `/admin/views/roots/translations` | `src/admin/views/roots/translations/index.html` |
| `/admin/views/roots-v2` | `src/admin/views/roots-v2/index.html` |

### Kortex Admin SPA Views (hash routes on `/admin/kortex`)

Views under `src/admin/views/<name>/` are `.js`/`.css` modules lazy-loaded by the hash router `src/admin/js/router.js` — NOT standalone URLs (exception: the `roots*` pages above, which have their own `index.html`).

| URL | File |
|-----|------|
| `/admin/kortex#/dashboard` | `src/admin/views/dashboard/dashboard.js` |
| `/admin/kortex#/create` | `src/admin/views/create-link/create-link.js` |
| `/admin/kortex#/links` | `src/admin/views/all-links/all-links.js` |
| `/admin/kortex#/links/:code` | `src/admin/views/link-detail/link-detail.js` |
| `/admin/kortex#/campaigns` | `src/admin/views/campaigns/campaigns.js` |
| `/admin/kortex#/qrcodes` | `src/admin/views/qr-codes/qr-codes.js` |
| `/admin/kortex#/analytics` | `src/admin/views/analytics/analytics.js` |
| `/admin/kortex#/billing` | `src/admin/views/billing/billing.js` |
| `/admin/kortex#/tenant-onboarding` | `src/admin/views/tenant-onboarding/tenant-onboarding.js` |

### Kreator Platform (11)

| URL | File |
|-----|------|
| `/kreator` | `src/kreator/index.html` |
| `/kreator/kreator-login` | `src/kreator/kreator-login.html` |
| `/kreator/apply` | `src/kreator/apply.html` |
| `/kreator/apply-old-social` | `src/kreator/apply-old-social.html` (legacy) |
| `/kreator/check-status` | `src/kreator/check-status.html` |
| `/kreator/onboarding` | `src/kreator/onboarding.html` |
| `/kreator/dashboard` | `src/kreator/dashboard.html` |
| `/kreator/dashboard-old-influencer` | `src/kreator/dashboard-old-influencer.html` (legacy) |
| `/kreator/add-product` | `src/kreator/add-product.html` |
| `/kreator/forgot-password` | `src/kreator/forgot-password.html` |
| `/kreator/admin` | removed 3 Oct 2026 (hard-coded password, never worked); 301 → `/kreator`. Applications are reviewed through the API as a platform admin |

### Karma (4)

| URL | File |
|-----|------|
| `/karma` | 301 → https://kaay.school (no local file) |
| `/karma/kameras/**` | `src/karma/kameras/index.html` |
| `/karma/mp3/**` | `src/karma/mp3/index.html` |
| `/karma/schools/somalwar/**` | Cloud Run `cool-schools` service (dynamic, no local file) |

### Kutz — Vite React SPA (1 app, 4 tabs)

| URL | File |
|-----|------|
| `/kutz` | `kutz/src/App.jsx` |
| `/kutz` → Today tab | `kutz/src/App.jsx` (inline `TodayView`) |
| `/kutz` → Week tab | `kutz/src/components/WeekView.jsx` |
| `/kutz` → Trends tab | `kutz/src/components/TrendsView.jsx` |
| `/kutz` → Settings tab | `kutz/src/components/SettingsView.jsx` |

### Misc (1)

| URL | File |
|-----|------|
| `/create-kortex-link` | 301 redirect → `/admin/kortex#/create` (standalone page retired Aug 2026) |
