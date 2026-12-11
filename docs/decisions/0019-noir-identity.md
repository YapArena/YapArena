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

Ruling of 2026-12-11, "Synthetic demo debates": a staging-only seed of synthetic debates with
generated figures, which the seeder refuses in production. Real debates show real figures where
they are revealed. No test debate is deleted. See [Home's figures](#home-live-and-explore).

## What does not change

Routes and URLs; API requests, payloads and streams; cookies, storage keys and the service worker;
sign-in; the ledger and Yap Coins; the staking and results engines; LiveKit sessions, recording and
replay, including the recording template; moderation; measurement events; the text of the legal
pages. The ids, data attributes and selectors that browser modules and `npm run verify:browser`
rely on stay, or change on both sides in the same pull request. No migration and no new runtime
dependency. The audience mechanism keeps its behaviour and its controls and is only restyled: the
founder is redesigning it separately. The one exception is the seam (founder decision 4, approved
on 2026-12-11 with its media, recording, migration and Privacy Policy changes): see
[The seam, built](#the-seam-built).

The prototype is a simulation. Its seeded debates, stand-in bots, simulated clocks, pixel avatars
in place of video, simulated camera prompt, local storage state and "Demo controls" are not ported.
The one exception is the staging seed of synthetic debates for Home (ruling of 2026-12-11).
A feature the prototype shows and the app does not have is not built and not faked under this
decision: the debater's camera toggle, replay speed, "Next room", calling from Home, "takes", the
profile statistics and followers. The asker's camera and voice were added on 2026-12-11 by the
founder's decision below ("The seam, built").

## How it is built

One switch, `NOIR_UI_ENABLED` (default `false`). It is set on the web service. For the seam it is
also set on the jobs worker, which starts matchmade debates and so picks their recording layout.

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
  Pit (`/queue`), Stash (`/coins`) and Me (`/account`). Explore has no tab: as in the prototype, Home
  carries the search, which leads to `/debates`. `/debates` and `/topics` are also reached from
  the header's search on other pages (600 px and wider), Home's link to every debate and the
  footer's Topics link.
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

## The debate room

Built in `public/noir-room.css`. The page's markup, data hooks, requests, media sessions and the
recording template are unchanged (`tests/noir-room.test.js` checks the recording page is identical
with the switch on). On a computer, `frontend/debate-layout.ts` also arranges the room, only with the
switch on; off, it takes today's path.

- **Phone full screen, upright.** The cameras stay one over the other on a 2 px black seam, and the
  speaker's camera takes a 2 px ring in its side's colour. The clock is an 80 px frosted ring
  centred on the seam; while the mic's band crosses the seam it keeps today's place at the right.
  The names sit on the picture without plates (the name, then the side in mono in its colour, and
  a white tag with the level bars while that side speaks), clear of the clock. The question sits
  under the top row, over the upper camera, as in the prototype. Back, ···, the rail and the
  sheets' close keys are the prototype's glass keys; the rail's words are mono. LIVE is the white
  tag with the blinking square, which stays still under reduced motion. The last answers are the prototype's
  strip: a red track with the yes share in green, the two figures in their colours. Yes and No are
  solid answer-colour keys with the cut corner. Sheets are frosted with a white top edge and a mono
  title.
- **Phone on its side.** The same parts; the question stays centred over the answers, where the
  app puts it, because the names take the top corners.
- **Tablet (600 to 959 px wide).** The question and the live line are always shown over the video
  (they waited for a hover), under a dark shade, with the names in the top corners without plates
  and the frosted clock between them. The answer bar stays under the video.
- **Computer (from 960 × 500, the page's one-screen layout).** The prototype's room. The stage
  fills the window under the header, down to its bottom, with no padding or rounded card; the panel
  takes 372 px on the right, behind a 1 px line.
  - The two cameras fill their halves, cropped to fit, on the seam; the speaker's half takes a 2 px
    line in its side's colour. A replay's recording fills the stage the same way.
  - Top left, over a dark shade: LIVE and the live line, then the question in large type, then the
    argument being made now (the scoreboard's line, when the outline is on) with a white rule.
  - Top right: square glass keys for captions and Enlarge video. The chat-over-video key is gone,
    because chat is always in the panel.
  - The clock is the frosted ring on the seam at mid-height. Before the video plays, it waits on
    the seam above the names, clear of the stage's title and keys.
  - Each name sits at the bottom left of its half, with its side and, while it speaks, a white Mic
    tag with the level bars.
  - Bottom right: the white Call key with the window's clock under it. It opens the page's own
    answer panel, moved into a popover above it: the same controls and requests, stacked (the
    turn and its clock, the read, the sizes, then Yes and No). The key is a real button that says
    it is expanded; focus moves into the popover; Escape or a click elsewhere closes it and gives
    the key its focus back; tabbing past its end closes it. There is no key while the panel takes
    no answers.
  - The last answers are the thin strip along the stage's bottom: green yes share, red track.
  - Captions sit under the speaker's half, above the names; while the mic's band shows, they move
    under the clock. The band sits in the middle above the names.
  - A replay's turn timeline runs along the stage's bottom, above the video's own controls; the
    names and the Call key rise above it.
  - The panel: the status line and the speaker's own keys (join, sound, mute, leave) and the
    operator's controls head it, as the prototype's debater dock does; then the tabs in the
    prototype's order: Chat (selected first), the outline, the mic, Results and About. A replay's
    results, under the stage elsewhere, are a tab here. Chat's messages fill the panel, with the
    field and its key at the bottom.
  - Enlarge video still works, with the Call key and the stage's parts inside it.
- **Colour.** Orange stays on the mic's parts (its key, badges, band edge and invite). The page's
  other "ending" cues (the clock's last ten seconds, the ticket's closing clock, the emblem) were
  orange and take Noir's red, as the prototype's timed ring does.

Left out, and why:

- **The prototype's single "Call" slider.** The app keeps its Yes and No keys and its ticket
  (sizes and read), restyled: the staking engine and its controls do not change.
- **The seam opening for the asker (founder decision 4)** was left out here and is now built: see
  "The seam, built" below.
- **The prototype's share and report keys over the stage.** Share and report stay in chat's ···
  menu; the stage shows only keys the app already has.
- **Captions over the video**, which the app does not show in the full screen today.

## The seam, built

Founder decision 4, built on 2026-12-11. It works only when `NOIR_UI_ENABLED` and the debate's
snapshotted mic switch are both on. With Noir off, nothing changes: no asker token, no new
control, and recordings keep `sides-v1`.

- **The asker's camera and voice.** Before the irreversible Fire, the browser asks for the camera
  and microphone. If the asker refuses, they type as today. While they hold the live mic, the Mic
  panel has a Camera key and a Mic key. The rules and the moderation cut are in
  [Decision 0018](0018-borrow-the-mic.md#asker-camera-and-voice-2026-12-11).
- **The seam.** It opens once, at the asker's question, after "Yapper incoming", and closes once,
  after the debater's last answer. It takes 38/24/38 upright on a phone and 36/28/36 wide. The
  asker's picture is 8:9: their camera, an orange ring for their voice, or "Typed". The band is
  hidden while the seam is open. The seam opens in 0.7 s and closes in 0.6 s, and does not move
  under reduced motion. The styles are in `public/noir-seam.css`.
- **Where things go on a computer.** The question sits above the picture. The clock ring moves
  under the picture. The names stay in their own columns. On a stage narrower than 1280 px, B's
  name rises above the Call key.
- **Where things go on a phone.** Upright, the names stand at the strip's edges and the clock sits
  on its top corner. On its side, the clock goes to the middle of the top row and the question
  goes to the left column.
- **Recording.** New debates record with the layout `sides-seam-v1`. The recording page opens the
  same seam while the speakers' `seam` attribute names the asker. Replays show it as recorded. An
  upright phone still cuts a replay into two halves, so during the exchange the asker's picture is
  split between them.
- **Captions** leave out the asker's voice. The transcriber listens only to the speakers.

## Stash, Me and Yapper

Built in pull request 9 (`public/noir-account.css`), for `/coins`, `/account` and
`/people/:handle`. These are the coin and sign-in screens, so this part is a stylesheet and nothing
else: the markup, forms, links, scripts, requests and wording of the three pages are today's with
the switch on, and `tests/noir-account.test.js` holds the stylesheet to that (it styles only what
the pages already have, sets `display` on nothing a page hides, and keeps keys at 44 px on phones).

- **Stash.** The wallet is the page's column, not a card. The balance is the figure (Chakra Petch,
  tabular) with the coin in a ring beside it; Available and In open positions are two tiles; the
  daily claim is a panel whose key is white until today's claim is made; Grants and History are
  rows. From 1200 px the claim and grants sit left of the history. Amounts stay white: green and
  red are for yes and no.
- **Me, signed out.** The app's sign-in page stays as it is laid out, living emblem included
  (the founder's ruling: sign-in is the app's). Its block is a Noir panel and its two keys are the
  kit's.
- **Me, signed in.** The header (avatar, name, handle), then the sections: a row of chips that
  scrolls sideways under 1000 px and a column of rail rows from 1000 px, the width at which this
  page already switches (`account-auth.css`). Cards are panels, lists are rows, fields are the
  kit's, and a save key with nothing to save keeps its cut corner, dimmed. The amber note above
  the profile form is a plain plate.
- **Yapper.** Avatar, name and handle on one line, with the follow key beside the name from
  600 px; the bio under them. Their debates are rows (the question, then its state, time, topic
  and speakers), not cards with a picture.

Left for the coordinator, because each needs markup, a script or a file outside this part: the
prototype's right-aligned amount on a history row (the row is one text node), its figures the app
does not have (average, net, streak, calibration, followers, calls and takes, the history filter),
the handle pop-up and the results notice.

## Landing, About, legal and errors

Built in the first half of pull request 10 (`public/noir-pages.css`, `renderLanding`).

- **Landing.** The prototype's welcome view, on the landing's own two widths (600 px and
  1000 px). A top bar carries the lockup, on phones too, where the current look has no header.
  The rotating headline keeps its script and is set in Chakra Petch, in sentence case with its
  real spelling, in white: the five random colours are not shown. "Continue with Google" and
  "Continue with email" are tall cut-corner keys, white and outlined. The two quiet ways in take
  the prototype's wording: "I already have an account" (it replaces "Already have an account?"
  and "Sign in") and "Just watching? Lurk first" (it replaces "Explore debates without an
  account"). On a computer the emblem is on the left and the words and keys are in a 440 px
  column on the right; on phones the emblem takes the room the words leave, so the keys end the
  first screen.
- **The landing's markup** is the one render function here that reads the switch. With it on, the
  header's link holds the lockup under the logo image's accessible name, the headline's words are
  not inscribed, and the two labels above change. Every id, data attribute and link target is the
  same, and the page loads the same script.
- **About.** The kit's heads and key; the text is 17 px in a 36 rem column.
- **Legal pages.** Type, spacing, the contents list and the cards only: Chakra Petch section
  heads with their number as a label, Updated and Version as outlined labels, the points at a
  glance and the contents list as panels. The page's content is served byte for byte the same
  with the switch off or on (`tests/noir-pages.test.js`).
- **Error pages.** Today's composition and words. The headline is 46, 38 and 32 px and "Go to
  Home" is a label.

Left out, and why:

- The prototype's line under the wordmark, "Live debates. Call how the room will answer.", is
  not used: it describes the prototype's single slider, and the app asks "Do you agree?" turn by
  turn. The landing keeps "Live video debates. Say if you agree, turn by turn." until the
  founder rules.
- The onboarding after sign-in follows the founder's answers (2026-12-11), on the prototype's full
  screen with its step marks: first "Create your profile" on one screen (name, the permanent
  handle, "Pick your Yapper" from the 30 avatars, the 18+ and terms tick, "Claim my handle"), then
  "What do you argue about?" (three or more of the eight categories; Continue follows every topic
  in the picked categories through the existing follow feature, Skip in the top bar follows
  nothing), then "You're in." with the account's own Yap Coins stash, and the toast
  "Welcome, <first name>". The prototype's first call is dropped. The pop-up still cannot be closed
  before the profile exists, and under Noir it replaces the first-run guide's last screen.
- The page shown after a server error is sent without the page sender (`handleError` in
  `src/app.ts`), so it keeps the current look whatever the switch says.
- The landing's script still asks the browser for the Dydema headline font, which Noir does not
  show: one unused request, removable only in `frontend/landing.ts`.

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
  row. Once a window is revealed, the card shows the share who said yes in the latest one and the
  prototype's yes and no bar. Before that it shows neither. Not on a real debate's card: "watching",
  the window and its clock, and who is speaking. Home has no count, clock or speaker for them, and
  nothing is shown in their place.
- **Rows.** Everything else is a flat row divided by hairlines: the question (two lines at most),
  who is debating on one line that shortens, and a figure at the right. A finished debate's figure
  is the share who said yes in its latest revealed window, in the display face; a debate starting
  soon keeps its countdown; a replay still taking answers keeps its Answer key. A top debate that
  is not live is the first row under its title, not a card. With two revealed windows or more, a
  finished row also has the prototype's sparkline (the share in each window, over a dashed 50 %
  line) and the change from the first window to the last, with a chevron. Green means up or level,
  red means down. A screen reader hears the share, the change and the number of windows.
- **Real figures.** They come only from the debate's public windows (`/api/public/debates/:id/windows`),
  which give a share only once a window is revealed. The browser already reads them for replays
  and finished debates. Under Noir it also reads them for the first four live debates, so a visit
  makes a dozen reads at most. A real debate never shows "watching" or a Yap Coins volume: the app
  does not publish them, so they are left out, never shown as 0.
- **Synthetic demo debates.** On staging, `scripts/seed-noir-demo.ts` writes sixteen made-up
  debates in the eight main categories: three live, three starting soon, three replays taking
  answers and seven finished. Their topics and six speakers are made up too. Every row is marked
  demo and named with `noir-demo-`. The seed writes no coin, ledger, stake or window row. Only the
  Noir home lists them, after the real debates of each list, and it is the only place their
  figures appear: the share, sparkline and change, "N watching" on a live card, and a Yap Coins
  volume at the end of a row's line ("13k YC"). The figures are generated from the debate's id, so
  they are the same on every load. A live one moves by a point or two every 15 seconds, and its
  bar eases only without reduced motion. As with real debates, a debate starting soon shows no
  figure and a replay taking answers shows only its volume. They keep the Demo label. Every other
  list leaves them out: Explore, Live, the topics, the Pit, profiles, search and the sitemap. Their
  own pages still open from Home. The production service never reads them, even if the rows exist.
- **Order.** The app's sections stay. Within each, real debates come first, in the app's order.
  Synthetic debates follow: live ones by watchers, those starting soon by start, the others by
  volume, as the prototype sorts its rows.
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
  ringed in white. A topic page's two sides and their queue keys are the Pit's (`noir-pit.css`).
- **Breakpoints** are the app's, 600 px and 1200 px.

Not built: the search bar that slides away on scroll (it needs a script), video inside Home's
cards (Home has no media), "calls riding", and the category in a row's line. Synthetic debates are
not on Live, which lists debates with video.

## The Pit

Built in `public/noir-pit.css`, with three scripts that read the switch from the page
(`frontend/queue-page.ts`, `frontend/queue-overlay.ts`, `frontend/matchmaking.ts`) and the Pit
page's render function. No request, payload, timer or queue rule changes; with the switch off the
scripts take today's paths.

- **The Pit (`/queue`).** Each open question is a panel with the prototype's tick: the question, a
  mono line for its category and who is waiting, then one cut-corner key per side, worded as the
  prototype's ("Argue Yes"; the side's own words stay the key's data). A drawn mark tells the
  sides apart, green and up for the side that answers yes, red and down for the side that answers
  no, and the side you queued on is filled with its colour and reads "Leave queue", as today. Two
  columns from 1200 px.
- **The waiting card.** While your ticket waits, the Pit shows the prototype's card: "Looking for
  someone to argue No", the question and your side, and Open and Leave. They do what the header
  pill's link and Leave do (two page events that `frontend/matchmaking.ts` answers with the pill's
  own code), so the pill steps aside on the Pit while the card shows. The card carries the landing's
  living emblem, as the prototype's does, resting while the card is hidden and under reduced
  motion.
- **A topic page's two sides** are a Pit panel, with the same marked keys filled in the side's
  colour once you queue. Their words stay "Queue for this side".
- **Call out (`/match`) and the new-question sheet.** The app's forms, field for field, as the
  founder ruled: Noir's mono labels, fields and keys only. The two tabs and Now / Propose times
  are squared, the live-opinions switch is squared and white when on, and its caution is marked
  in white, because orange is the mic's. The sheet's side choice is two keys over the same two
  radio buttons.
- **A challenge to debate now.** A centred card, and under 600 px a sheet with a white top edge.
  Accept takes a row; Decline and Later share the next.
- **The queue overlay.** The same content, order and timing ([how it works](../queue-overlay.md)).
  Chakra Petch for the timers, the headline, the quote and the topic; Share Tech Mono for the
  labels and the quote's author, in white; the kit's keys; the two speakers are panels with square
  side tags. The last 10 seconds of the countdown are Noir's red in place of coral: the overlay
  sets `--warning`, which its script reads for the ring. The emblem's ember burns in Noir's red
  where it took one of the visit's five colours. The logo image is not shown: the prototype's
  queue screen has none.
- **Spelling.** Under Noir the overlay's script writes the real spelling, not the Dydema face's U
  as V, and draws each capital A of the headline as a turned V (Λ), as the prototype does, with
  its pivot measured from the font. The headline slides between phases and the waiting dots pulse,
  as today; screen readers hear the same sentences.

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
`--warning` keeps its current value site-wide. The debate room and the queue overlay set it to
Noir's red on their own parts, and the room's mic parts to the mic's orange: under decision 1
orange belongs to the mic alone.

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
   queue strip. **Built.** The handle pop-up moved to pull request 3 with onboarding.
3. Every page's body, in one pull request at the founder's request: the debate room (live and
   replay, phones and computers, the mic band restyled in place), Home, Live, Explore and topic
   pages, the Pit with Call out, challenges and the queue overlay, Stash, Me and Yapper, and the
   landing, About, legal and error pages, and the onboarding after sign-in. **Built.** Not in it:
   moderation, measurement and Bots mode, which keep the current look.
4. The seam (founder decision 4): the asker's camera and voice, the seam in the room and in
   recordings, and the operator's cut. **Built.**

## Open points

These are the builder's readings, not founder decisions, and each is settled in its pull request:

- Where "the prototype prevails" would change an engine listed under
  [What does not change](#what-does-not-change) (the Yes/No ticket against the prototype's single
  slider, the number of turns, the mic's limits, the daily claim's amount), the control is
  restyled and its behaviour kept, and the founder is asked before any behaviour changes.
- The balance reads "2,500" with the coin icon, not the prototype's "2,500 YC": the header script
  writes the figure with or without the unit depending on the wallet behind it, and the script is
  not changed here.
- A suspected existing bug, fixed only under Noir: the focused "Skip to content" link sits under
  the header (`.skip-link` has `z-index: 10`, the header 20).
- `CI`'s browser checks run with the switch off. A second pass with it on is proposed.
