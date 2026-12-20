# Agent consultation brief: Kaayko React migration

**Date:** 2026-10-03  
**Purpose:** Independent review of a frontend migration decision.  
**Requested activity:** Analyze and advise. This document does not authorize implementation or deployment.

## Original user request

> Inspect front end. Identify all that will be necessary to convert the codebase into REACT. A. Will it be useful? B. Can we create proper components (which we already have and convert into react) what benefit will we get? Analyze only. kaayko.com and kaayko.com/card (all products) are to be considered for this.

The user subsequently requested the analysis as Markdown documents so they could consult another agent.

## Read these documents first

1. [README.md](./README.md): overall findings, scope, direct answers, and evidence limits.
2. [01-PRODUCT-SURFACES.md](./01-PRODUCT-SURFACES.md): each product's implementation and migration requirements.
3. [02-COMPONENTS-AND-CARD-ENGINE.md](./02-COMPONENTS-AND-CARD-ENGINE.md): component strategy and graphics/print constraints.
4. [03-ARCHITECTURE-AND-MIGRATION.md](./03-ARCHITECTURE-AND-MIGRATION.md): build, hosting, architecture alternatives, migration sequencing, and validation.

## Established findings to verify selectively

- The main frontend is static HTML/CSS/browser JavaScript with real reusable DOM components and services. It currently has checks/tests but no main application build.
- The homepage visibly exposes Paddling Out, Stories, Forge, and YouTube. Store is present in source and hidden by the current feature flag.
- /card currently represents exactly six products: Paddling Out, Stories, Forge, Kortex, Store, and School.
- /card is already data-driven: a live catalog with a static manifest fallback supplies one card renderer.
- Kortex's kaay.link and Store's kaay.store have domain-specific hosting behavior; they cannot be treated as arbitrary paths in one new catch-all application.
- School is an independent Next.js/React/TypeScript application. It requires no React conversion.
- Kutz is already React/Vite, providing a local deployment precedent, but is outside the current six-card inventory.
- Existing components can be converted without replacing tested domain rules or graphics math.
- The card renderer is shared by the public page, administrative previews, and printing. Exact output has existing tests.
- The homepage's layout is deliberately settled before the first paint.
- The card controller and several UI modules depend on document IDs, globals, script order, and page-load lifetime. React reuse requires explicit ownership and cleanup.
- Stories has custom pagination/cloning and text-node highlighting; mechanical JSX replacement is unsafe.
- Current repository conventions intentionally favor static/no-build pages. Any future migration should explicitly revise those conventions within its approved scope.

These findings are based on public page inspection and local source. They are not proof of a specific deployed commit, measured React performance, or completed authenticated-flow validation.

## Current recommendation to challenge

Use incremental React adoption with shared UI/domain modules and separate product entrypoints. Preserve static or prerendered HTML for public landing/content pages. Keep specialized rendering engines behind explicit adapters. Retain School as its existing application.

Prioritize state-heavy product workflows: Paddling Out, Store, and Kortex. Give the homepage, /card shell, Forge presentation, and Stories reader separate benefit/cost judgments rather than applying the same rewrite strategy everywhere.

## Questions for the reviewing agent

### 1. Is the migration worth doing?

- Which concrete current maintenance or product-development costs would React reduce?
- Which improvements can be achieved more cheaply by refining existing vanilla components?
- Is the expected feature roadmap substantial enough to justify a build pipeline and migration effort?
- Which benefits come from React itself, and which come from cleanup, typing, testing, or a design-system refactor?
- What measurable criteria should determine whether a pilot succeeds?

### 2. What should the architecture be?

- Should initial adoption use React islands, a complete product shell, or a multipage React build?
- Which public pages need static generation/prerendering, and which truly need runtime server rendering?
- What must stay independent across kaayko.com, kaay.store, kaay.link, and kaay.school?
- How should shared components be consumed without loading the whole portfolio on every route?
- What routing/deployment approach preserves APIs, short links, product/order URLs, external proxies, and real missing-page behavior?
- Is TypeScript worth adopting at shared data contracts first, and how should untouched JavaScript coexist?

### 3. Are component boundaries sound?

- Which existing components have clean enough contracts to convert directly?
- Which controllers should first be split into domain functions, services, state, rendering, and browser adapters?
- Can cart/preferences remain the initial authorities through subscription adapters?
- Which visual patterns should be shared across products, and which should retain product-specific identity?
- Is the proposed card React wrapper sufficiently reusable without rewriting SVG output?
- Which imperative widgets need mount/update/destroy interfaces before they can be safely reused?

### 4. What could regress?

- Homepage first-paint layout, feature hiding, font readiness, focus, hover/touch behavior, and reduced motion.
- Card graphics performance on Safari/iPhone, flip/swipe/inspection behavior, skin persistence, QR destinations, and print output.
- Stories chapter anchors, reader position, pagination, highlighting, and readable article HTML.
- Existing cart storage, money representation, fit/stock rules, deliberate checkout initiation, server pricing, and Stripe lifecycle.
- Kortex guest access versus Firebase team/admin sign-in, secret-code handling, unsaved state, and analytics rendering.
- Map disposal, API cancellation, duplicate subscriptions, stale responses, and repeated mounting.
- CSS leakage, SVG identifier collisions, broken asset paths, cache staleness, metadata loss, and overbroad hosting fallbacks.

### 5. What is the minimum useful pilot?

Recommend one bounded pilot that proves component reuse, state integration, lifecycle cleanup, and deployment compatibility. State why that pilot is preferable to starting with checkout or the most specialized graphics/reader engine.

Define the pilot's route(s), reusable component(s), retained domain modules, proposed adapter(s), validation criteria, and rollback boundary. A pilot should prove a practical gain before the portfolio-wide commitment.

## Expected review output

Please provide:

1. A clear decision: proceed incrementally, defer, or choose another architecture, with concrete reasons.
2. Corrections to factual findings, supported by current source/configuration or inspected behavior.
3. A component ownership map showing what becomes React, what stays framework-independent, and what remains separate.
4. A minimum dependency/build/deployment proposal. Label optional tools as optional.
5. An ordered migration plan with acceptance gates and risk areas.
6. Revised effort ranges and the assumptions behind them.
7. Any required product/roadmap decisions that cannot be inferred from the code.

Keep established evidence distinct from recommendations. Do not claim React improves performance, SEO, or accessibility without demonstrating how the proposed implementation achieves that improvement.

## Useful source entrypoints

| Concern | Source |
| --- | --- |
| Main scripts/checks | [package.json](../../package.json) |
| Hosting and domains | [firebase.json](../../firebase.json) |
| Deployment | [deploy-hosting-safe.sh](../../deployment/deploy-hosting-safe.sh) |
| Homepage | [index.html](../../src/index.html), [index.js](../../src/js/pages/index.js), [home-entrance.js](../../src/js/pages/home-entrance.js) |
| Feature visibility | [site-features.js](../../src/js/site-features.js) |
| Card catalog/controller | [card.js](../../src/js/pages/card.js), [index.json](../../src/assets/cards/index.json) |
| Card render/physics | [cards directory](../../src/js/cards/), [cardRender.test.mjs](../../tests/cardRender.test.mjs) |
| Shared paddling UI | [components directory](../../src/js/components/) |
| Store rendering | [kaayko_ui.js](../../src/js/kaayko_ui.js), [fitPicker.js](../../src/js/fitPicker.js) |
| Cart/checkout | [cartManager.js](../../src/js/cartManager.js), [cart.js](../../src/js/pages/cart.js) |
| Network/services | [services directory](../../src/js/services/) |
| Preferences | [prefs.js](../../src/js/prefs.js) |
| Kortex | [kortex-app.js](../../src/js/kortex-app.js), [kortex-views.js](../../src/js/kortex-views.js), [link-site](../../link-site/) |
| Stories | [story.js](../../src/js/stories/story.js), [library.js](../../src/js/stories/library.js) |
| Existing local React app | [Kutz package](../../kutz/package.json), [Kutz Vite config](../../kutz/vite.config.js) |
| Separate School application | [School package](../../../kaayko-alumni-os/package.json) |
| Repository conventions | [CLAUDE.md](../../CLAUDE.md), [AGENT.md](../../AGENT.md), [ENGINEERING-IDENTITY.md](../../ENGINEERING-IDENTITY.md) |

Source paths are relative to this analysis directory for use inside the workspace. If these files are shared separately, consult the same paths in the repository snapshot supplied with them.

## Scope restrictions for this consultation

This request is analysis-only apart from creation of the Markdown package. Do not migrate components, add application dependencies, change hosting, deploy, create accounts/orders/links, submit forms, alter authentication, or edit backend rules unless the user separately authorizes that work.
