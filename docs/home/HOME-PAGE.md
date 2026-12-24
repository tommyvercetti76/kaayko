# kaayko.com home page: start here

One record of every chat that shaped the home page, made 24 Dec 2026. Start any
new home page work from this file. `EDIT-LOG.md` beside it has the detail and
the undo steps for each change.

## The version to keep

**The card, as live on 24 Dec 2026.** Reviewed at repo commit
`48cce5b`; the word sync landed on top of it the same day. The live page,
`js/pages/card.js`, `js/cards/render.js`, `js/kit.js` and
`assets/cards/index.json` were compared with the repo that day and are identical.
No other branch holds unmerged work on `src/index.html`, `card.js` or `js/cards/`.

The card words are **not** in that commit. They live in Firestore
(`kaaykocards`) and are edited in the admin. Live on 24 Dec 2026, after Rohan's
1:28 pm edit to the Store card:

| # | Card | Front | Back | Facts |
|---|---|---|---|---|
| 1 | Paddling Out | Knowing is half the paddle. | From lakes or rivers to bays or beaches. | Three day forecast · Share your own spot · Find new waters |
| 2 | Forge | Local art creator | Local-first generative AI for Apple Silicon. | MIT licensed · Runs offline · Open source |
| 3 | kaay.link | Print it once. Point it anywhere. | The link that can change its mind, years after the ink dried. | No account · Re-point anytime · Scans as they happen |
| 4 | Store | Style your soul | Unique designs on day to day products | Mogs in public · Printed to order · Join as Creator |

Hidden, not deleted: Stories and School (`live: false`).

## How it got here

| Version | Dates (2026) | Outcome |
|---|---|---|
| Split landing (Paddling Out / Forge / Store panels) | Aug to 22 Oct | Replaced. Kept at `/archive/home-2026` |
| The card becomes the home page | 22 Oct | Current design |
| Centring, default drag and flip, mirrored back, one-motion colour drain | 23 Oct | Kept |
| Phone speed, tap hint, a real link, card drawn before the API | 16 Nov | Kept |
| No page drag or text selection under a finger | 26 Nov | Kept |
| Zebra on the kaay.link card | 8 Dec | Kept |
| Four cards | 22 Dec | Current |

## Decisions already made (do not reopen without Rohan)

- `/card` is gone; it redirects to `/`.
- The card sits centred between "Why not?" and the page marks, not at screen centre.
- Drag turns the card, tap flips it. No Inspect or Put Down button.
- The next card comes from a swipe around the card, or from the marks.
- The skull/rose icon switches the engraved set. No label. Never flips the card.
- No glow under the mouse, no flat shadow layer behind a turned card.
- QR code on desktop only.
- Footer is YouTube, About, Privacy. No email on this page.
- Four cards. No Stories, no School.

## Open, from the 24 Dec 2026 review

1. Fixed 24 Dec: old words flashed on every load. After rewording a card in the
   admin, run `npm run cards` and deploy, or it returns until you do. Every
   deploy checks this and stops if the words are out of date.
2. Fixed 24 Dec: the JSON-LD card list carries the live words.
3. Fixed 24 Dec: the Store link reads `kaay.store`.
   The About page carries its own copy of two card lines (`kicker` in
   `src/about.html`), matched by hand the same day; `cards-check` does not read it.
4. Closed 24 Dec: the "people vote, the winners get printed" claim is gone.
   To confirm with Rohan: "Mogs in public" (slang, or a typo for "Mugs"?).
5. Full stops: Paddling Out and kaay.link have one on the front line, Forge and
   Store do not.
6. Facts on the back are about 7px at phone size.
7. Caption and footer text is 10.5px, light weight, contrast 4.46:1 (4.5 is the
   usual minimum).
8. At 320px wide the tap hint wraps to two lines.

## The chats

Each also covers other work, so none is only a home page chat.

| Chat | Home page work in it |
|---|---|
| Kaayko.com navigation overhaul (Aug) | Split landing, three panels |
| Hide store UI references (Aug) | Store panel off the landing |
| Alumni.kaayko.com codebase location (Sep) | Early card fixes on phones |
| Kaay.school product audit, and its fork (Sep) | Card physics, skull/rose switch, card linked from home |
| Kaayko subscription writing platform (Sep to Oct) | Stories card added (since removed) |
| Book Reader on Kaayko (Oct) | Split landing load animation, now archived |
| **Kaayko.com homepage migration (Oct)** | The card becomes home; most design decisions |
| **Kaayko.com mobile audit and solutions (Nov)** | Speed and touch work |
| Kaayko mobile overscroll and kaay.link audit (Nov) | Page drag fix |
| kaay.link analytics usability (Dec) | Zebra card |
| Google Projects duplicate charges (Dec) | Down to four cards |

"Kaayko homepage redesign variants" (Oct) ended as Stories map design; no home
page change traced to it.
