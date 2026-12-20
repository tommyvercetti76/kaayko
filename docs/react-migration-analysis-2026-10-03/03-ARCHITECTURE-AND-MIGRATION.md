# React architecture and migration analysis

**Analysis date:** 2026-10-03, America/Chicago.  
**Status:** Analysis and planning only. No application conversion, dependency installation, route change, or deployment is authorized by this document.  
**Scope:** The frontend hosted by this checkout for `kaayko.com`, including its landing page and `/card` product inventory. Product-specific details belong in the accompanying analysis documents. The shared commerce deployment to `kaay.store` must be considered wherever the same source files are involved. Linked applications in other repositories or external services require their own migration decisions.

## Recommendation

Adopt React incrementally if the intended direction is to expand interactive product workflows and share stateful UI across them. Start with isolated roots inside existing pages, then move suitable products to separate React entrypoints. A Vite multipage build, or a combination of static pages and scoped product apps, is the most natural fit for the existing hosting model.

Do not make a portfolio-wide client-only SPA the default destination. Keep public landing and editorial content in the HTML delivered to the browser, through retained static markup, static generation, or prerendering. Server-side rendering is an option when a particular product needs it, not a prerequisite for using React.

The primary benefit is clearer ownership of UI state and component lifecycles. Existing DOM factories, services, event buses, and CSS already provide substantial reuse. Translating their markup into JSX without improving those ownership boundaries would return relatively little for the migration cost.

## Evidence and interpretation

The following describes files inspected in the local checkout. Recommendations are design judgments based on that evidence, not claims that a React migration has already been implemented or measured.

| Concern | Observed evidence | Implication |
| --- | --- | --- |
| Main frontend toolchain | [package.json](../../package.json), lines 4–9, declares a static frontend with no build step. It has `test`, `check`, `verify`, and `stamp` scripts. | React requires adding a build workflow, but quality automation is already present. |
| Existing React product | [kutz/package.json](../../kutz/package.json), lines 11–24, declares React/ReactDOM 18.3, Vite 5.4, the React plugin, and product dependencies. [kutz/src/main.jsx](../../kutz/src/main.jsx), lines 6–10, creates a React root in Strict Mode. | React is already used locally. Its dependencies and patterns should be evaluated for reuse rather than treating this as the first React installation. These declared versions are evidence of the current checkout, not a recommendation for future version selection. |
| Existing React deployment boundary | [kutz/vite.config.js](../../kutz/vite.config.js), lines 4–9, uses base `/kutz/` and writes its build into `../src/kutz`. | An isolated React product under Firebase Hosting is already an established pattern. The same configuration must not be copied with an output directory broad enough to erase other products. |
| Additional local React projects | [paddle-llm/admin/package.json](../../../paddle-llm/admin/package.json) and [paddle-llm/paddle-trainer/package.json](../../../paddle-llm/paddle-trainer/package.json) declare React/Vite. | They can inform toolchain choices. Their presence alone does not establish that every component is part of the public site or reusable in the main frontend. |
| Existing frontend boundaries | [ENGINEERING-IDENTITY.md](../../ENGINEERING-IDENTITY.md), lines 15–31, separates tokens, DOM components, services, shared user state, helpers, page controllers, and HTML. | The architecture is already component-oriented. Preserve those good boundaries while changing the rendering model. |
| Shared helper implementation | [src/js/kit.js](../../src/js/kit.js), lines 11–22, exposes helpers through `window.KaaykoUtil`. [src/js/util.js](../../src/js/util.js), lines 82–89, reads the DOM and publishes a global during module evaluation. | These modules need separation of pure exports from browser bootstrap before being imported into server rendering or static rendering code. |
| Hosting output | [firebase.json](../../firebase.json), lines 4–7 and 569–572, publishes `src` for two hosting sites. | A new build must produce a complete, deliberate deployment artifact for each host. |
| Canonical deployment script | [deployment/deploy-hosting-safe.sh](../../deployment/deploy-hosting-safe.sh), lines 6–8, checks static asset references, builds the link-site shell, then deploys Hosting. | The current script does not run the complete `verify` command, the card stamp command, the SEO verifier, or a Kutz build. A React build cannot be left as an undocumented manual prerequisite. |
| Existing tests | [tests/cardRender.test.mjs](../../tests/cardRender.test.mjs), lines 43–91, pins six card outputs. [tests/_loader.mjs](../../tests/_loader.mjs), lines 1–6, resolves site-absolute imports for Node tests. | Preserve domain and rendering tests; extend the toolchain for React behavior rather than discarding the current suite. |

### Documentation freshness

[README.md](../../README.md) still says that there is no package manifest or frontend test runner. The actual [package.json](../../package.json) and [tests directory](../../tests) contradict that statement. Some page/module/deployment descriptions also predate later routing and component changes. Use current code and `firebase.json` as the evidence for a migration; update the documentation as part of an eventual implementation.

This architecture review inspected test infrastructure and tests. It did not itself execute the test suite, build the existing React products, or measure production performance. Any verification result reported elsewhere in this analysis set should identify its own run and scope.

## Architecture options

| Option | What changes | Fit for Kaayko | Tradeoffs and conditions |
| --- | --- | --- | --- |
| React islands | A compiled React bundle mounts a component or region inside retained static HTML. | Best first migration step for stateful controls, a product interface, or the `/card` shell. | Gives a small ownership boundary and easy rollback. Avoid multiple islands that independently own the same state or mutate each other's DOM. Static HTML and React must have explicit ownership. |
| Vite multipage build | Several HTML entrypoints build separately and share generated chunks and component code. | Strong likely destination for the main first-party frontend. Preserves the current page and product structure. | Requires complete artifact assembly, per-entry loading boundaries, and preserved metadata. A multipage build does not automatically prerender JSX. |
| Scoped React SPA per product | One product uses client navigation under a defined route prefix; other products remain separate. | Suitable for dashboards, editors, authenticated workflows, or other products with many related views. Kutz already demonstrates an isolated product boundary. | Requires prefix-specific Hosting fallbacks, navigation cleanup, direct-link tests, and state scoping. Public pages outside that prefix should not be intercepted. |
| Portfolio-wide SPA | One application owns every public and private route. | Weak default fit for independent products, domain aliases, API rewrites, static editorial pages, and external-service boundaries. | Larger routing and integration scope. Needs deliberate chunking, host awareness, rendered public content, and real missing-page behavior. A catch-all can conceal broken routes and return an unrelated page. |
| React framework with static generation/prerendering | Public HTML is generated from React during build; interactive regions hydrate in the browser. | Useful where shared React templates and crawlable initial content both matter. | Requires build-time data strategy, deterministic initial output, generated-route checks, and rebuild policy. The generated output can still be statically hosted. |
| React framework with SSR | A server renders some or all page content per request. | Consider only for a specific requirement such as frequently changing public content that must arrive in initial HTML or server-controlled personalization. | Adds a serving runtime, cache policy, operational cost, failure modes, and hosting integration. It also requires browser-independent code. |

The official [React guidance for an existing project](https://react.dev/learn/add-react-to-an-existing-project) supports gradual adoption and isolated subroutes. [Vite's production build guide](https://vite.dev/guide/build#multi-page-app) documents multiple HTML entrypoints. These capabilities support the proposed approach; the recommendation for Kaayko is an inference from this repository's product boundaries and hosting configuration.

## Necessary migration checklist

### 1. Define ownership and scope before conversion

- Inventory all routes and their owning source, host, rendering mode, API requirements, authentication, browser state, and external integrations.
- Classify public static/editorial pages, public interactive product pages, authenticated product apps, commerce workflows, generated pages, and external applications.
- Define one owner for each DOM subtree. Legacy code may render inside a dedicated adapter-owned subtree; React should not also reconcile that subtree.
- Choose the first migration boundary and write its parity requirements before touching code.
- Treat the six cards as product links and a shared visual system, not proof that six applications can be migrated from this frontend directory alone.

### 2. Add a reproducible toolchain

- Introduce React/ReactDOM and a JSX build with a dependency lockfile, supported runtime version, and documented clean install/build commands.
- Choose a common version policy for migrated products and existing React projects. Inspect compatibility before upgrading the existing Kutz application.
- Add development, production build, preview, and verification commands. Local preview must model Hosting rewrites and headers where integration behavior depends on them.
- Use TypeScript for shared contracts if it helps prevent shape drift. React itself does not require a complete JavaScript-to-TypeScript conversion.
- Keep environment configuration explicit. [src/js/prod-config.js](../../src/js/prod-config.js), lines 7–18, currently forces production API access even on localhost; decide how migration testing selects production, preview, or emulator APIs.
- Keep server credentials out of client configuration. A new bundler can expose values included in client source just as static JavaScript can.

### 3. Assemble deployment artifacts without losing retained products

- Build into a dedicated temporary or distribution directory, then assemble a complete Hosting artifact. Do not point a build configured with `emptyOutDir: true` at the shared `src` root.
- Retain untouched HTML, CSS, scripts, assets, fonts, generated spot pages, sitemaps, robots files, association files, third-party vendor files, and existing product build outputs.
- Give generated React assets a clearly owned path. Avoid accidental collisions with mutable card manifests/art and existing `/assets` content.
- Validate the assembled output before deploy; source-only asset checks do not establish that the final artifact is complete.
- Update the canonical deploy script to build and verify the intended products automatically. Preserve the separate `link-site` artifact and its own hosting site.
- Use a Firebase preview channel to verify the artifact and headers. Retain a documented rollback to the previous deployed release during rollout.

### 4. Preserve routing separately for each host

The main host and store host publish overlapping source files but have different URL semantics:

- [firebase.json](../../firebase.json), lines 439–565, contains main-host API, short-link, tenant, external Cloud Run, trainer, Kutz, commerce, card, and shipping rewrites.
- Lines 569–584 configure the store host and exclude the main `index.html` and other surfaces.
- Lines 860–915 map store-host aliases such as `/p/**`, `/about`, `/privacy`, `/order/**`, and `/card`, followed by the store fallback.

Required work:

- Preserve extensionless URLs and the existing trailing-slash policy.
- Preserve redirects, query strings, hashes, smart-link flows, canonical URLs, and product/detail/order identifiers.
- Map host-specific aliases deliberately. `/` means the main landing page on one host and the store on the other.
- Put any new client route fallback behind the API, short-link, external service, and specific product routes it must not consume.
- Test direct entry, refresh, browser back/forward, and missing URLs for each migrated route group.
- Retain real missing-page behavior on the main site. Do not let a broad fallback turn invalid paths into successful home-page duplicates.
- Keep external-service rewrites and external product addresses independent of a local React router.

[Firebase Hosting documentation](https://firebase.google.com/docs/hosting/full-config) establishes that redirect/rewrite order matters and the first matching rewrite wins. Exact static content also takes precedence over rewrites, so retained output files must be included in route tests.

### 5. Reuse domain logic and services while removing import-time browser coupling

- Retain tested money, pricing-display, normalization, geometry, motion, and transformation functions as plain modules.
- Split pure helpers from the global/bootstrap side effects in `util.js` and `kit.js` before SSR or prerendering imports them.
- Make API configuration injectable or explicitly browser-scoped. Keep request timeouts, abort behavior, error shapes, and caching contracts.
- Replace site-absolute source imports and manual version-query imports with imports the selected build can resolve. Verify asset references in generated modules as well as HTML.
- Decide which legacy globals remain temporary compatibility facades and which migrate to module exports.
- Avoid rewriting the backend merely to introduce React. Backend API, authorization, price authority, and persistence behavior should remain established contracts unless a separate requirement calls for a change.

### 6. Convert shared state through subscriptions and explicit boundaries

- Preserve existing storage keys and serialization formats for preferences, favourites, cart, consent, access state, and editorial state during staged migration.
- Add stable subscription adapters for existing non-React state. [React's `useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore) is designed to subscribe to such stores.
- Use local component state for local interactions; use product-scoped context/reducers or a store where state is actually shared. A single portfolio-wide state store is not inherently necessary.
- Preserve same-page change events and cross-tab behavior where they exist.
- Define deterministic initial snapshots for prerendered/hydrated UI. Browser-only preferences should not silently make server HTML and the first client render disagree.
- Ensure feature flags produce consistent initial visibility. [src/js/site-features.js](../../src/js/site-features.js), lines 18–55, currently installs synchronous CSS to avoid disabled-feature flashes.

### 7. Establish lifecycle adapters for imperative integrations

- Wrap canvas, SVG, animation engines, maps, QR generation, media players, and third-party widgets with a mount/update/destroy contract.
- Keep high-frequency pointer, physics, and animation data in refs or the existing imperative engines. Per-frame React state updates are not an appropriate default for these systems.
- Clean up event listeners, animation frames, intervals, timeouts, observers, captured pointers, third-party instances, and pending requests when an owning component unmounts.
- Ignore or abort stale asynchronous work after card/product changes and navigation.
- Verify adapters under development Strict Mode so repeated setup/cleanup does not produce duplicate widgets, animation loops, listeners, or requests with external effects.
- Preserve accessibility semantics, keyboard navigation, focus return, reduced motion, touch behavior, and safe-area layout.

[React's effect reference](https://react.dev/reference/react/useEffect) describes setup/cleanup when synchronizing with external systems. Effects are appropriate for integration lifecycles; they should not become a replacement for every pure computation or user-event handler.

### 8. Preserve CSS and initial rendering

- Keep the established CSS and token system during initial conversion. Tailwind and CSS-in-JS are optional and unrelated to whether React components are proper components.
- Scope product styling and prevent legacy reset/theme selectors from leaking between products or route shells.
- Preserve existing font loading and fallback behavior, responsive breakpoints, hit targets, focus styles, and reduced motion.
- Review inline page palettes separately. [src/css/tokens.css](../../src/css/tokens.css), lines 21–95, defines paddling and store tokens, while the home and card pages also carry local styles and tokens.
- Keep initial HTML structurally useful on public pages; a compiled component does not by itself put its rendered output into the HTML served by Firebase.

### 9. Preserve SEO and document metadata

- Keep the landing page's title, description, canonical, Open Graph/Twitter metadata, and connected JSON-LD in delivered HTML. See [src/index.html](../../src/index.html), lines 12–101.
- Keep indexability intentional per surface. [src/card.html](../../src/card.html), lines 7–12, is currently `noindex, nofollow`.
- Preserve generated spot pages, static editorial content, route canonicals, sitemap inclusion rules, structured data, and internal links.
- Adapt [scripts/generate-sitemap.js](../../scripts/generate-sitemap.js) and [scripts/verify-seo.js](../../scripts/verify-seo.js) to the new source/output model where needed. Do not treat source-only HTML checks as proof of rendered metadata.
- For pages intended to be indexed or shared, verify the actual served HTML without relying on client execution. Choose retained static HTML, generated HTML, prerendering, or SSR based on the page's requirements.
- Avoid fetching live authenticated state at build time or embedding private user data into static artifacts.

### 10. Preserve cache and security headers

- Keep HTML revalidation or no-store policies where currently intentional, and use content-hashed URLs for generated immutable assets.
- Preserve the short cache for mutable card manifests and art. [firebase.json](../../firebase.json), lines 118–150, gives general assets an immutable policy but `/assets/cards/**` a shorter policy and `/card` a no-store policy.
- Replace manual version stamping only for module graphs fully owned by the new build. Continue existing stamping for legacy pages until their dependencies have migrated.
- [scripts/stamp-version.js](../../scripts/stamp-version.js), lines 7–18, documents actual stale mobile module incidents. Its removal needs an equivalent generated-asset guarantee.
- Preserve CSP, frame restrictions, referrer policy, permissions policy, noindex headers, and checkout-specific policies when changing output paths or route handlers.
- Review each integration's allowed script, connection, frame, image, worker, font, and media origins against the final bundle and runtime behavior.
- Bundling may allow removal of some inline/eval allowances later, but React does not automatically make that safe. Audit remaining inline bootstrap code and third-party requirements first.
- Verify the served headers on preview routes, not just the configuration text.

### 11. Adapt quality checks and integration verification

- Retain current pure/domain tests, API contract tests, rendering guards, and meaningful static checks for retained pages.
- Add build validation, React-aware lint/type checks where selected, focused component interaction tests, and browser tests for critical workflows.
- Adapt [scripts/check-js.js](../../scripts/check-js.js), [scripts/check-dom-ids.js](../../scripts/check-dom-ids.js), [scripts/check-store-pages.js](../../scripts/check-store-pages.js), and [scripts/check-static-asset-refs.js](../../scripts/check-static-asset-refs.js) to the new code/output boundaries. They currently inspect ordinary JavaScript and static HTML and cannot establish React lifecycle or interaction correctness.
- The DOM-ID check documents a `/card` touch-only runtime failure despite syntactically valid code. Browser/mobile tests should preserve protection against that class of failure; see [scripts/check-dom-ids.js](../../scripts/check-dom-ids.js), lines 5–15.
- Test keyboard and touch as separate interaction modes, mobile and desktop viewports, reduced motion, loading/error/empty states, retry, and route changes.
- Verify integration lifecycles for Firebase authentication, Stripe, maps/geolocation, QR generation, media, and analytics/consent wherever used by the migrated product.
- Compare initial load, JavaScript transfer/parse cost, layout shift, responsiveness, and animation smoothness against measured baselines. Do not assume fewer source files or a React rewrite means a faster experience.

## Special constraints for the home page and `/card`

### Home page

[src/js/pages/home-entrance.js](../../src/js/pages/home-entrance.js), lines 4–23, deliberately runs before the first paint. It sets panel count, dividers, and wordmarks before revealing the entrance. The comments record a previous 150–400 ms layout correction that moved and resized content after the page appeared.

A migration must preserve:

- Initial panel visibility and dimensions before visible content appears.
- Font readiness and the capped reveal/fallback behavior.
- Hover, touch, and keyboard expansion/menu states.
- Cursor glow behavior without per-frame React rerenders.
- Reduced-motion behavior.
- Store-access focus management and the `/#store` deep-link handoff described in [src/js/pages/index.js](../../src/js/pages/index.js), lines 174–184.

Prefer initial static/prerendered markup and a small enhancement boundary. If React owns the complete page, generate a consistent initial layout and keep animation setup behind a deliberate adapter. Simply moving the current markup into a delayed client mount risks reintroducing a first-paint regression.

### Card inventory

[src/card.html](../../src/card.html), lines 508–575, defines the stage, front/back surfaces, skin control, series selection, inspect mode, and contact footer. Its controller contains pointer listeners, frame loops, asynchronous relief construction, and SVG insertion. These should be wrapped at stable lifecycle boundaries rather than rewritten as a sequence of React state changes on every frame.

The shared renderer also produces output used by the admin preview and physical cards. [tests/cardRender.test.mjs](../../tests/cardRender.test.mjs), lines 4–17 and 43–91, documents and pins that contract. Preserve the renderer and print dimensions/hashes during a UI-shell migration. Rebuilding the card art in JSX is a separate rendering change and should not happen incidentally while adopting React.

The reusable target is a card experience with controlled product selection and skin/inspect UI, plus a renderer/motion adapter. The exact visual renderer and motion math can remain ordinary JavaScript.

## Phased roadmap and acceptance gates

| Phase | Work | Gate before advancing |
| --- | --- | --- |
| 0. Scope and baseline | Complete route/product ownership map, select pilot, document current storage/API contracts, capture mobile/desktop/keyboard/reduced-motion behavior and performance. | A concrete parity checklist and measurements exist for the pilot; external application boundaries are explicit. |
| 1. Build and artifact foundation | Introduce isolated React build, generated-asset policy, preview/deploy integration, output assembly, legacy checks, and a reversible rollout mechanism. | Preview artifact retains existing products/assets; both host route mappings and critical headers work; no build step can wipe retained source/output. |
| 2. Shared bridges | Split pure helpers from browser bootstrap; add store subscription and integration lifecycle adapters; establish CSS/component contracts. | Existing tests pass; adapter mount/update/destroy behavior is verified; no duplicated state authority or React/legacy DOM ownership conflict. |
| 3. One bounded pilot | Convert one meaningful interactive boundary. `/card` is viable if the existing renderer/motion engines are retained; home is small but has sensitive initial-paint behavior. | Pilot meets parity checklist on real mobile/touch and desktop/keyboard; card print guards remain unchanged if `/card` is chosen; bundle/performance limits are met. |
| 4. Product groups | Migrate products independently, sharing stable UI primitives, services, and state adapters. Keep static/editorial pages or prerender them. | Each product's direct links, auth/API flows, state persistence, errors, integration lifecycle, metadata, and host aliases pass focused checks before rollout. |
| 5. Consolidate and remove compatibility | Remove migrated globals/controllers, obsolete stamps/checks, duplicated dependencies, and temporary adapters where no remaining consumer needs them. | No remaining page depends on removed contracts; documentation and deploy workflow match the shipped architecture; a clean checkout produces the complete artifact. |

Useful acceptance criteria across phases:

- Existing URLs and host-specific aliases continue to resolve correctly.
- Critical API, short-link, external-service, and payment routes are not consumed by client routing.
- Browser back/forward and refresh work in any scoped product app.
- No duplicate listeners, frame loops, third-party instances, or stale async updates after navigation.
- Cart/preferences/access/editorial state survives migration as intended.
- Public metadata and content remain present in delivered HTML where required.
- Mobile layout has no unintended horizontal overflow; keyboard focus and reduced motion preserve existing behavior.
- Existing print and money guards remain meaningful and pass.
- A complete build and verification workflow runs before preview/deploy, with rollback available.

## Effort and uncertainty

These are planning ranges, not implementation estimates validated by a prototype. They assume one experienced developer, stable designs/API contracts, no simultaneous redesign, no backend rewrite, and preservation of existing imperative visual engines.

| Scope | Rough planning range | Main uncertainty |
| --- | --- | --- |
| Home plus `/card` pilot, including a minimal isolated build and parity verification | 1–3 developer weeks | Initial-paint behavior, mobile animation parity, adapters/cleanup, and artifact integration. |
| Common build/artifact/state/component foundation beyond a minimal pilot | Several additional weeks as needed | How many shared contracts must support both legacy and React consumers, and how complete current verification is. |
| One substantial product workflow | Several weeks per product | Auth, asynchronous state, maps/media/payment integrations, number of views, and acceptance scope. |
| All first-party product workflows represented by the portfolio | A multi-month program | Inclusion of admin/tenant/creator/commerce flows, separate repositories, migration overlap, and product feature changes. |

Do not use page count alone to calculate effort. A static editorial page may be cheap to retain or generate; one checkout or heavily animated page can require more verification than many ordinary pages. A single portfolio-wide SPA or SSR runtime expands infrastructure work. Component conversion alone is only one part of the schedule.

Performance benefit cannot be promised without comparing real builds. React adds a runtime and a build dependency; code splitting, loading discipline, image policy, and retained animation architecture determine the actual result. Backend latency and large assets remain separate problems.

## Repository conventions to revise for a future authorized migration

Current instructions deliberately prefer static HTML and vanilla JavaScript:

- [CLAUDE.md](../../CLAUDE.md), lines 37–43, prohibits introducing a build step for existing pages and says Kutz is the only React app.
- [AGENT.md](../../AGENT.md) describes direct deployment of `src` and prohibits a build step.
- [ENGINEERING-IDENTITY.md](../../ENGINEERING-IDENTITY.md), lines 8–31 and its pattern discussion, defines the no-framework architecture and current layering.

When migration is authorized, revise these documents to describe the selected boundaries, allowed React entrypoints, component ownership, source versus generated output, compatibility contracts, build/deploy commands, and verification gates. Keep useful constraints: one source per concern, services without DOM access, reusable components, mobile/accessibility requirements, API/price authority, and integration verification.

Also update [PAGE-MAP.md](../../PAGE-MAP.md), [MODULE-MAP.md](../../MODULE-MAP.md), [README.md](../../README.md), relevant product guides, and the canonical deploy guide as each phase ships. Remove stale assertions rather than leaving contradictory stacks for future agents to interpret.

The present request is analysis. These conventions have not been changed, and this document does not approve implementation or deployment.
