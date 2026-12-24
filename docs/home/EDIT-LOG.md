# kaayko.com home page: edit log

Every change to the landing page gets an entry here, newest first. Since 22 Oct
2026 the page is the card: `src/index.html` and `src/js/pages/card.js` with
`src/js/cards/`. The split landing the entries below describe now lives at
`src/archive/home-2026.html` (served at `/archive/home-2026`), still driven by
`src/js/pages/home-entrance.js`, `src/js/pages/index.js` and `src/fonts/home/`.
Each entry records what changed, why, the commit, whether it is live, how it was
checked, and how to undo it.

---

## 2026-12-24 · Forge: one page, the gallery and the code

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 24 Dec 2026
- **Why:** Rohan: remove the kaayko.com/forge landing page, make the gallery the Forge page,
  and give it the same font treatment as About.
- **What:** `src/forge.html` is now the gallery plus a Code section, on `css/brand.css`
  (Plus Jakarta Sans). The old two-door landing page and `src/forge-gallery.html` are gone;
  `/forge-gallery` and `/forge-gallery.html` redirect (301) to `/forge`. The ten cards still
  turn over to the exact prompt, with Copy the prompt and Copy the command. The essays and
  the test and speed figures are gone; the FLUX.1 [dev] "shown and not sold" line stays.
  Footer is the brand one, like About. The sitemap lists `/forge` only.
- **kaay.store:** later the same day, `/forge` and `/forge-gallery` there redirect (301) to
  `kaayko.com/forge`, so there is one Forge page.
- **To undo:** revert this commit, deploy.

## 2026-12-24 · About: the same four services as the home page, 60% fewer words

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 24 Dec 2026 (kaayko.com only)
- **Why:** Rohan: "About has too many words, shows options that we don't show on home page.
  Cut it down by 50%, show for true services we offer and do not be AI slop in writing."
- **What:** `src/about.html`, about 357 words to 142. Paddling Out, Forge, kaay.link and Store,
  in the home cards' order, each with its name, what it does, and one button. The Store
  section is no longer behind the `store` switch. Gone: Stories, the "Why" questions, the
  notes, and the extra links (Methodology, Scouts, Add a spot, the Forge code, Take a card).
  The life jacket line, the live scores and the Forge pictures stay. Descriptions and
  JSON-LD name the same four.
- **Keep it so:** say what a thing is and does. No aphorisms, no rhetorical questions. If a
  home card is added or removed, change this page too.
- **Stories:** the pages are still up at `/stories` and in the sitemap, but nothing on the
  home page or About links to them now.
- **To undo:** revert this commit, deploy.

## 2026-12-24 · Privacy: the Key Point is accurate, and Kortex is kaay.link

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 24 Dec 2026 (kaayko.com only)
- **Why:** the Key Point said "we do not sell or share it" while Third-Party Services lists
  who data is shared with. Rohan approved the new wording ("Fix the wording").
- **What:** `src/privacy.html`, words only. Key Point: "We keep only what we need, we say
  exactly how long we keep it, and we never sell it. We share it only with the services that
  run Kaayko, listed below." The product is "kaay.link", as on the home card and About. The
  signed-in app is "the kaay.link console (Kortex)": PostHog runs only there, so do not
  shorten that to "kaay.link". Last updated: 24 December 2026.
- **To undo:** revert this commit, deploy.

## 2026-12-24 · Privacy matches About; the shared look is one stylesheet

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 24 Dec 2026 (kaayko.com only; kaay.store serves its own)
- **Why:** Rohan: "privacy is out of shape too. consistency?" It still had the old serif
  italics, spaced gold capitals and centred title that About had just dropped.
- **What:** new `src/css/brand.css` holds what About and Privacy share (type, header, opening,
  buttons, footer, the two columns), moved out of `about.html`, which looks the same as before.
  `src/privacy.html` uses it: section names on the left, staying beside long text; the text
  on the right; one column on a phone. The heading icons are gone. The page no longer
  loads the store's stylesheets, which had it scrolling inside a fixed-height box.
- **Policy wording:** unchanged, checked word for word. Added: the header's Contact link, and
  "We do not sell your personal information." at the top, repeated from Third-Party
  Services. The date stays 12 Nov 2026.
- **Order:** also unchanged. "Kaayko Scouts" and "Kortex scan data" sat in the same block as
  Third-Party Services; they are retention rules and now belong to Data Retention above them.
  All `#` links still work.
- **To undo:** revert this commit, deploy.

## 2026-12-24 · About: one modern typeface, and the five questions lead

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 24 Dec 2026 (kaayko.com only; kaay.store serves
  `store-about.html` at `/about`). Rohan approved the preview first.
- **Why:** Rohan: "horribly out of tune and I dislike the font. I need modern font and also
  content with its placement should be truly aesthetic." Three things caused it: Bebas Neue
  capitals over Cormorant italics over 11px spaced gold labels; every product in the same
  stack of boxes and rules; and the best lines on the page (the "Why…?" questions) in small
  italics at the very bottom.
- **What:** `src/about.html` only.
  - **Type:** Plus Jakarta Sans for everything, footer and spot cards included, as on
    kaay.link. The shared token sheet, footer.css and PaddleCard.css are untouched; the page
    overrides them in its own `<style>`.
  - **Order:** "Why?", then each product under its own question from the old closing
    paragraph: name, question, answer, links, one note, beside its home page card art.
    Two columns shared down the whole page; one column on a phone.
  - **Words:** about 570 to about 355 on screen. Every product and link stays, and Kaayko Scouts is
    now linked on the page itself (it was only in the no-JavaScript copy).
  - **Wrong or stale copy gone:** "Each month we pick up to ten new spots" (ended 6 Nov),
    the store's "invite-only" and "ask for a code", "That last number is a failure" (no
    number was on the page), and pictures "drawn on the machine this page is served from".
  - **Markup:** the page is plain HTML now. It used to be written twice, once for crawlers
    and once in a script. Only the four live spots need JavaScript; if scores do not load,
    that strip goes away.
  - **Head:** new descriptions; title, canonical, `#founder`, `#organization` unchanged.
- **Store:** the section is written but hidden, as before, by `store: false` in
  `js/site-features.js`. To show it, remove `data-feature="store"` from the section.
- **To undo:** `git checkout 7da2f46 -- src/about.html`, commit, deploy.

## 2026-12-24 · The card words no longer change in front of you

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 24 Dec 2026 (kaayko.com and kaay.store)
- **Why:** the page draws `assets/cards/index.json` first and swaps in Firestore's words
  when the API answers. Rohan had reworded three cards in the admin, so every load showed
  the old line for 0.2 to 0.6 s and then the new one.
- **What:** `index.json` and the JSON-LD card list carry the live words. New
  `scripts/sync-cards.js`: `npm run cards` copies the live words in, `npm run cards-check`
  fails when they differ, and `firebase.json` runs that check before every deploy of
  either site. The link under the card drops a trailing slash (`kaay.store/`).
- **After rewording a card in the admin:** `npm run cards`, re-pin `tests/cardRender.test.mjs`,
  commit, stamp, deploy. Until then the flash is back.
- **To undo:** revert this commit, `npm run stamp`, commit, deploy both sites.

## 2026-12-22 · Four cards: Stories and School are off the page

- **Commit:** the commit carrying this entry
- **Live:** see the Hosting release history, 22 Dec 2026 (kaayko.com and kaay.store)
- **Why:** Rohan asked for both cards to go. School (kaay.school) was taken offline the
  same day, so every link to it was dead.
- **What:** `kaaykocards/stories` and `kaaykocards/alumni` are `live: false` in Firestore
  (hidden, not deleted) and the other four are numbered 1 to 4. The offline copy
  (`assets/cards/index.json`), the plain-link list, the meta descriptions and the JSON-LD
  match. The 404 page deals the same four. School is also gone from About, the 404 list
  and the Kortex link builder; `/alumni` and `/karma` now go to `/` (302, so they can
  change again). The Stories pages, and Stories on About, are untouched.
- **To undo:** set `live: true` on the two documents and `n` back to paddlingout 1,
  stories 2, forge 3, kortex 4, kaayko 5, alumni 6; revert this commit; deploy both sites.

## 2026-11-26 · The page no longer drags or selects under a finger

- **Commit:** the commit carrying this entry
- **Live:** see the commit after this one, or the Hosting release history, 26 Nov 2026
- **Why:** Rohan reported an over-scroll problem on phones. Measured in iOS 26.5
  Safari (iPhone 17 Pro simulator, frames captured mid-drag): a finger anywhere
  off the card dragged the whole one-screen page about 60pt down or up and let it
  spring back, the header sliding under the status bar. A resting finger also
  selected "Why not?" or the caption and raised Copy / Find Selection / Translate.
- **What:** `src/index.html`, CSS only. `html { overscroll-behavior: none }`.
  `overflow-x: hidden` removed from `body`: with the root at `clip` it made the
  body its own scroll box (overflow-y computed to auto). `.room` is
  `user-select: none`. No JS, no layout change.
- **Checked:** same simulator, same drag (hold 3 s, pull down 200pt, hold, push up,
  hold), ten frames a second apart: the page does not move and nothing selects.
  Browser pane: 320x568 and 1024x768 fit with no scroll; 667x375 (phone on its
  side) still scrolls its 89px to the footer. No console errors.
- **To undo:** `git revert` this commit and deploy both sites.

## 2026-11-09 · The search listing says what Kaayko does; Privacy is noindex

- **Commits:** `6024d44` (the change), the commit carrying this entry (sitemap, 36 URLs)
- **Live:** yes, kaayko.com and kaay.store, 9 Nov 2026
- **Why:** Rohan called the Google result unimaginative. The title was six internal
  names ("Paddling Out, Stories, Forge, Kortex, Store & School") and the description
  described the page layout ("Six things Kaayko runs, one card each"). Privacy Policy
  held one of the six sitelink slots ahead of Paddling Out and the Store.
- **What:** `<head>` only, nothing visible on the page. Title "Kaayko — Paddle
  forecasts, art printed to order, smart QR links". Description, `og:` and `twitter:`
  copies: "Know if the water is worth it before you drive. Forecasts for lakes
  paddlers pick, stories from the water, art printed to order, QR codes you can change
  after printing, and alumni software for schools." Rohan picked this wording (option A
  of two). The WebSite node gains `alternateName` ["Kaayko Paddling", "kaayko.com"].
- **Privacy:** `src/privacy.html` is `noindex, follow` and out of
  `scripts/generate-sitemap.js`. There is no sitelink demotion tool any more; noindex
  is the only way to free the slot. `/store/privacy` is a different page and unchanged.
- **Known limit:** the description is 201 characters and Google cuts at roughly 155,
  so the listing ends near "QR codes you can change after…". The alumni clause is the
  part that gets cut.
- **Not ours to change:** two of the six sitelinks were alumni.kaayko.com pages, which
  301 to kaay.school since the same day and drop out on recrawl. Store, Kortex and
  School cannot be kaayko.com sitelinks while the home card links them to kaay.store,
  kaay.link and kaay.school: sitelinks only come from the same host.
- **Checked:** `npm run verify` (190 tests); `verify-seo.js` shows only the standing
  "generated spot pages are stale" finding, which is deliberate. Live with curl: new
  title, description and alternateName on kaayko.com/, `noindex, follow` on /privacy,
  36 sitemap URLs with no /privacy; 200 on eight kaayko.com pages, four kaay.store
  pages and kaay.link. `npm run browser-check` on production: 61/61, phone and desktop.
- **Undo:** `git revert --no-edit 6024d44`, commit, `node scripts/generate-sitemap.js`,
  commit, then `firebase deploy --only hosting:kaaykostore,hosting:kaay-store`.

---

## 2026-10-22 · Follow-up: the card is centred; contact moves to About and Privacy

- **Commits:** `a61f106` (the change), `983de6b` (module stamp)
- **Live:** yes, kaayko.com and kaay.store, 22 Oct 2026
- **Why:** the card sat 80px above centre on a 1440×900 desktop and ~155px on a
  375×812 phone. The room centred card + marks + caption + Inspect together
  between the header and footer, so the card always rode high.
- **What:** the room is three rows — header, card, everything below — with the
  outer two equal (`1fr auto 1fr`) and equal top/bottom padding, so the card is on
  the screen's centre. Its width is capped by height from measured row sizes
  (183–221px below it), short desktop screens (≤820px tall, fine pointer) close up
  the row below instead of shrinking the card, and screens ≤500px tall (landscape
  phones) put the card under a smaller header and let the rest scroll. The caption
  `<p>` lost its default 28px of margin and the stock line collapses when empty
  (colour set). Footer: YouTube · About · Privacy, centred; help@kaayko.com removed.
- **About:** a labelled Contact block, `/about#contact` — questions, orders, press,
  partnerships — with the mailto button (44px). Take a card / YouTube stay below it.
- **Privacy:** every help@kaayko.com is a mailto link (the CCPA/GDPR one pre-fills
  "Privacy Request"), Contact (`/privacy#contact`) covers all inquiries, the Store is
  no longer called "invite-only" (that gate was retired Sep 2026), Last updated
  22 Oct 2026.
- **Checked:** card centre offset measured with getBoundingClientRect, colour and
  engraved: 1920×1080, 1440×900, 1366×768, 1366×657, 1280×720, 1280×650, 1024×768,
  768×1024, 390×844, 375×812, 375×667, 360×740 all 0px with no scroll; 320×568 2px
  (4px scroll); landscape 740×360 / 667×375 card fully in the first screen, 23–28px
  below centre. On the preview channel: /card 301, all six cards centred as dealt,
  flip, Inspect, footer links land on /about and /privacy with #contact present;
  `npm run verify`, no new verify-seo findings, `npm run browser-check` on the
  preview and on production.
- **Undo:** `git revert --no-edit 983de6b a61f106`, `npm run stamp`, commit, then
  `firebase deploy --only hosting:kaaykostore,hosting:kaay-store`.

---

## 2026-10-22 · The card is the home page

- **Commits:** `df677f7` (the move), `adcd5c6` (module stamp), `4d27e80`
  (browser-check follows the old landing to the archive)
- **Live:** yes, kaayko.com and kaay.store, 22 Oct 2026
- **What:** `src/card.html` became `src/index.html`; the old landing moved to
  `src/archive/home-2026.html`, kept as it was except: `noindex`, no canonical, no
  schema.org graph, title "the old landing (archived)", and its Inventory link
  (`/card`) became Today (`/`). The new `/` carries the canonical, Open Graph and
  the entity `@graph` the old one had, and is indexable (the card was `noindex`).
- **Redirects:** `/card`, `/card.html` → 301 `/` on kaayko.com, and → 301
  `https://kaayko.com/` on kaay.store (its `/` is the shop). Query strings survive.
  The no-store Cache-Control header that was on `/card` is now on `/` and `/index.html`.
  kaay.store ignores `**/archive/**`, so it never serves the old landing.
- **Footer:** help@kaayko.com, then YouTube · About · Privacy (the old landing's
  footer minus Inventory, which pointed at this page). Each link is 44 px tall.
- **Also repointed:** About (Take a card, footer Inventory → Home), 404 (one
  link to the deck), shipping's "Back to the cards" (absolute `https://kaayko.com/`,
  because on kaay.store `/` is the shop), sitemap lastmod, `stamp-version.js`,
  `check-store-pages.js`, `browser-check.mjs`, PAGE-MAP, MODULE-MAP.
- **Not changed:** order emails in kaayko-api still link `kaayko.com/card`; the 301
  carries them. The `/#store` invite modal is not on the new home — the store gate
  was retired in Sep 2026 (`secretStore.js` returns early), so nothing bounces there.
- **Checked:** `npm run verify` (all checks, 170 tests); `verify-seo.js` has no
  findings that HEAD did not already have; curl of every redirect and header on a
  preview channel and then on both live domains; browser pane at desktop, 375 px
  touch and 320×568 (card drawn, no sideways scroll, footer fits); `npm run
  browser-check` 48/48 on the preview channel and on production.

### To undo

```
cd ~/Kaayko_v6/kaayko
git revert --no-edit 4d27e80 adcd5c6 df677f7
npm run stamp && git commit -qam "Stamp after undoing the card home page"
firebase deploy --only hosting:kaaykostore,hosting:kaay-store
git push
```

Or instantly: Firebase console → Hosting → kaaykostore and kaay-store → release
history → roll back to the release before 2026-10-22.

---

## 2026-10-03 · Follow-up 2: the scramble starts scrambled

- **Commit:** `1905751` (on top of `d76d16e`)
- **Live:** kaayko.com and kaay.store.
- **Found by:** the before-and-after filmstrip of the live site. On a fast phone, one
  frame showed the finished headlines just before they scrambled. The overlay was
  created holding the final text, and only got random letters on the first tick 38 ms
  later.
- **Change:** `home-entrance.js` fills the overlay with random letters in the same step
  that creates it.
- **Checked:** a frame check (any headline readable before its scramble ends) flagged
  the live site before the fix 3 of 3 times. After the fix: 0 of 9 on the preview and
  0 of 6 on live (phone fast ×3, phone 4G, desktop, landscape), with one headline size
  throughout and only entrance transitions.

---

## 2026-10-03 · Follow-up: the layout can never paint before it is placed

- **Commit:** `d76d16e` (on top of `9184643`)
- **Live:** kaayko.com and kaay.store, after preview channel `home-entrance`.
- **Found by:** the first recording of the live site after `9184643`. The headlines
  shrank again on desktop. The browser had painted the parsed panels while the blocking
  `home-entrance.js` was still downloading (paint at 224 ms, script at 236 ms), so the
  old layout was painted and the correction animated. The preview runs had only been
  lucky with timing.

| File | Change |
|---|---|
| `src/index.html` | `home-entrance.js` loads in `<head>`, and a one-line inline call straight after `#pg-home` runs it, so nothing between the panels and their layout waits on the network. Headlines are hidden until `.is-placed` (CSS, with a 3 s no-JavaScript fallback). Headline size transitions apply only under `#pg-home.is-in`. `.is-placing` switches all transitions off while the layout is built. |
| `src/js/pages/home-entrance.js` | Now `window.KaaykoHomeEntrance(home)`. It adds `.is-placing` first, builds and veils, adds `.is-placed`, forces one style pass (`home.offsetWidth`), then lifts `.is-placing`. Chrome sometimes computes styles mid-script, which had given dividers a "before" position and headlines a "before" colour to animate from (2 of 3 fast-phone runs). |

**Checked:**
- 12 cold loads on the preview (5 phone fast, 3 desktop, 2 phone 4G, 2 landscape),
  then 6 on live (desktop, phone fast, phone 4G, two each).
- Every run: the panel count is set before the first paint, "Paddling Out" has a single
  size (50.4 px desktop, 28.8 px phone, 29.5 px landscape), and the only transitions are
  the divider draw, the wordmark fade and the touch subheadings.
- CLS at most 0.0018.
- Hover (desktop) and tap open/close (phone) re-tested, with no console errors.

---

## 2026-10-03 · One entrance instead of a page correcting itself on load

- **Commit:** `9184643`
- **Live:** kaayko.com and kaay.store, after preview channel `home-entrance`.

### Why

Rohan: "individual ones are fine but collectively when screen loads it feels glitchy."

Recorded cold first visits in headless Chrome, frame by frame, at desktop 1440 px,
phone 390 px (fast and throttled 4G) and phone landscape. The page painted before
its script ran, so:

- the headlines painted at twice their size, broken mid-word ("PAD / DLIN / G / OUT");
- one divider painted in the middle;
- 150–420 ms later the script set the panel count and added the other dividers;
- the hover transitions then animated that correction: headlines shrinking 104 → 50 px
  (phone 58 → 29 px), a divider sliding, dividers fanning out of a stack with three
  "kaayko" wordmarks drawn over each other on phones;
- the letter-scramble ran on top while the sizes were still changing, so random letters
  rewrapped every 38 ms ("Paddling Out" went 4, 2, 3, 1 lines tall);
- the Google web fonts swapped in after the first paint (on 4G, mid-animation);
- the designed entrance (dividers draw in, wordmarks fade at 880 ms) never ran, because
  `.page` already had `active` in the HTML.

### What changed

| File | Change |
|---|---|
| `src/js/pages/home-entrance.js` (new) | A blocking classic script placed straight after `#pg-home`. Before the first paint it removes disabled panels, sets `data-panels`, creates one divider and one wordmark per division, positions them, and sets each section's `aria-label`. Then it runs the entrance in two cues: `.is-in` on the first painted frame (dividers draw, wordmarks follow), and `.is-lit` once the fonts are loaded (headlines resolve from scrambled letters; on touch screens the subheadings rise in). The scramble runs in an overlay over the real headline, which holds its box while transparent, one unbreakable line per real line, so nothing resizes or rewraps. Fonts wait at most 1.5 s, and the page is fully shown by 3 s whatever happens. With reduced motion the page simply appears finished. Exposes `KaaykoHome.place()`. |
| `src/js/pages/index.js` | The panel removal, divider engine, `wrapLabel` and scramble moved to `home-entrance.js`. `updateSeam` now calls `KaaykoHome.place()`. The `menus` filter tolerates a panel that is already removed (null): without that, `index.js` threw and hover died. Caught on the preview. |
| `src/index.html` | Google Fonts replaced by self-hosted, preloaded fonts (`font-display: block`), plus `modulepreload` for `kit.js`. The static `.seam` and `.mark` were removed (the script creates them). The entrance hangs on `.is-in` instead of `.active`. Touch subheadings hang on `.is-lit`. New CSS for the veil and the scramble overlay. |
| `src/fonts/home/` (new) | Bebas Neue 400, Cormorant Garamond 500 italic and 500 normal (latin subset, from Google Fonts), with `OFL-bebasneue.txt` and `OFL-cormorantgaramond.txt`. |

Hover, focus, the Forge menu, tap-to-open on phones, tap-outside-to-close and the
`/#store` invite modal are unchanged in behaviour.

### Measured (same probe, cold cache)

| | Before | After |
|---|---|---|
| Headline sizes seen on load ("Paddling Out", desktop) | 26 sizes, 104 → 50 px | 1 size, 50.4 px |
| Same, phone | 24 sizes, 58.5 → 28.8 px | 1 size, 28.8 px |
| Transitions that ran on load | font-size, divider left/top | divider draw, wordmark fade, touch subheading rise |
| Layout shift (CLS) desktop / phone 4G | 0.034 / 0.029 | 0.002 / 0.0004 |
| Settled, desktop / phone fast / phone 4G | 1.07 s / 1.02 s / 1.62 s | 0.91 s / 0.84 s / 1.49 s |
| First text on phone 4G | ~0.52 s (wrong size, wrong font) | ~0.9 s (final size and font). Dividers start drawing ~0.63 s |

That last row is the trade-off: on a slow phone the headlines arrive about 0.4 s later
than the old wrong-sized ones did, and nothing moves after they arrive.

### Checked

- `npm run verify`: all checks and 141 tests pass. `verify-seo.js` shows no new findings.
- Preview, desktop: hovering Forge widens it (dividers 20/40/80 %), Stories likewise,
  and leaving restores 25/50/75 %. No console errors after the fix.
- Preview, phone 375 px with touch emulation: tapping Forge opens its menu, tapping
  outside closes it, and the screenshot shows the final layout.
- Preview: `/#store` opens the invite modal with the Store panel off.
- Filmstrips before and after at desktop, phone on 4G, and phone landscape.

### To undo (all three entries)

Restore the two changed files from `c3be544`, the commit before this work, and remove the two new ones. A
plain `git revert` of the three commits stops on a conflict in this log file, so don't
use it. This route was tested on a scratch copy and leaves `src/` byte-identical to
`c3be544`:

```
cd ~/Kaayko_v6/kaayko
git checkout c3be544 -- src/index.html src/js/pages/index.js
git rm -rq src/js/pages/home-entrance.js src/fonts/home
git commit -m "Home: back to the entrance before 3 Oct"
firebase deploy --only hosting:kaaykostore,hosting:kaay-store
git push
```

Or, instantly and without git: Firebase console → Hosting → kaaykostore (and
kaay-store) → release history → roll back to the release before 2026-10-03.
