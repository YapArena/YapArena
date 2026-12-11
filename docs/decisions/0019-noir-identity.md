# Decision 0019 — The Noir identity

Status: founder brief and rulings, 2026-12-10. The reference is the founder's private prototype
"Yap Arena Noir Prototype" (one HTML file, the version published 2026-12-10). It is the source of
truth for appearance: colour, type, spacing, components, motion, wording and layout. The app stays
the source of truth for behaviour. Pull request 1 of the [build order](#build-order) is built;
the Noir look is off everywhere until `NOIR_UI_ENABLED` is set.

Where this record differs from the [site design](../site-design.md) or the
[debate page design](../debate-page-design.md), this record is the newer decision. Those documents
keep describing the current look, which stays in the code and is what every page serves while the
switch is off.

## Founder decisions

1. **Identity.** A black ground, a white accent, green and red only for yes and no, orange only for
   the mic.
2. **Wordmark.** "YΛP ΛRΞNΛ" is one SVG drawing, not live text.
3. **The debate room on a computer.** The video is the emphasis. The question sits over the video,
   as on the phone. There is no results block on the stage and no "Your call" side panel.
4. **Borrow the mic on stage: the seam opens.** After "Yapper incoming", the line between the two
   debaters opens and the yapper gets a third seat. Nobody is replaced. On an upright phone the
   seats take 38, 24 and 38 percent of the height, with the question beside the picture; on a
   computer and a phone on its side they take 36, 28 and 36 percent of the width, with the question
   above it. The picture is 8:9. The band is hidden while the yapper is on. The seam opens in 0.7 s
   and closes in 0.6 s, with no animation under reduced motion. The rules stay as in
   [Decision 0018](0018-borrow-the-mic.md).

Rulings of 2026-12-10, after the audit:

- "I want the app to look like the prototype, so if there is ambiguity the prototype prevails",
  except for three things, where the app's version stays: creating a question, the layout
  thresholds, and sign-in.
- Sign-in keeps the Auth0 redirect. The prototype's onboarding is kept for what comes after it.
- The feature switches staging runs with are not changed by this work.

## What does not change

Routes and URLs; API requests, payloads and streams; cookies, storage keys and the service worker;
sign-in; the ledger and Yap Coins; the staking and results engines; LiveKit sessions, recording and
replay, including the recording template; moderation; measurement events; the text of the legal
pages. The ids, data attributes and selectors that browser modules and `npm run verify:browser`
rely on stay, or change on both sides in the same pull request. No migration and no new runtime
dependency. The audience mechanism keeps its behaviour and its controls and is only restyled: the
founder is redesigning it separately.

The prototype is a simulation. Its seeded debates, stand-in bots, simulated clocks, pixel avatars
in place of video, simulated camera prompt, local storage state and "Demo controls" are not ported.
A feature the prototype shows and the app does not have is not built and not faked under this
decision: the asker's camera and voice and the "Get ready" flow
([Decision 0018](0018-borrow-the-mic.md) has no interface for the asker's voice yet), the debater's
camera toggle, replay speed, "Next room", calling from Home, "takes", the profile statistics and
followers.

## How it is built

One switch, `NOIR_UI_ENABLED` (web service only, default `false`).

- **Off:** every page is served exactly as before. No Noir file is requested.
- **On:** the page sender marks each page `<html data-noir>`, sets the browser's theme colour to
  Noir's ground, drops the preload of the Dydema headline font, and links `public/noir.css` after
  the page's other stylesheets (`src/features/discovery/noir.ts`).

`public/noir.css` is the only stylesheet the identity adds, and no existing stylesheet is edited.
Every rule in it is scoped to `html[data-noir]`:

- `html[data-noir] { … }` sets the tokens. It outranks the `:root` blocks of `site.css`,
  `arena.css` and `landing.css`, so every stylesheet that reads a token takes Noir's value.
- `:where(html[data-noir]) …` restyles shared elements and kit classes without adding weight, so a
  page's own override of a kit class still wins as it does today. A rule that must beat a page's
  override names that page's class.

Where a layout needs different markup, the render function branches on the switch and keeps the
same ids and data hooks. The old code stays until the founder asks for its removal. A Noir control
is never shown for a feature whose own switch is off.

The pages other routers serve (moderation, the measurement dashboard, the sign-in "continue" and
"problem" pages, the broadcast overlay) and the files that cannot see a switch (the offline page,
the web manifest, the app icons and the share image) keep the current look until their pull
request. The recording template is not touched.

## Tokens

`tests/design-tokens.test.js` pins these values in `public/noir.css`.

| Use                           | Token                               | Value                                         |
| ----------------------------- | ----------------------------------- | --------------------------------------------- |
| Ground                        | `--noir-bg`                         | `#050506`                                     |
| Panel, raised, hover          | `--noir-panel`, `-raised`, `-hover` | white at 6, 10 and 16 percent                 |
| Divider, control edge         | `--noir-line`, `--noir-ctrl`        | white at 14 and 40 percent                    |
| Text, muted text              | `--noir-text`, `--noir-muted`       | `#f2f2f3`, `#a9a9b1`                          |
| Solid surface (button fill)   | `--noir-solid`                      | `#111113`                                     |
| Accent, text on the accent    | `--noir-acid`, `--noir-on`          | `#f2f2f3`, `#0a0a0b`                          |
| Yes, No                       | `--noir-yes`, `--noir-no`           | `#3ddc84`, `#ff5a5f`                          |
| Yes and No tints              | `--noir-yes-tint`, `--noir-no-tint` | the same greens and reds at 15 and 16 percent |
| The mic                       | `--noir-mic`                        | `#ff8a1f`                                     |
| Display, text and label faces | `--noir-display`, `-body`, `-mono`  | Chakra Petch, IBM Plex Sans, Share Tech Mono  |
| Cut corner                    | `--noir-cut`                        | `9px` (`7px` on small buttons)                |

The ground is a faint 32 px grid and three soft white glows over `--noir-bg`, fixed to the window.

The app's own tokens (`--bg`, `--text`, `--acid`, `--answer-yes`, `--font-display` and the rest)
are given Noir's values in the same file. `--panel`, `--raised`, `--line` and `--control-border`
get the opaque colours that Noir's translucent whites make over its ground (`#141415`, `#1e1e1f`,
`#282829`, `#69696a`), because menus, banners and sheets paint themselves with those tokens and
must stay solid. Noir's glass is applied by class. The five visit colours become white and greys.
`--warning` keeps its current value until the room and queue pull requests decide what replaces
it: under decision 1 orange belongs to the mic alone.

## Type and fonts

Headlines are Chakra Petch 600 in sentence case with tabular numerals; text is IBM Plex Sans;
labels, buttons, chips and tags are Share Tech Mono in capitals with wide tracking. The Dydema
inscription (capitals with U shown as V) is hidden and the real spelling beside it, which screen
readers already read, is shown instead.

The three families are licensed under the SIL Open Font License 1.1. The app serves them itself
from `public/noir/fonts/`, under the existing security headers, with each licence beside the files.
They are the Latin files of Fontsource 5.3.1, unmodified. Share Tech Mono reserves the font name
"Share"; the file is the distributed one, not a modified version. Weights 500 to 700 use the
SemiBold cut, as the prototype does.

## Components

| Component | Noir                                                                                                     |
| --------- | -------------------------------------------------------------------------------------------------------- |
| Button    | A cut bottom-right corner, drawn with backgrounds so the focus ring is not clipped; the primary is white |
| Chip      | 4 px corners, outlined; the chosen one is ringed in white on a light tint                                |
| Tag       | An outlined label; live is solid white with the blinking pixel                                           |
| Panel     | A hairline box with 10 px corners, a soft top highlight and a short white tick on its top edge           |
| Field     | 6 px corners on a dark fill                                                                              |
| Dialog    | A centred card on wide screens; on phones a sheet with a white top edge                                  |

Touch targets are at least as large as today's: small buttons and chips stay 44 px high on touch
screens. Focus rings keep the current 2 px outline.

## Build order

Each pull request lists what changes for users, and compares screenshots at 390 × 844, 844 × 390
and 1440 × 900 with the switch off (against the baseline) and on (against the prototype).

1. The switch, tokens, fonts and kit. **Built.**
2. Chrome: top bar and wordmark, tabs, the computer and sideways rails, footer, cookie banner,
   queue strip, handle pop-up, results notice.
3. The debate room, live, on phones (upright and on its side).
4. The debate room, live, on a computer.
5. The debate room, replay.
6. Borrow the mic: the panel and the seam.
7. Home, Live, Explore and topic pages.
8. The Pit: the queue page, the Create dialog, challenges, the queue overlay.
9. Stash, Me, Yapper and notifications.
10. Landing and onboarding, About, errors, legal pages, moderation, measurement, Bots mode.

## Open points

These are the builder's readings, not founder decisions, and each is settled in its pull request:

- Where "the prototype prevails" would change an engine listed under
  [What does not change](#what-does-not-change) (the Yes/No ticket against the prototype's single
  slider, the number of turns, the mic's limits, the daily claim's amount), the control is
  restyled and its behaviour kept, and the founder is asked before any behaviour changes.
- The prototype's onboarding has a topic-pick step and a first call before the handle step. What
  each does in the app after sign-in needs the founder's answer.
- `CI`'s browser checks run with the switch off. A second pass with it on is proposed with the
  room pull requests.
