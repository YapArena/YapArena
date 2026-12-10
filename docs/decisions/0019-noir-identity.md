# Decision 0019 — The Noir identity

Status: founder brief and rulings, 2026-12-10. The reference is the founder's private prototype
"Yap Arena Noir Prototype" (one HTML file, the version published 2026-12-10). It is the source of
truth for appearance: colour, type, spacing, components, motion, wording and layout. The app stays
the source of truth for behaviour. Pull requests 1 and 2 of the [build order](#build-order) are built;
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
  Noir's ground, drops the preload of the Dydema headline font, swaps the [chrome](#chrome), and
  links the Noir stylesheets after the page's other stylesheets
  (`src/features/discovery/noir.ts`).

The identity adds its own stylesheets and edits no existing one. Every page takes
`public/noir.css` (the tokens and the kit), `noir-chrome.css` (the chrome) and `noir-pit.css` (the
Pit, whose queue overlay and challenge dialog can open on any page), then one for its own part of
the site: `noir-room.css` on a debate page, `noir-home.css` on Home, Live, Explore and topic
pages, `noir-account.css` on Stash, Me and Yapper, and `noir-pages.css` on every other page
(`noirStylesheets` in `src/features/discovery/noir.ts`). A part's pull request fills its own file,
so two parts are never built in the same one. Two stylesheets the debate page links inside its
body (`live-outline.css` and `mic.css`) load after Noir's, so a Noir rule for them must outrank
theirs and cannot rely on coming later. Every rule in a Noir stylesheet is scoped to
`html[data-noir]`:

- `html[data-noir] { … }` sets the tokens. It outranks the `:root` blocks of `site.css`,
  `arena.css` and `landing.css`, so every stylesheet that reads a token takes Noir's value.
- `:where(html[data-noir]) …` restyles shared elements and kit classes without adding weight, so a
  page's own override of a kit class still wins as it does today. A rule that must beat a page's
  override names that page's class.

Where a layout needs different markup, the render function branches on the switch and keeps the
same ids and data hooks. The chrome is the exception: every page is rendered with today's chrome
and the page sender swaps it, so no render function had to learn about the switch for it. The old code stays until the founder asks for its removal. A Noir control
is never shown for a feature whose own switch is off.

The pages other routers serve (moderation, the measurement dashboard, the sign-in "continue" and
"problem" pages, the broadcast overlay) and the files that cannot see a switch (the offline page,
the web manifest, the app icons and the share image) keep the current look until their pull
request. The recording template is not touched.

## Chrome

Built in pull request 2 (`src/features/discovery/noir-chrome.ts`, `public/noir-chrome.css`).

- **Lockup.** The ring and the wordmark, one inline drawing each, replace the logo image in the
  header's home link, with the same accessible name.
- **Destinations.** Home (`/home`), Live (`/live`), Call out (`/match`, the app's Create page),
  Pit (`/queue`), Stash (`/coins`) and Me (`/account`). Explore has no tab: the prototype puts
  search on Home, which pull request 7 builds. Until then `/debates` and `/topics` are reached
  from the header's search (600 px and wider), Home's link to every debate and the footer's Topics
  link.
- **Layouts**, on the app's breakpoints. Under 600 px: the top bar, and five tabs along the bottom
  (the balance in the top bar stands in for Stash). From 600 px: a 68 px rail of the same tabs
  down the left, as the prototype shows a phone on its side. From 1200 px: a 248 px column under a
  full-width top bar, with Stash and Call out as a full-width key. The prototype switches to its
  column at 1000 px; 1200 px is used until each page is re-laid for the narrower content area.
- **Top bar.** It stays at the top while the page scrolls. The balance is the stash chip and Sign
  in is a cut-corner key. The account button, its menu and the header's search stay, because Sign
  out and search live there; the prototype's bar has neither. On phones the page's name is no
  longer repeated in the bar and Explore's search takes a row under it.
- **The debate page** has no tabs. Its top bar carries the five destinations, as the prototype's
  room does on a computer.
- **Order.** The tabs follow the header in the page, so the keyboard and screen readers reach the
  main navigation before the content at every size, as they reach the header's navigation today.
- **Cookie choice.** Reject all and Accept all are the same key, side by side, as today.

Not in pull request 2: the orange dot on Live while a debate is live (it needs the live count on
every page), the queue overlay, the handle pop-up and the results notice (each with its page's pull
request), and the landing's own header.

## Home, Live and Explore

Built in pull request 7 (`public/noir-home.css`, `src/features/discovery/home-list-view.ts`;
`tests/noir-home.test.js`). It covers `/home`, `/live`, `/debates`, `/topics` and `/topics/:slug`.
The reference is the prototype's Home ("The Tape"); the prototype has no Live list, Explore or topic
page, so those take the same parts.

Home is drawn by the server and again by `frontend/home-list.ts` from one shared view. Under Noir
both draw it with a `noir` flag (the browser reads the page's `data-noir` mark), so Home's markup
and words can follow the prototype while every key, section, heading and countdown the script and
the tests rely on stays. Live, Explore and the topic pages change in their stylesheet only.

- **Search on Home.** Home opens on the prototype's search field. It is the app's own form
  (`GET /debates?q=`, the address the header's search and Explore's use), so a search from Home
  lands on Explore's debates. From 600 px the top bar's search is not shown on Home, where it
  would be the same form twice; it stays on every other page. The field is left out when the list
  cannot be loaded.
- **No intro.** The line "Live video debates. Say whether you agree…" is not shown: the prototype
  has none. Its markup stays, hidden, for the script that closes it.
- **Chips.** One line that scrolls, closed by a hairline: the app's own filters (All, Soon, On
  tape), then the prototype's category chips, every topic category in the founder's order (the
  list `/topics` shows, so "Other" is there too). One chip is chosen at a time. A category shows
  All's list for that category alone, and choosing it again goes back to All; one with nothing
  reads "Dead air. Nothing matches." The filter runs in the browser on the data the page already
  holds, with no new request. For it, the Noir home reads each listed topic's category in one more
  database read (`listTopicCategories`, no migration), and carries it in the page's data; if that
  read fails the page shows without the category chips. The people waiting in the queue are not
  listed under a category: their topics come without one. The prototype's arrows at the ends of
  the row are not built (they need a script).
- **Live cards.** Every live debate is the prototype's card: two halves, each filled by that
  side's avatar, large and pixelated, with the speaker's name and side arrow (up for side A, down
  for side B) at the bottom; the Live tag top left; then the question, and its topic when that is
  not the question again. The card is the link and has no key, and no label is printed above the
  cards (the heading stays for a screen reader). On phones the cards are one line that scrolls
  sideways and snaps, and settles on the card the keyboard is on; on a computer they sit two to a
  row. **Not on the card:** the
  percentage, the bar, "watching", the window and its clock, and who is speaking. Home's live data
  has no share, count, window or speaker, and nothing is shown in their place.
- **Rows.** Everything else is a flat row divided by hairlines: the question (two lines at most),
  who is debating on one line that shortens, and a figure at the right. A finished debate's figure
  is the share who said yes in its latest revealed window, in the display face; a debate starting
  soon keeps its countdown; a replay still taking answers keeps its Answer key. A top debate that
  is not live is the first row under its title, not a card. No sparkline: there is no series.
- **Words**, where the prototype names the same thing: a replay is "on tape" (the chip, the
  section titles "On tape, answers open" and "On tape", "Nothing on tape yet."), a turn is a
  "window", a live card reads "Step into the room" and a finished row "Roll the tape" to a screen
  reader, and nothing live is "Dead air. Nothing live right now." Answer, Argue for and Argue
  against, "Starting soon", "Someone's waiting" and the countdowns are the app's: the prototype has
  no word for them.
- **Width.** Home fills the content area, as the prototype's does; the search is 560 px wide on a
  computer. The call panel at the right is not built: Home has no answer controls.
- **Cards on Live, Explore and a topic page.** A debate is the prototype's live card: the picture,
  the question, then mono lines for the topic and both speakers. A topic is the kit's panel. The
  live tag is white; orange stays the mic's.
- **Empty and error states** are plain words on the ground, with no dashed box and no emblem.
- **Controls.** Debates/Topics, the chart's range and Follow are squared keys; the chosen one is
  ringed in white. The side you queued for on a topic page is the white cut-corner key.
- **Breakpoints** are the app's, 600 px and 1200 px.

Not built: the search bar that slides away on scroll (it needs a script), video inside Home's
cards (Home has no media), and "calls riding".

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
   queue strip. **Built.** The handle pop-up moves to pull request 10 with onboarding and the
   results notice to pull request 9.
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
- The balance reads "2,500" with the coin icon, not the prototype's "2,500 YC": the header script
  writes the figure with or without the unit depending on the wallet behind it, and the script is
  not changed here.
- A suspected existing bug, fixed only under Noir: the focused "Skip to content" link sits under
  the header (`.skip-link` has `z-index: 10`, the header 20).
- `CI`'s browser checks run with the switch off. A second pass with it on is proposed with the
  room pull requests.
