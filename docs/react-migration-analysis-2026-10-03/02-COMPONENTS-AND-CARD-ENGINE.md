# Components and the /card engine

Date: 2026-10-03. Status: analysis only; no application changes proposed here have been implemented.

This document analyzes the local frontend implementation of `kaayko.com/card` and the component boundaries that could support a React conversion. It is part of the broader analysis of `kaayko.com` and the products represented in its card catalog. It does not establish that the entire destination application for each product has been inspected or converted. Relative source links are portable from this document's directory; line references describe the source inspected on this date.

## Assessment

Proper React components are possible, and a considerable amount of reusable logic already exists. The strongest additional benefits are explicit state ownership, predictable mount/unmount behavior, and reuse of the product presentation on additional screens. React does not automatically improve the card's visual fidelity, animation speed, SEO, or the ease of adding a product: the existing page is already data-driven.

The recommended initial approach is a React page/component wrapper around the existing renderer and graphics engine, with a lifecycle adapter that can be started and disposed safely. A simultaneous rewrite of the SVG renderer, print layout, physics, and page UI would combine several separate risks without a corresponding immediate benefit.

The complexity of `/card` is mainly in its interaction and graphics controller. Although the visible interface is small, [pages/card.js](../../src/js/pages/card.js) has 767 lines and mixes data loading, selection, events, rendering, relief composition, timing, animation, preference persistence, and accessibility updates. The HTML has 587 lines, largely styling and comments. These are observations of the inspected source, not effort estimates.

## Existing reusable structure

The word “component” applies to several existing functions and modules in the architectural sense, but they are not React components with React-controlled props, rendering, and lifecycle.

| Existing unit | Current responsibility | Proposed migration treatment |
| --- | --- | --- |
| `front(card, options)` and `back(card, brand, options)` | Generate inline SVG from a product record | Retain initially and wrap in `CardFace` |
| `PRINT` and engraved skin functions | Separate print appearance from the optional web skin | Retain immutable configuration and functions |
| `attitude.js` | Spring, angle, and rotation calculations | Reuse calculation functions |
| `lamp.js` | Lighting calculations independent of DOM updates | Reuse calculation functions |
| `emboss.js` | Compute and cache artwork relief; create canvases | Retain behind a browser-only graphics adapter |
| `relief.js` | Attach fingertip readers and optional haptics to an SVG face | Retain attachment behavior with effect cleanup |
| `morph.js` | Animate the skull/rose control on a canvas | Retain with an explicit cancellation/disposal contract |
| `pages/card.js` | Own the page and orchestrate all the above | Split declarative UI state from the imperative visual engine |
| `card.html` | Page structure, static controls, and styling | Convert structure to JSX and define route/component style boundaries |

Source evidence:

- [render.js](../../src/js/cards/render.js), lines 1–13, explicitly describes a shared renderer for the public card, admin preview, and print sheet. `front` starts at line 223 and `back` at line 279.
- [render.js](../../src/js/cards/render.js), lines 26–85, defines the print skin separately from the fixed physical geometry.
- [attitude.js](../../src/js/cards/attitude.js), exports including `rest`, `smoothDamp`, and `step`, and [lamp.js](../../src/js/cards/lamp.js), including `lightFace` at line 170, already isolate reusable arithmetic.
- [admin preview](../../src/admin/views/cards/cards.js), line 20 and lines 88–89, imports and uses the same `front`/`back` renderer.
- [pages/card.js](../../src/js/pages/card.js), lines 666–700, supplies the current product and skin to the shared renderer and updates the page's controls and caption.

React would make the control UI declarative, but reusable geometry, API contracts, assets, and calculation functions can remain ordinary JavaScript modules.

## Catalog and rendering flow

The inspected [fallback catalog](../../src/assets/cards/index.json), lines 5–102, contains six product records:

| Catalog slug | Display name | Destination recorded in the fallback |
| --- | --- | --- |
| `paddlingout` | Paddling Out | `https://kaayko.com/paddlingout` |
| `stories` | Stories | `https://kaayko.com/stories` |
| `forge` | Forge | `https://kaayko.com/forge` |
| `kortex` | Kortex | `https://kaay.link` |
| `kaayko` | Store | `https://kaay.store` |
| `alumni` | School | `https://kaay.school` |

Each record supplies identity, copy, URL, accent, artwork, a description, and facts. There is one shared visual chassis rather than six separate page implementations.

The runtime flow in [pages/card.js](../../src/js/pages/card.js) is:

1. Lines 703–712 fetch the live API's `/cards` endpoint and receive cards and brand data.
2. Lines 713–719 fall back to `/assets/cards/index.json` when the API fails.
3. Lines 455–464 draw selection markers from the resulting series.
4. Lines 666–700 select a record, build the front and back, generate the QR from the current URL, update the product link and stock caption, update selection/focus state, schedule relief, attach readers, and remeasure layout.

No replacement backend is inherently required by a React conversion. The live API is the first source of copy; the inspected static file is a fallback, not proof that the live catalog currently has exactly the same content.

## Proposed hierarchy

The following names and boundaries are proposals, not existing React components or a committed implementation plan.

```text
CardShowcase
├── SkinToggle
│   └── ModeMorphCanvas
├── CardStage
│   ├── CardFrame
│   │   ├── CardFace(front)
│   │   └── CardFace(back)
│   ├── SeriesNavigation
│   ├── ProductLink
│   ├── StockCaption
│   └── InspectToggle
└── BrandContactFooter

Supporting hooks/adapters
├── useCardsCatalog        → live API, fallback, loading/error/empty states
├── useSkinPreference      → safe localStorage access and preference state
└── useCardEngine          → owned refs, events, frames, relief, readers, cleanup
    ├── shared SVG renderer
    ├── attitude and lighting calculations
    ├── browser relief/emboss adapter
    └── cancellable mode morph adapter
```

`CardShowcase` would own low-frequency user-visible state such as selected product, skin, flip, and inspect mode. Physics state, pointer coordinates, lamp parameters, spring velocity, and frame timing belong in engine objects or refs. Splitting every decorative `<i>` layer into an independent React component would add overhead without a useful independent contract.

React and the graphics adapter need a clear ownership boundary. If the adapter owns the generated SVG, relief canvases, and frame-level styles inside a host element, React must not also reconcile those same children or styles. Changes of product or skin should be passed through an explicit adapter update method or managed effect.

## Required conversion work

### 1. Replace singleton DOM initialization

[pages/card.js](../../src/js/pages/card.js), lines 30–52 and 397–401, obtains fixed document IDs and creates module-level state at import time. The page assumes one card surface exists and remains present for the visit.

React integration requires component refs, instance-specific state, and initialization after the elements are mounted. Event handlers should receive the current selected record/state without stale closures. Document-wide mutations such as `document.documentElement.dataset.skin` at lines 349–352 need an explicit route-level owner and restoration policy when navigating away.

### 2. Define setup and complete disposal

The main animation loop at [pages/card.js](../../src/js/pages/card.js), lines 137–159, recursively schedules frames. Resize is attached at line 52; global pointer handlers are attached at lines 294–300. The controller has no complete page-level destroy function.

The adapter must track and dispose:

- Main and nested animation frames.
- Relief, reader, swipe-reset, and crossfade timeouts.
- Window, card, and navigation event listeners.
- Pointer capture and an active inspect gesture where applicable.
- Fingertip readers and any reader-generated visual state.
- In-flight catalog requests and late results after unmount or selection changes.
- Pending emboss/relief work and stale callback writes.
- Mode morph animation and its canvas/control state.

[relief.js](../../src/js/cards/relief.js), lines 252–258, already returns a detach function. [pages/card.js](../../src/js/pages/card.js), lines 489–524, uses sequence and product checks to avoid some stale relief work; preserve that protection and extend it to the component lifecycle. [morph.js](../../src/js/cards/morph.js), lines 167–195, returns `play` and `busy` but no cancellation method. It needs an explicit disposal/cancellation contract before safe repeated mounting.

Initialization and disposal should tolerate React's development-time effect setup/cleanup cycles and ordinary route remounts without duplicated listeners or animation loops.

### 3. Preserve frame-level rendering behavior

The graphics engine should continue writing transforms and opacity directly to refs it owns. Calling React state setters for every pointer movement or animation frame would create unnecessary reconciliation work and risk rebuilding carefully prepared visual layers.

[pages/card.js](../../src/js/pages/card.js), lines 56–69, records historical WebKit observations: inherited custom-property updates caused expensive filtered-SVG repaints; direct layer styles reduced that cost; zero-opacity layers could be discarded; scaling could trigger rerasterization. [emboss.js](../../src/js/cards/emboss.js), lines 4–18, explains the replacement of repeated SVG-filter operations with cached bitmap relief. [card.html](../../src/card.html), lines 177–243, documents compositor-oriented layers and phased insertion.

These numbers are historical comments in the repository. They were not freshly benchmarked during this analysis. They identify behaviors to preserve and remeasure, not current performance guarantees. Safari/iPhone testing is required during migration; desktop Chrome alone would not validate these constraints.

### 4. Preserve the print renderer and hashes

[render.js](../../src/js/cards/render.js), lines 10–13, defines 1050×600 units as a physical 3.5×2-inch card and warns against changing the grid based on screen appearance. The renderer is shared with admin previews and print output.

[cardRender.test.mjs](../../tests/cardRender.test.mjs), lines 4–18 and 66–91, pins each front and back by hash. Those guards should remain unchanged during an initial React wrapper migration. A JSX rewrite can alter serialization and print output even when the browser looks similar. Retaining the renderer avoids forcing unrelated physical output changes into a UI migration.

### 5. Separate pure modules from browser modules

The SVG renderer is close to a pure data-to-string function, but [render.js](../../src/js/cards/render.js), lines 87–88, imports `esc` from `kit.js`. [kit.js](../../src/js/kit.js), lines 11–16, imports the global-producing `util.js` and reads `window.KaaykoUtil`. [util.js](../../src/js/util.js), lines 82–89, performs DOM work and assigns a global at import time.

The existing tests need browser-shaped stubs for this dependency: [cardRender.test.mjs](../../tests/cardRender.test.mjs), lines 33–41. Extract pure escaping and other pure helpers from browser initialization so rendering can be imported cleanly in tests or a server/prerender environment. Browser-only modules such as canvas relief, haptics, and DOM measurement should be loaded or called from client effects/adapters.

Server rendering is a separate architectural choice. React alone does not supply it, and it is not a prerequisite for a first client-side component wrapper.

### 6. Replace global dependencies and preserve asset contracts

[pages/card.js](../../src/js/pages/card.js), lines 436–443, calls the global `qrcode` function. [card.html](../../src/card.html), lines 584–585, loads the vendored generator as a classic script before the module. A React build needs an explicit module/vendor adapter contract for QR generation.

Current `/js/...?...` module URLs, cache stamping, public art URLs, and fonts must be addressed by the broader build migration. [stamp-version.js](../../scripts/stamp-version.js), lines 28–40, lists the card HTML, controller, and engine modules that currently receive manual version stamping. Bundled assets must retain reliable deployment cache invalidation. Public art paths used by card records and the admin preview must remain valid or be migrated consistently.

### 7. Scope styles and make repeated instances safe

The page stylesheet in [card.html](../../src/card.html), lines 32–72 and 129 onward, uses global `:root`, `html`, `body`, `.card`, and `.face` selectors. Decide which tokens belong to the global design system and which styles belong to this route. Component reuse should not leak card-specific body styles into other products.

Engraved SVG filter IDs are unique per product and face: [engraved.js](../../src/js/cards/skins/engraved.js), lines 229–232. [engravedSkin.test.mjs](../../tests/engravedSkin.test.mjs), lines 143–151, validates that scope. Two instances of the same product and face would still need an instance namespace. Crossfades that temporarily keep two equivalent SVG trees alive also need consideration. Use an explicit stable instance identifier for SVG definitions and references without disturbing the retained print output contract.

### 8. Preserve accessibility and define fallback states

The current page has meaningful interaction contracts:

- Card activation via Enter/Space: [pages/card.js](../../src/js/pages/card.js), lines 304–311.
- Selection radiogroup, selected tab stop, and focus movement: lines 455–464 and 687–690; arrow/Home/End navigation at lines 724–732.
- Skin and inspect control labels/pressed state: lines 189–194 and 349–359.
- Reduced-motion behavior: lines 287–301 and 330–332.
- Safe storage access: lines 344–347.
- Swipe/inspect/reader gesture distinctions: lines 623–663 and 734–755.
- Haptic fallback to a visible fingertip trace: [card.html](../../src/card.html), lines 466–470, and the browser capability gate in [relief.js](../../src/js/cards/relief.js).

React can make these attributes and labels derive from one state value, reducing opportunities for UI/state drift. It does not make them correct automatically. Verify which face is accessible during flipping/inspection and prevent decorative layers from becoming announced content.

Both failed data sources currently result in an empty series and a silent return at [pages/card.js](../../src/js/pages/card.js), line 721. Add deliberate loading, empty, unavailable, and retry states during conversion. Validate the received record shape before accessing required fields such as `url`, rather than relying solely on the current API/fallback contents. Preserve the fallback catalog and safe private-storage behavior.

## Migration parity checklist

This is a proposed acceptance checklist for future implementation; no checks below have been executed against a React version.

- [ ] Every product from live data renders with correct front/back copy, art, product URL, and series position.
- [ ] API failure loads the static fallback; failure of both sources yields a useful visible state.
- [ ] Loading, empty catalog, malformed record, and retry behavior are explicit.
- [ ] Print renderer hashes and geometry tests pass without repinning for incidental UI conversion.
- [ ] Admin preview continues to use the shared renderer successfully.
- [ ] QR destination is generated from the selected record's current URL and scans successfully.
- [ ] Pointer tilt, click flip, keyboard flip, inspect drag/release, and nearest-face settling retain their behavior.
- [ ] Horizontal swipe changes the product without accidentally flipping the card or conflicting with inspection/readers.
- [ ] Radio arrow/Home/End behavior, selected tab stop, focus movement, labels, and pressed state remain correct.
- [ ] Reduced motion produces readable content and respects the preference throughout relevant interactions.
- [ ] Skin preference survives reload and inaccessible localStorage degrades safely.
- [ ] Artwork/relief loads do not update an unmounted or superseded instance.
- [ ] Quick product/skin changes do not leave old faces, timers, readers, or visual layers attached.
- [ ] Navigating away and back, development effect cycles, and repeated mount/unmount do not duplicate loops or listeners.
- [ ] Multiple card instances do not collide through document IDs, SVG filter IDs, shared mutable state, or styles.
- [ ] Mobile layout, text wrapping, card centering, touch action, safe-area spacing, and visual trace remain legible.
- [ ] Safari/iPhone and desktop browser measurements confirm acceptable frame timing, switch timing, and memory use.
- [ ] Content remains readable when optional polish or haptics fail.

Existing calculation and visual-contract tests in [cardRender.test.mjs](../../tests/cardRender.test.mjs), [engravedSkin.test.mjs](../../tests/engravedSkin.test.mjs), [attitude.test.mjs](../../tests/attitude.test.mjs), and [lamp.test.mjs](../../tests/lamp.test.mjs) should be retained. They cover important contracts but do not substitute for browser-level migration checks.

## Benefit and cost boundaries

For `/card` alone, the benefit is moderate: its data-driven renderer and engines are already reusable. React becomes more valuable when the same presentation appears on home sections, comparison pages, previews, or future product tools, and when navigating between those screens without leaving the application is an intentional requirement.

The conversion does introduce a frontend build/runtime and lifecycle integration work. The graphics controller needs careful restructuring despite the small visible UI. A wrapper retaining the existing renderer and calculations limits this risk. An equivalent vanilla lifecycle refactor could solve several cleanup and modularity concerns without React; selecting React is therefore an architecture decision across the broader product surfaces, not a requirement imposed by this card.

Adding a seventh product already requires mainly a data record and appropriate art/configuration. React by itself will not substantially reduce that work. React also does not automatically improve SEO; [card.html](../../src/card.html), line 9, currently declares `noindex, nofollow`. Any indexing policy change is separate from framework selection.

## Sources and uncertainties

This document is based on the local source files linked above, inspected on 2026-10-03. The catalog contents described here are the checked-in fallback. Live API content may differ. Comments mentioning five or eight cards in older portions of the source are stale relative to the six-record fallback and current print test catalog; use data rather than those comments as the count authority.

The current code's historical performance measurements were read, not reproduced. Existing tests were inspected for their contracts; this component analysis did not run a new benchmark or build a React prototype. Component names, adapter contracts, state boundaries, and the checklist are proposals. No duration or cost estimate is asserted from line counts alone.
