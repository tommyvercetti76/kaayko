# Kaayko React migration analysis: product surfaces

**Date:** October 3, 2026  
**Scope:** Analysis of the current `kaayko.com` homepage and the six products presented by `kaayko.com/card`, including their destination frontends. This document records findings and migration requirements; it does not authorize or implement a migration. No application files were changed for this analysis.

Source links below are relative to this document. Line references describe the inspected source snapshot and can move as the code changes. The School links traverse the existing workspace symlink into a separate repository.

## Assessment

React offers the most useful return in **Paddling Out, Kortex and Store**, where several UI regions react to shared state, asynchronous data, form choices and persisted preferences. These products already have reusable modules and components. A migration would improve their composition, rendering and lifecycle management; it would not introduce componentization for the first time.

Stories has meaningful reader state but also a specialized DOM and pagination engine. It needs a deliberate integration strategy. The Forge web pages have relatively little application state, so their standalone migration has a lower return. School is already a React application and does not need conversion.

React does not by itself improve API latency, weather data quality, image delivery, rendering speed, SEO, accessibility or authorization. Preserve and measure these properties during any migration.

| Surface | Existing implementation | React value | Recommendation |
| --- | --- | --- | --- |
| Homepage and `/card` | Static HTML plus page controllers, shared helpers and a specialized card renderer | Modest for the homepage; useful orchestration for the inventory but sensitive animation behavior | Keep fast initial content; migrate shell/controller selectively if it serves a broader product architecture |
| Paddling Out | Static pages, reusable DOM components, shared preferences and services | High for interactive views and shared state | Strong candidate for a coherent product migration |
| Stories | Static articles/library plus a custom reader, highlighting and canvas decoration | Moderate; strongest for controls and library composition | Preserve readable content and isolate or deliberately rebuild the reader engine |
| Forge website | Static marketing and gallery with flip, tilt and copy interactions | Low immediate value | Share site components where useful; avoid treating this as a workstation migration |
| Kortex / `kaay.link` | Shared vanilla application for maker, guest workspace, editing and analytics | High | Strong candidate for forms, workspace state and analytics components |
| Store / `kaay.store` | Shared vanilla storefront with separated services, cart and fit picker | High; checkout requires care | Migrate catalog and product UI first, then validate checkout as a separate stage |
| School / `kaay.school` | Separate Next.js, TypeScript and React application | Already realized | No conversion; preserve separate repository and tenant architecture |

## 1. Establishing the actual scope

### Current inventory

The inventory controller requests `GET ${apiBase()}/cards`, reads its cards and shared brand block, and falls back to `/assets/cards/index.json` when that request fails. See [card controller](../../src/js/pages/card.js), lines 708–719.

The fallback identifies six products, in this order:

| Product | Inventory destination | Source boundary |
| --- | --- | --- |
| Paddling Out | `https://kaayko.com/paddlingout` | Main static frontend |
| Stories | `https://kaayko.com/stories` | Main static frontend |
| Forge | `https://kaayko.com/forge` | Main frontend marketing/gallery; actual Forge application is separate |
| Kortex | `https://kaay.link` | Dedicated hosting directory, sharing application scripts with `/kortex` |
| Store | `https://kaay.store` | Main `src` directory reused on a dedicated hosting site |
| School | `https://kaay.school` | Separate `kaayko-alumni-os` repository |

See [inventory fallback](../../src/assets/cards/index.json), beginning at line 4. The root audit verified the live `/card` names match these six. The live API remains the authority: a later admin change can alter the inventory without changing this fallback.

### Homepage

The visible homepage presents Paddling Out, Stories, Forge and YouTube. Its footer links to About, Inventory and Privacy. Store markup exists but is hidden by the current feature flag. See [homepage](../../src/index.html), lines 674–721, and [feature flags](../../src/js/site-features.js), lines 18–23: `paddlingout`, `forge` and `youtube` are enabled; `store` is disabled.

YouTube is an external content destination, not another frontend to convert. The Store flag hides its homepage UI; it does not imply the storefront application has been deleted or is outside the six-product inventory.

Kutz, Kreator and Kamera exist in this codebase but are not current `/card` entries. They should not silently expand this migration's scope.

### Deployment boundaries

- [Firebase hosting configuration](../../firebase.json), lines 569–570: the `kaay-store` site serves `src`, so storefront changes affect both the main host's store routes and the dedicated store host.
- The same configuration, lines 920–921: `kaay-link` serves `link-site`.
- The same configuration, lines 404–420: legacy alumni routes redirect to `kaay.school`.

Do not collapse these domain/deployment boundaries into a single client router merely to make the implementation uniform. Shared packages/components can coexist with separate applications.

## 2. Existing architecture is already component based

[Engineering identity](../../ENGINEERING-IDENTITY.md), sections 1–5, explicitly describes the current layers:

1. CSS tokens.
2. DOM component factories with their own CSS.
3. Network/services without DOM rendering.
4. User-state modules and an event bus.
5. Shared helpers.
6. Page controllers.
7. HTML structure and component mount points.

The documented choice is static HTML and vanilla JavaScript without a build step. This is an intentional tradeoff, not evidence that components are absent. A React migration would require updating build and deployment conventions while retaining useful boundaries, existing visual language, backend contracts and domain rules.

The shared helper bridge already supports both classic scripts and ES modules: [kit.js](../../src/js/kit.js), lines 1–25, imports the common utility implementation and re-exports it. During migration, remove the need for globals at a controlled boundary rather than create a second implementation of the same helpers.

## 3. Homepage and inventory

### Existing structure and reuse

The homepage is primarily content and navigation with feature visibility and entrance behavior. It is not a data-heavy dashboard. Its source contains complete metadata, canonical information and organization/search structured data before JavaScript runs; preserve those properties if its markup moves into a React build.

The inventory is a specialized physical-card presentation with data-driven SVG fronts/backs, QR generation, skins, relief, lighting, pointer/touch interaction, flip and inspect behavior. It is already split into modules. See [card controller](../../src/js/pages/card.js), lines 1–11, for its imports.

[Card render module](../../src/js/cards/render.js), lines 2–13, explains that one renderer serves the website, admin preview and print sheet. The 1050 × 600 geometry represents a physical 3.5 × 2 inch card. Preserve this renderer's print contract and data ownership.

[Attitude module](../../src/js/cards/attitude.js), lines 2–7, and [lamp module](../../src/js/cards/lamp.js), lines 2–6, are arithmetic modules without DOM/events. They can remain plain JavaScript. Existing [card renderer tests](../../tests/cardRender.test.mjs) pin rendering and QR behavior.

### Useful React boundaries

Possible components include `HomePanels`, `ProductInventory`, `InventoryNavigation`, `CardCaption`, `CardControls` and a `PhysicalCard` boundary. React could own fetched catalog data, selected product, loading/error state and coarse controls. The existing renderer and animation engine can remain reusable modules.

### Requirements and cautions

- Preserve API-first inventory and offline fallback semantics.
- Keep QR targets derived from each record's URL, not a second hardcoded product registry.
- Preserve shared web/admin/print rendering and print geometry.
- Keep per-frame animation values in refs and imperative transforms rather than React state that renders the whole card every frame.
- Provide explicit mount/dispose behavior for animation frames, orientation/pointer/resize listeners and asynchronous relief work.
- Preserve reduced-motion behavior, keyboard navigation and the working product links.
- Measure the animation on Safari/iOS. [card controller](../../src/js/pages/card.js), lines 51–65, documents why writes go directly to individual layers: inherited custom properties caused expensive WebKit repaints. React does not remove that constraint.

The homepage and `/card` alone do not justify a whole-site rewrite. Their migration is more defensible when it supports a shared build and components needed by the stateful products below.

## 4. Paddling Out

### Existing structure

The list/detail controller already delegates lake rendering to the shared `PaddleCard`. It fetches spots, caches the list, orders favorites, renders the user's chosen card style, and responds to preference changes. See [paddlingout.js](../../src/js/paddlingout.js), lines 1–27 and 115–163.

Reusable components already include:

| Existing module | Responsibility | React adaptation |
| --- | --- | --- |
| [PaddleCard](../../src/js/components/PaddleCard.js) | Full/minimal/row lake cards; normalization, carousel, favorites, score and actions | JSX card variants with shared helpers and carousel/favorite hooks |
| [RatingHero](../../src/js/components/RatingHero.js) | Conditions briefing, score presentation and feedback | Presentation component plus separate interpretation helpers and feedback action |
| [KonditionsHeatmap](../../src/js/components/KonditionsHeatmap.js) | Shared hourly heatmap and best-window helpers | React heatmap with existing tested calculations retained |
| [PoHeader](../../src/js/components/PoHeader.js) | Shared paddling header and back navigation | Header component |
| [PinPicker](../../src/js/components/PinPicker.js) | Leaflet map, selected pin and result markers | Imperative map wrapper behind a ref with mount/update/dispose |
| [SafetyWarnings](../../src/js/components/SafetyWarnings.js) | Conditions warnings | Presentation component with preserved warning rules |
| [Toast](../../src/js/components/Toast.js) | Reusable notices | Shared notification component/service |

`PaddleCard` explicitly shares normalization and carousel/swipe behavior across variants; see lines 2–17 and the exported API at 687–694. The heatmap explicitly serves forecast, spot modal and methodology; see lines 2–15.

Services already include [geocoding](../../src/js/services/geo.js), [weather API client](../../src/js/services/apiClient.js), [data transformation](../../src/js/services/dataTransformer.js), and [EXIF/GPS handling](../../src/js/services/exifgps.js). Preserve their contracts and pure calculations; adapt their configuration/import boundaries as needed.

### State and benefits

[prefs.js](../../src/js/prefs.js) is the central authority for units, craft, card style, favorites and saved area. Lines 194–229 implement a self-pruning favorite repaint registry, cross-tab storage events and back/forward-cache synchronization.

React can replace DOM repaint registration with a subscription hook or provider. This would make dependencies visible and reduce manual updates across cards, forecast, search and settings. It should preserve existing storage keys and synchronization behavior rather than introduce competing preference stores.

[Search controller](../../src/js/pages/search.js), lines 21–40, already has explicit state, a generation counter that invalidates late responses, and results keyed for score updates. That is a good foundation for a reducer/action migration. React would make loading, locating, suggestions, empty, error and result states easier to compose and test.

### Migration requirements

1. Convert reusable DOM factories/templates into JSX while keeping domain helpers such as normalization, score interpretation, warning thresholds and best-window selection separate.
2. Introduce preference subscriptions, query/data hooks and request cancellation without changing API data meaning.
3. Preserve stale-while-revalidate list behavior and protections against empty or scoreless responses replacing valid cached scores. See [paddlingout.js](../../src/js/paddlingout.js), lines 32–115.
4. Convert search, rating, submission and settings controllers into explicit state/actions. Preserve geolocation permissions, rate limits, update windows, upload validation and user feedback.
5. Extract the remaining forecast controller. [forecast.html](../../src/paddlingout/forecast.html) has roughly 800 lines of inline logic after line 164 despite loading reusable components at 158–162. This is a particularly useful boundary to improve.
6. Add cleanup to the Leaflet integration. [PinPicker](../../src/js/components/PinPicker.js), lines 106–107, returns the map and update methods but no explicit disposal API. React unmounts need map removal and listener/timer cleanup.
7. Preserve existing CSS tokens, card variants, lazy photo loading, mobile interactions, keyboard/focus behavior and reduced-motion handling.
8. Preserve existing static spot URLs, query links such as forecast/rate `?id=`, canonical metadata and usable no-JavaScript content where it exists.

**Benefit level: high**, especially if Paddling Out continues to grow. The benefit is maintainability and reliable UI state across views, not an automatic improvement in weather accuracy or cold-start latency.

## 5. Stories

### Existing structure and reuse

The library is static content plus [library.js](../../src/js/stories/library.js), a small controller for display/theme/layout preferences and canvas decoration. Lines 10–18 show shared persisted theme/layout state; lines 29–36 carry the chosen layout into story links.

[story.js](../../src/js/stories/story.js) is a substantial custom reader of approximately 1,101 lines. Lines 25–30 define layout, theme, scale, motion and highlighting state. It also handles reader position, page turns, scrubbing, contents navigation, media, highlighting, typography and responsive layout.

[ripples.js](../../src/js/stories/ripples.js), lines 170–183, fetches a decorative lake shape and exposes render/draw helpers. [high.js](../../src/js/stories/high.js) supports the reader's additional visual/interaction behavior.

### Useful React boundaries

Possible components include `StoryLibrary`, `BookShelf`, `ChapterCard`, `ReaderToolbar`, `DisplayPreferences`, `ContentsMenu`, `ReadingProgress`, `VideoFigure` and `HighlightList`.

React can unify display preferences and controls and make future chapters/data-driven library entries easier to maintain. Keep the article content available in static/server-rendered HTML.

### Specialized requirements

The reader is not a simple template conversion. It **clones the article into animated turn faces**: [story.js](../../src/js/stories/story.js), lines 276–302. Highlighting also manipulates article text nodes and marks using DOM ranges: lines 796–840. The compass is relocated between hosts at line 742. Pagination should not be described as simply moving the original article into React components.

Choose one explicit ownership strategy:

- Encapsulate the existing reader engine behind a React ref, with exclusive ownership of its subtree and explicit setup/disposal; React manages surrounding controls and coarse state.
- Rebuild pagination and highlighting intentionally, with parity checks for reading position, layout changes, text selection, touch behavior and accessibility.

Do not let React reconciliation and the legacy engine both mutate the same article subtree.

Preserve chapter anchors, `?view=` behavior, reading position when switching layouts, stored highlights, theme/scale/motion preferences, YouTube embedding behavior, focus management and announcements. Clean up document/window listeners and timers; the current code assumes a full page lifecycle, including an interval at line 572.

**Benefit level: moderate**, with significant integration risk in the reader. Componentization of the library and controls can be useful without rewriting the book engine immediately.

## 6. Forge web pages

### Existing structure

[forge.html](../../src/forge.html) is marketing/source navigation with animated labels and pointer effects. [forge-gallery.html](../../src/forge-gallery.html) contains static render tiles with embedded prompt/command data and flip, tilt and clipboard behavior.

The gallery lays out real columns and moves existing tiles into them to support the 3D faces in WebKit; see lines 546–564. Lines 566–587 handle flip, tilt and copying prompts/commands.

### Benefit and migration requirements

A reusable `ForgeGalleryTile`, `PromptPanel`, `CopyButton` and `GalleryColumns` component set could reduce repetition. Shared site headers/footers can also be reused. Preserve keyboard flip behavior, reduced-motion preferences, image loading priorities, prompt data and gallery layout.

**Benefit level: low immediately.** These pages have limited shared application state. A React rewrite alone would mostly replace working markup and event handlers.

The **Forge workstation and generative AI runtime are separate from these web pages**. The public pages link to the external source repository. Converting the Kaayko marketing/gallery frontend does not convert, improve or alter the local Apple Silicon application, model execution or its runtime UI.

## 7. Kortex / kaay.link

### Existing structure and reuse

[kortex-app.js](../../src/js/kortex-app.js), lines 1–6, documents the shared application used by both `kaayko.com/kortex` and `kaay.link`: maker, access-code gate, guest workspace, link detail and team-workspace request. The dedicated site's [index.html](../../link-site/index.html), lines 893–896, loads QR generation, UTM helpers, shared views and this controller.

[kortex-views.js](../../src/js/kortex-views.js), lines 542–543, exports analytics transformations and rendering shared by public, samples and admin surfaces. It supplies table/graph/spider/map/sky views, insights, an action center and a workspace queue. [kortex-utm.js](../../src/js/kortex-utm.js) is another reusable domain boundary.

### State, integrations and benefits

The app contains dynamic/static QR choices, routing and UTM fields, validation, generated results/downloads, code-saving protection, guest session handling, workspace/link lists, editing, analytics, sharing, recovery and exports.

Guest session state is persisted with expiry; see [kortex-app.js](../../src/js/kortex-app.js), lines 67–71. Guest requests use `X-Kortex-Guest-Session`; see lines 94–106. Access codes are remembered per tab through session storage at lines 159–161. Unsaved-code protection uses `beforeunload` at line 163.

React can make form visibility, result state, session expiration, loading/refusal cases and link updates easier to express consistently. The existing application is roughly 948 lines and depends on many fixed element IDs.

### Migration requirements

1. Split API calls, session persistence, URL/UTM helpers, QR generation and formatting from DOM operations.
2. Create components such as `LinkMaker`, `RoutingOptions`, `QrPreview`, `DownloadActions`, `AccessCodeGate`, `RecoveryForm`, `WorkspaceList`, `LinkEditor`, `AnalyticsTabs`, `Insights`, `ActionCenter` and `WorkspaceQueue`.
3. Retain capability-driven UI, guest session expiry, demo/read-only behavior, recovery rules, limits, export behavior and protection against losing an unsaved code.
4. Keep guest access and Firebase tenant/admin sign-in distinct. [kortex-login.js](../../src/js/kortex-login.js) implements the separate authenticated flow; a React provider must not treat guest access as a Firebase login or reuse a guest token as an admin credential.
5. Preserve both hosts and route/hash/deep-link behavior. Share components through a build/package boundary rather than duplicate JSX between host directories.
6. Retain pure analytics calculations; adapt DOM-rendered tables/panels into components. Map/canvas visualizations can stay imperative behind refs with explicit lifecycle cleanup.
7. Preserve server-side authorization and mutation contracts. Replacing UI state does not change who may edit, pause, share, rotate or delete links/workspaces.

**Benefit level: high**, because this is a stateful application with several related forms and data views.

## 8. Store / kaay.store

### Existing structure and reuse

[store controller](../../src/js/pages/store.js), lines 1–16, is already thin page glue: catalog retrieval, product-type registration, grid/filter setup, deep links and promotions.

Reusable boundaries include:

- [storeApi.js](../../src/js/services/storeApi.js), lines 1–10: centralized API base, timeouts and error shape with no DOM rendering.
- [priceMap.js](../../src/js/priceMap.js): shared money helpers mirroring server pricing for display.
- [productTypes.js](../../src/js/productTypes.js): registry-derived product type labels and search terms.
- [cartManager.js](../../src/js/cartManager.js), lines 2–10: one persistent cart, integer cents, subscriptions and classic-script event compatibility.
- [fitPicker.js](../../src/js/fitPicker.js), lines 2–28: one fit/size selection authority across grid and product details, tied to valid server wire values and stocked sizes.
- [product.js](../../src/js/product.js), lines 2–12: product gallery, shared fit picker and product dossier/field note.
- [PDP glue](../../src/js/pages/pdp.js), lines 18–39: resolves IDs/slugs from query/path and initializes product/animal presentation and arcade integration.

[kaayko_ui.js](../../src/js/kaayko_ui.js) remains approximately 1,215 lines combining catalog/grid sections, filters, carousel, image zoom/modal, voting and buying. Its opening lines 3–7 summarize several responsibilities; lines 40–46 describe wholesale grid rebuilding on filter changes.

### Useful React component map

`StoreHeader`, `CartBadge`, `CatalogSection`, `ProductCard`, `CatalogFilters`, `ProductGallery`, `ImageDialog`, `FavoriteButton`, `FitPicker`, `ProductDossier`, `CartLine`, `CartSummary`, `RewardCodeField`, `CheckoutForm`, `OrderSuccess` and `OrderStatus` are sensible boundaries.

Keep pricing, availability, product types, wire-value decisions and API error interpretation in ordinary modules. React can make card/modal/filter state explicit and preserve component identity through keyed rendering rather than rebuild the entire grid after every change.

### Cart and checkout requirements

[cartManager.js](../../src/js/cartManager.js), lines 114–116, already provides subscribe/unsubscribe. It can be bridged into a React hook initially. Preserve the current local-storage key, legacy cart migration, maximum of two distinct products, quantity behavior, fit/size values and cents representation. Avoid a second independent cart while old and new routes coexist.

[cart controller](../../src/js/pages/cart.js) is approximately 780 lines with explicit bag/checkout, PaymentIntent, Stripe Elements, address, payment, email, tax and reward state. Lines 18–24 document an important existing fix: PaymentIntent creation happens once when the shopper actively continues, rather than from every render or resize.

Any React checkout must preserve:

- Deliberate, idempotent PaymentIntent creation. Do not create intents as an uncontrolled render/mount effect.
- Server-derived line prices and charge amounts; the client display price remains non-authoritative.
- Cart-signature checks when bag contents change.
- Shipping-address readiness, tax state, email validation and payment readiness before submission.
- Existing reward/promotion verification and refusal messages.
- Stripe Elements mount/update/dispose behavior and confirmation/return flow.
- Orders written/fulfilled by the existing server/webhook flow.

React development effect replay and route remounts must not duplicate charge setup. Catalog and PDP migration can precede checkout, but checkout should have its own end-to-end parity checks before replacing the live flow.

Preserve both host deployments, product path rewrites, promo/QR links, shipping/legal promises, product metadata, focus restoration, modal scroll locks, photo lazy loading and mobile swipe behavior.

**Benefit level: high**, primarily in catalog/product interaction and shared cart UI. The checkout is a material integration risk, not a routine JSX translation.

## 9. School / kaay.school: already React

The source is available through the workspace symlink `kaayko-alumni-os`, which points to its own checkout outside this workspace. It is a separate application and repository, not the legacy static alumni page.

[School package manifest](../../../kaayko-alumni-os/package.json), lines 27–32, declares Next.js 16.2.4 and React/React DOM 19.2.4. [Tenant base helpers](../../../kaayko-alumni-os/lib/tenant/base.ts), lines 2 and 25–28, explicitly support path-based tenancy at `kaay.school/<slug>` alongside legacy host-based tenancy.

The application already has marketing pages, tenant branding/providers, directory, registration, events, donations, admin pages and reusable UI components. [Marketing homepage](../../../kaayko-alumni-os/app/(marketing)/page.tsx), lines 1–11, is a Next page with metadata and a client landing component. [Tenant layout](../../../kaayko-alumni-os/app/(tenant)/[tenant]/layout.tsx), lines 47–78, reads tenant headers, resolves branding and supplies tenant/analytics providers.

[School operating file](../../../kaayko-alumni-os/AGENT.md) and [frontend rules](../../../kaayko-alumni-os/CLAUDE.md) describe server components for tenant-aware data/auth, client components for interactions, Better Auth, separate API ownership and custom styling. Its existing React patterns are useful precedent; its auth, database and tenant model are not interchangeable with Firebase-based Kaayko products.

**No React conversion is necessary.** Any future shared design package should avoid flattening tenant isolation, auth, server/client boundaries or the separate deployment into the main static site's architecture.

## 10. Auxiliary React islands and other surfaces

These are evidence that incremental React deployment already works; they are not extra products in the current `/card` scope.

- **Kutz:** [package manifest](../../kutz/package.json) declares React/Vite. [entry point](../../kutz/src/main.jsx), lines 1–10, mounts React in strict mode. [App.jsx](../../kutz/src/App.jsx), lines 1–29, shows hooks, a profile provider, reusable components and lazy-loaded views. [Vite configuration](../../kutz/vite.config.js), lines 6–10, builds into `src/kutz` with `/kutz/` as the base. Its Firebase hooks and nutrition components are product-specific; do not copy its entire app into the public frontend.
- **Paddling trainer:** [trainer package manifest](../../../paddle-llm/paddle-trainer/package.json) declares React/Vite; the [published entry](../../src/paddlingout/trainer/index.html) contains its root mount. Keep source and built output distinct.
- **Kreator/Kamera:** existing auxiliary frontends, outside this six-product analysis. A broader migration would need a separate audit of their auth, uploads, flows and APIs.
- **YouTube:** external content destination, not a local frontend migration.

## 11. Cross-product migration rules

1. **Keep one authority per concern.** Existing preferences, cart, prices, product types, API configuration and catalog records must not be duplicated during coexistence.
2. **Preserve plain modules.** Domain calculations, formatters, normalizers and API clients generally do not need React-specific rewrites.
3. **Use explicit DOM ownership.** React owns JSX-rendered subtrees; map, canvas, SVG/physical-card and reader engines own their isolated imperative subtrees.
4. **Add lifecycle cleanup.** Full-page scripts currently rely on page unload. Client routing and mounted islands need listener, timer, animation, map, observer, subscription and request cleanup.
5. **Do not unify unrelated authentication.** Anonymous public access, Kortex guest sessions, Firebase admin/tenant login, and School Better Auth are separate flows with different contracts.
6. **Retain cross-domain deployments and URLs.** Share code without breaking catalog destinations, QR links, deep links, product/spot paths or School tenant routing.
7. **Preserve accessibility and visual behavior.** React supplies neither automatically. Carry focus restoration, keyboard controls, live announcements, contrast, touch targets and reduced-motion behavior into the new components.
8. **Keep initial content fast and discoverable.** Use static/server-rendered content or appropriate pre-rendering for marketing, articles and public routes; avoid replacing complete pages with an empty JavaScript-only shell without a deliberate SEO/performance decision.
9. **Validate behavior before broad replacement.** Use meaningful route/user-journey checks, existing domain tests, real mobile/Safari checks and measured payload/rendering budgets.

## 12. Uncertainties and limits

- The live inventory was verified at the analysis date, but its Firestore/API records can change independently of source. Re-check live records before implementation.
- The School stack and domain support were inspected from available source. This is not an exhaustive audit of every deployed tenant, page or API.
- The file sizes above describe the inspected snapshot, not an effort estimate. Lines of code do not directly predict migration duration.
- No new runtime benchmarks, Lighthouse comparison or React prototype was produced. Benefits are architecture-based judgments, not measured claims of speed improvement.
- No dependencies were installed, builds changed, routes redirected, deployments altered or application code edited.
- A concrete migration plan still needs decisions about multi-page versus client routing, static generation/SSR, build output, shared packages, coexistence strategy and acceptance criteria. Those decisions should follow the product-specific boundaries in this document rather than assume one React application for all six products.
