# Kaayko frontend: React migration analysis

**Analysis date:** 2026-10-03  
**Status:** Analysis and consultation material. No application migration has been implemented.  
**Requested scope:** kaayko.com, kaayko.com/card, and all six products represented in the card inventory.

## Documents in this package

| Document | Purpose |
| --- | --- |
| [01-PRODUCT-SURFACES.md](./01-PRODUCT-SURFACES.md) | Product-by-product implementation, reusable parts, migration requirements, and benefit assessment. |
| [02-COMPONENTS-AND-CARD-ENGINE.md](./02-COMPONENTS-AND-CARD-ENGINE.md) | Existing components, proposed React boundaries, and detailed treatment of the collectible card's graphics and lifecycle. |
| [03-ARCHITECTURE-AND-MIGRATION.md](./03-ARCHITECTURE-AND-MIGRATION.md) | Architecture alternatives, build/hosting changes, state and rendering strategy, validation, sequencing, and rough effort. |
| [04-AGENT-CONSULTATION-BRIEF.md](./04-AGENT-CONSULTATION-BRIEF.md) | A self-contained brief and review questions for another agent. |

The numbered documents contain the detailed supporting analysis. This file records the overall conclusions, original scope, evidence limits, and direct answers to the user's two questions.

## Executive assessment

React is useful for Kaayko's state-heavy product interfaces. It offers less immediate value for pages whose main purpose is static presentation or a carefully tuned visual effect.

The codebase already has reusable components, domain helpers, shared services, preferences, and event subscriptions. Migration should preserve these successful boundaries. The principal work is to replace manual DOM orchestration with explicit React inputs, state, rendering, and lifecycle management.

Recommended direction: adopt React incrementally, keep separate product entrypoints, share suitable UI and domain modules, and preserve delivered HTML for public landing/content pages. Keep specialized graphics and reader engines behind controlled integration boundaries. School is already a separate React application.

React will not by itself improve API latency, image loading, SEO, accessibility, visual design, or animation quality. Those require explicit engineering and validation.

## A. Will it be useful?

| Surface | Benefit judgment | Reason |
| --- | --- | --- |
| Homepage | Low to moderate | Reusable panels, menus, feature visibility, and store access. Little business state compared with the applications. |
| /card inventory | Moderate | Explicit selection/skin/inspection/loading state and reuse across additional screens. Existing data-driven rendering already provides substantial reuse. |
| Paddling Out | High | Search, forecasts, maps, favorites, units, craft preferences, settings, and shared cards coordinate substantial state. |
| Store | High | Catalog, filters, galleries, variants, cart, checkout, and order status have natural component and state boundaries. |
| Kortex | High | QR creation, forms, access-code flow, workspace navigation, editing, asynchronous results, and analytics are good React candidates. |
| Stories | Moderate | Library and reader controls benefit; pagination, highlighting, and book motion require specialized integration. |
| Forge website | Low immediate benefit | Primarily landing/gallery presentation. Migration does not affect the external Forge workstation itself. |
| School | No conversion needed | Its separate application already uses Next.js, React, and TypeScript. |

These are architecture judgments inferred from the inspected code and public interfaces, not measured productivity or performance improvements.

### Practical benefits

- State changes can update the components that depend on them without manually coordinating many DOM operations.
- Components can expose clear inputs and callbacks instead of depending on global IDs or script load order.
- UI composition becomes easier when the same card, gallery, fit picker, dialog, or analytics view appears in several contexts.
- Mounting and cleanup can be made explicit for listeners, timers, requests, maps, and subscriptions.
- Loading, error, empty, validation, and interaction states become easier to test independently.
- A bundler can produce versioned assets for migrated module graphs, reducing reliance on manual script version stamping.

These benefits depend on implementation quality. Moving a large controller into one large React component would preserve many of the current maintenance problems.

## B. Can the existing components become proper React components?

Yes. Existing vanilla components are already components in the architectural sense: they encapsulate rendering and behavior. React changes their representation and lifecycle; it does not create their first opportunity for reuse.

| Existing part | Proposed React treatment | Reusable material |
| --- | --- | --- |
| PaddleCard, RatingHero, KonditionsHeatmap, PoHeader, PinPicker, SafetyWarnings | Components with explicit data, callbacks, and lifecycle-managed adapters | Normalization, condition interpretation, score presentation, variants, and CSS |
| Store catalog/grid, carousel, zoom, voting, fit picker | CatalogSection, ProductCard, ProductGallery, ImageDialog, FitPicker | Availability/size rules, product types, prices, services, and visual design |
| cartManager and shared preferences | Subscription adapters/hooks and React consumers | Existing rules, persistence keys, storage compatibility, and subscriptions |
| Card SVG renderer, skins, lighting, attitude, emboss | CardShowcase/CardStage/CardFace plus an imperative engine adapter | Artwork, print output, physics and lighting calculations |
| Kortex maker, gate, workspace, editor, analytics | Form, workspace, editor, and analytics components | API/session contracts, QR logic, transforms, and calculations |
| Stories library and reader | Library components plus a controlled reader integration | Article content, URLs, chapter anchors, preferences, and specialized rendering |

Component names above are proposals, not implemented files or a requirement to use those exact names.

Useful existing source examples:

- [PaddleCard](../../src/js/components/PaddleCard.js) shares normalization and interaction between different presentations.
- [Store API services](../../src/js/services/storeApi.js) already separate network behavior from DOM rendering.
- [Cart manager](../../src/js/cartManager.js) already exposes subscriptions and persisted state.
- [Design tokens](../../src/css/tokens.css) provide shared vocabulary for Paddling Out and Store. Home and the collectible card also have page-specific styles.

## Necessary migration work: consolidated checklist

1. Define product entrypoints, component boundaries, initial HTML rendering, and the intended migration scope.
2. Introduce reproducible React builds, dependency management, environment configuration, and build-before-deploy.
3. Separate pure/domain logic from browser bootstrap and rendering; remove import-time DOM assumptions where necessary.
4. Convert DOM factories and string templates into components with clear inputs and state ownership.
5. Bridge current cart/preferences/session storage without creating competing authorities or losing saved user state.
6. Introduce cancellation and cleanup for animation frames, timers, listeners, maps, observers, subscriptions, and asynchronous work.
7. Keep specialized graphics and reader engines under explicit DOM ownership boundaries.
8. Scope global styling and SVG identifiers while preserving fonts, artwork, responsive behavior, and product identity.
9. Preserve payment, auth, guest-access, QR, map, API, and backend business-rule contracts.
10. Preserve per-domain roots, deep links, API/short-link/external rewrites, route-specific headers, and asset paths.
11. Preserve public metadata, canonical URLs, structured data, content HTML, and intentional indexing policy.
12. Update deployment and source-check tooling to validate emitted bundles and React behavior as well as untouched static pages.
13. Verify visual, keyboard, touch, persistence, async-failure, navigation, and integration parity before each migration stage is promoted.

React does not mandate Redux, Tailwind, CSS-in-JS, a single router, or Next.js for every product. Those decisions should follow actual requirements.

## Important findings about the requested entrypoints

### Homepage

The live homepage showed Paddling Out, Stories, Forge, and YouTube. Store exists in the source but is hidden by the current feature flag. The inventory link leads to /card.

The entrance controller deliberately establishes panel count and layout before the first paint to avoid headline/divider correction flashes. A delayed client-only React mount can regress that behavior. Preserve finished initial layout, font readiness, feature visibility, hover/focus behavior, touch behavior, and reduced motion.

Sources: [homepage markup](../../src/index.html), [entrance controller](../../src/js/pages/home-entrance.js), [homepage behavior](../../src/js/pages/index.js), and [feature flags](../../src/js/site-features.js).

### /card

The inventory is one reusable card chassis supplied with product records. The controller requests /cards and falls back to a static manifest. Adding a seventh product is already mainly a data operation.

The renderer is shared with admin previews and physical printing. Preserve it initially instead of immediately translating its SVG output into JSX. React can own selected product and controls while the engine retains continuous lighting/rotation through refs.

The source documents previous WebKit repaint problems. Those comments are evidence of historical engineering constraints; this review did not independently rerun those measurements.

Sources: [card controller](../../src/js/pages/card.js), [fallback catalog](../../src/assets/cards/index.json), [renderer](../../src/js/cards/render.js), [admin card preview](../../src/admin/views/cards/cards.js), and [print-output tests](../../tests/cardRender.test.mjs).

## Scope and evidence

### Public surfaces inspected

- https://kaayko.com/
- https://kaayko.com/card
- https://kaayko.com/paddlingout
- https://kaayko.com/stories
- https://kaayko.com/forge
- https://kaay.link/
- https://kaay.store/
- https://kaay.school/

The live card selector exposed six products matching the checked-in fallback catalog: Paddling Out, Stories, Forge, Kortex, Store, and School. YouTube is a homepage destination, not one of those six inventory products.

### Source scope

The main frontend is kaayko/. Supporting School source is available through the kaayko-alumni-os workspace symlink and is a separate repository/application. The local Kutz React application is an auxiliary precedent. Product-specific findings distinguish these boundaries.

The inspected code is a local snapshot. Public page inspection confirms visible interfaces and destinations, not an exact production commit match. Signed-in workflows were assessed from source; this review did not execute authenticated administrative flows, create orders, submit requests, or change production data.

### Verification limits

- No React implementation was created or benchmarked.
- Existing tests and checks were inspected; they were not run as part of the analysis.
- No complete mobile/Safari benchmark or browser compatibility matrix was executed.
- Effort and benefit ratings are planning judgments, not implementation-validated estimates.
- Some existing documentation is stale. For example, README statements about missing package/tests conflict with the actual package manifest and tests directory. Actual code/configuration takes precedence for this analysis.
- Current repository conventions intentionally prohibit React/build introduction for existing static pages. This analysis proposes a possible future change; a subsequently authorized migration should explicitly revise those conventions.

## Planning ranges

A production-quality homepage plus /card pilot is roughly 1–3 developer weeks if specialized engines and renderers are retained. A shared foundation and substantial product migration add further work. All significant product workflows, including commerce and administrative/authenticated interfaces, should be treated as a multi-month migration.

These ranges assume preservation of current visual behavior and API contracts. They exclude a redesign, backend rearchitecture, the external Forge workstation, and rebuilding School. A bounded pilot should establish actual effort before committing to the whole portfolio.

## External technical references consulted

- [React: Add React to an Existing Project](https://react.dev/learn/add-react-to-an-existing-project)
- [React: Manipulating the DOM with Refs](https://react.dev/learn/manipulating-the-dom-with-refs)
- [React: useEffect](https://react.dev/reference/react/useEffect)
- [Vite: Building for Production](https://vite.dev/guide/build.html)

## Consultation use

Start with [04-AGENT-CONSULTATION-BRIEF.md](./04-AGENT-CONSULTATION-BRIEF.md) for the questions another agent should address, then consult the numbered evidence reports. Implementation, deployment, auth changes, and checkout changes require their own explicit task scope; this package is analysis material.
