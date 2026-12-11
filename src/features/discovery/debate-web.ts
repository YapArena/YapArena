import type { PublicDebate } from "./repository.ts";
import type { PublicBotActivity } from "../a4/public-bots.ts";
import { html } from "../../platform/html.ts";
import { inscribe } from "./inscribe.ts";
import { avatarAsset } from "./assets.ts";

const icon = (
  name:
    "expand" | "send" | "chat" | "more" | "play" | "back" | "bell" | "close",
) => {
  const paths = {
    expand: html`<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>`,
    send: html`<path d="M5 12h14M13 6l6 6-6 6"/>`,
    chat: html`<path d="M4 5h16v11H9l-5 4z"/>`,
    more: html`<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>`,
    play: html`<path d="M7 4l13 8-13 8z"/>`,
    back: html`<path d="M15 6l-6 6 6 6"/>`,
    bell: html`<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>`,
    close: html`<path d="M6 6l12 12M18 6 6 18"/>`,
  };
  return html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
};

// Text set in Dydema Capitals, as on the landing (docs/landing-page.md):
// visible capitals with U shown as V, hidden from screen readers, and the real
// spelling for them.
const inscription = (text: string) =>
  html`<span class="sr-only">${text}</span><span class="ins" aria-hidden="true">${inscribe(text.toLowerCase())}</span>`;

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// Start times are shown in Eastern time, like the Yap Coins daily claim.
function startParts(at: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Toronto",
    timeZoneName: "short",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  const day = `${part("month")} ${part("day")}`;
  return {
    day,
    full: `${day} · ${part("hour")}:${part("minute")} ${part("dayPeriod")} ${part("timeZoneName")}`,
  };
}

export function renderDebateWorkspace(
  debate: PublicDebate,
  enabled: boolean,
  asset: (name: string) => string,
  activity?: PublicBotActivity | null,
  matchmaking = false,
  // Decision 0012: live captions and the AI outline, when enabled.
  liveOutline?: { state: unknown },
  // Web push for "Notify me" (first-run build plan PR 10): the VAPID public key, when push is on.
  pushKey?: string,
  // Decision 0015: the last-answer bar on the video, with turn windows on.
  endorsementBar = false,
  // Decision 0018: borrow the microphone, when MIC_ENABLED.
  mic = false,
  // Decision 0017: new live windows settle by forecast duels.
  duels = false,
  // Founder, 2026-11-25: the page joins a live debate, or starts a replay, as
  // it opens (frontend/media-entry.ts); DEBATE_AUTO_WATCH.
  autoWatch = false,
  // Decision 0019, founder decision 4: with NOIR_UI_ENABLED and the mic on,
  // the seat the seam opens for the asker, their camera and voice keys and
  // the operator's cut. Off, the page is exactly as before.
  seam = false,
) {
  const replay = debate.status === "replay" || debate.status === "finalized";
  const live = debate.status === "live";
  const upcoming = debate.status === "scheduled" || debate.status === "ready";
  const mode = replay
    ? debate.status === "finalized"
      ? "Finalized replay"
      : "Replay"
    : live
      ? "Live"
      : debate.status === "scheduled"
        ? "Upcoming"
        : debate.status === "cancelled"
          ? "Cancelled"
          : debate.status.replaceAll("_", " ");
  // Decision 0017: a debate still to be played settles its windows by duels
  // when the switch is on; a replay keeps the rule its windows had, which
  // the page reads from them (frontend/a4-inline.ts sets these two texts).
  const duelRule = duels && (live || upcoming);
  const title = debate.proposition;
  const id = debate.id;
  const slug = encodeURIComponent(debate.slug);
  const timing = debate.timing ?? null;
  const start = debate.scheduledAt
    ? startParts(new Date(debate.scheduledAt))
    : null;
  // "Notify me" (first-run build plan PR 9): an in-app notice when the speakers are reminded,
  // which only the live queue's worker sends. frontend/debate-notify.ts drives the button.
  const notify =
    matchmaking && upcoming && !debate.isDemo && debate.scheduledAt
      ? new Date(debate.scheduledAt).toISOString()
      : null;

  // Decision 0018: the mic's list, band and animation on a debate that can
  // still run one. Any other debate only loads the script, which names its
  // mic turns in the results and the replay (frontend/mic.ts). The tab, the
  // panel and the phone's rail button stay hidden until the script learns
  // the debate started with the mic on.
  const micLive = mic && (live || upcoming);
  const firstName = (side: "A" | "B") =>
    (
      (side === "A" ? debate.speakerA : debate.speakerB)?.displayName ??
      `Speaker ${side}`
    )
      .trim()
      .split(/\s+/)[0];
  // One list for each debater, most backed first; quick amounts instead of
  // forms. frontend/mic.ts fills it.
  const micCamp = (side: "A" | "B") =>
    html`<section class="mic-camp" data-mic-camp="${side}" aria-labelledby="mic-camp-${side}"><h3 class="mic-camp-head" id="mic-camp-${side}"><span>For ${firstName(side)}</span><span class="mic-camp-count" data-mic-camp-count></span></h3><ol class="mic-list" data-mic-list></ol><p class="mic-empty" data-mic-empty hidden></p><button type="button" class="mic-plain mic-ask-open" data-mic-ask-open hidden>Ask ${firstName(side)}</button></section>`;
  const micAmounts = (name: string) =>
    html`<span class="mic-chips" data-mic-chips="${name}">${[10, 50].map((amount) => html`<button type="button" class="mic-chip" data-mic-amount="${amount}">+${amount}</button>`)}<button type="button" class="mic-chip" data-mic-other>Other</button></span>`;
  // Decision 0019: the asker's camera and voice keys, shown to the viewer who
  // holds the live mic for as long as the seam is open (frontend/media-asker.ts).
  const seatKeys =
    seam && micLive
      ? html`<section class="mic-media" data-mic-media aria-labelledby="mic-media-title" hidden><h3 class="sr-only" id="mic-media-title">Your camera and voice</h3><div class="mic-form-row"><button type="button" class="mic-plain mic-media-key" data-mic-camera aria-pressed="true" disabled>Camera off</button><button type="button" class="mic-plain mic-media-key" data-mic-mute aria-pressed="true" disabled>Muted</button></div><p class="mic-media-note" data-mic-media-note role="status" aria-live="polite"></p></section>`
      : "";
  const micPanel = micLive
    ? html`<section class="mic-panel" id="arena-mic" data-mic-panel aria-labelledby="mic-title" tabindex="0"><h2 class="sr-only" id="mic-title">Borrow the mic</h2>${seatKeys}<section class="mic-you" data-mic-you aria-labelledby="mic-you-title" hidden><h3 id="mic-you-title" data-mic-you-title></h3><form class="mic-form" data-mic-say><label class="sr-only" for="mic-say-text">Your words, shown on screen</label><textarea id="mic-say-text" name="text" maxlength="200" rows="3" required></textarea><div class="mic-form-row"><button type="submit" class="mic-key">Show on screen</button><button type="button" class="mic-plain" data-mic-end>End my turn</button></div></form></section><section class="mic-live" data-mic-live aria-label="The live mic" hidden><p class="mic-live-line" data-mic-live-line></p><div class="mic-fund" data-mic-fund hidden><p class="mic-fund-title"><span data-mic-fund-title></span><strong data-mic-fund-progress id="mic-fund-progress"></strong></p><div class="mic-meter" data-mic-fund-meter role="progressbar" aria-labelledby="mic-fund-progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div><div class="mic-fund-keep" data-mic-keep hidden>${micAmounts("keep")}</div></div><ul class="mic-queued" data-mic-queued aria-label="Mics waiting"></ul></section><p class="mic-state" data-mic-state></p><button type="button" class="mic-key mic-fire mic-fire-top" data-mic-fire-top hidden></button><div class="mic-switch" data-mic-switch data-shown="A" role="group" aria-label="Questions for" hidden>${(["A", "B"] as const).map((side) => html`<button type="button" class="mic-switch-key" data-mic-show="${side}" aria-pressed="${String(side === "A")}"><span>${firstName(side)}</span><span class="mic-switch-count" data-mic-switch-count></span></button>`)}</div><div class="mic-camps" data-mic-camps data-shown="A" hidden>${micCamp("A")}${micCamp("B")}</div><p class="mic-signin" data-mic-signin hidden><a href="/account?next=${encodeURIComponent("/debates/" + debate.slug)}">Sign in to ask or pledge →</a></p><p class="mic-status" data-mic-status role="status" aria-live="polite"></p><form class="mic-form mic-ask" data-mic-ask hidden><label class="sr-only" for="mic-ask-text" data-mic-ask-label>Your question</label><textarea id="mic-ask-text" name="text" maxlength="200" rows="2" placeholder="Your question" required></textarea><div class="mic-form-row"><label class="sr-only" for="mic-ask-pledge">Your pledge, in Yap Coins</label><input id="mic-ask-pledge" name="pledge" type="number" inputmode="numeric" min="1" step="1" value="10" required><button type="submit" class="mic-key" data-mic-ask-submit>Ask</button><button type="button" class="mic-plain" data-mic-ask-cancel>Cancel</button></div></form><form class="mic-form mic-back" data-mic-back hidden><div class="mic-form-row"><label class="sr-only" for="mic-back-amount">Pledge, in Yap Coins</label><input id="mic-back-amount" name="amount" type="number" inputmode="numeric" min="1" step="1" value="25" required><label class="sr-only" for="mic-back-add">Comment under the question, optional</label><input id="mic-back-add" name="add" type="text" maxlength="200" autocomplete="off" placeholder="Comment (optional)"></div><div class="mic-form-row"><button type="submit" class="mic-key" data-mic-back-submit>Pledge</button><button type="button" class="mic-plain" data-mic-back-cancel>Cancel</button></div></form></section>`
    : "";
  // Decision 0019: the asker's seat, which the seam opens between the two
  // debaters: their camera (media-tracks.ts moves it in), or a ring for
  // their voice, or their typed words, with their name and the words on
  // screen beside it (frontend/mic.ts).
  const seat =
    seam && micLive
      ? html`<section class="mic-seat" data-mic-seat data-look="typed" aria-label="The asker" hidden><div class="mic-seat-picture" data-mic-seat-picture><span class="mic-seat-voice" aria-hidden="true"><span class="mic-seat-ring"><svg class="mic-seat-icon" viewBox="0 0 24 24"><path d="M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/></svg></span><span class="mic-seat-look" data-mic-seat-look></span></span><p class="mic-seat-name"><b data-mic-seat-name></b><span class="mic-seat-tag" data-mic-seat-tag>Yapper</span></p></div><div class="mic-seat-meta"><p class="mic-seat-kicker" data-mic-seat-kicker></p><p class="mic-seat-text" data-mic-seat-text></p></div></section>`
      : "";
  // Over the video: who has the mic and the words on screen, and the "Yapper
  // incoming" animation when a mic starts (F15). Both sit in the video
  // surface, so the phone full screen shows them too.
  const micStage = micLive
    ? html`${seat}<div class="mic-band" data-mic-band hidden><p class="mic-band-kicker" data-mic-band-kicker></p><p class="mic-band-line" data-mic-band-line></p><p class="mic-band-text" data-mic-band-text></p><p class="mic-band-fund" data-mic-band-fund hidden><span data-mic-band-fund-label></span><span class="mic-meter" aria-hidden="true"><span></span></span></p></div><div class="mic-incoming" data-mic-incoming aria-hidden="true" hidden><div class="mic-incoming-inner"><span class="mic-incoming-word"><span>Yapper</span></span><span class="mic-incoming-word mic-incoming-second"><span>incoming</span></span><span class="mic-incoming-rule"></span><p class="mic-incoming-who"><strong data-mic-incoming-asker></strong> <span data-mic-incoming-target></span></p><p class="mic-incoming-cut" data-mic-incoming-cut></p></div></div><button type="button" class="mic-invite" data-mic-invite hidden><span class="mic-invite-word"><span>Yappers,</span></span><span class="mic-invite-word mic-invite-second"><span>the mic is open</span></span><span class="mic-invite-line">Ask ${firstName("A")} or ${firstName("B")} your question</span></button><p class="sr-only" role="status" aria-live="polite" data-mic-announce></p>`
    : "";

  // Decision 0015: the debate's last-answer figure on the video's bottom edge.
  // Only a debate whose question is the topic title counts. It is rendered
  // empty; frontend/endorsement-bar.ts fills it from the window list. Its
  // readout line shows only in the phone full screen's dock (Decision 0016).
  const bar =
    endorsementBar && debate.proposition === debate.topic.title
      ? html`<div class="arena-endorsement" data-endorsement-bar data-debate-id="${id}" data-empty="true" role="meter" tabindex="0" aria-label="Viewers' last answers" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="No results revealed yet" aria-describedby="arena-endorsement-card" data-side-a="${debate.topic.sideALabel}" data-side-b="${debate.topic.sideBLabel}"${debate.sideAIsYes === false ? html` data-side-a-is-yes="false"` : ""}><span class="arena-endorsement-readout" aria-hidden="true"><span class="arena-endorsement-yes"><b data-endorsement-yes></b> Yes</span><span class="arena-endorsement-no">No <b data-endorsement-no></b></span></span><span class="arena-endorsement-fill"></span></div><div class="arena-endorsement-card" id="arena-endorsement-card" role="tooltip" data-endorsement-card hidden></div>`
      : "";

  // Decision 0016: the phone full screen's own parts, inside the video
  // surface and shown only while it is open (frontend/watch-screen.ts).
  // The cameras, the LIVE corner, the chat and the last-answer bar are the
  // page's own, placed by CSS or moved in while it is open.
  const watchIcon = (
    name:
      "back" | "more" | "chat" | "turns" | "mic" | "share" | "close" | "pause",
  ) => {
    const paths = {
      back: html`<path d="M15 5l-7 7 7 7"/>`,
      more: html`<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>`,
      chat: html`<path d="M4 5h16v11H9l-5 4z"/>`,
      turns: html`<path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>`,
      mic: html`<path d="M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/>`,
      share: html`<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v6h14v-6"/>`,
      close: html`<path d="M6 6l12 12M18 6 6 18"/>`,
      pause: html`<path d="M9 5v14M15 5v14"/>`,
    };
    return html`<svg class="watch-svg" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
  };
  const watchTag = (side: "A" | "B") => {
    const profile = side === "A" ? debate.speakerA : debate.speakerB;
    const label =
      side === "A" ? debate.topic.sideALabel : debate.topic.sideBLabel;
    return html`<p class="watch-tag" data-side="${side}">${profile ? html`<img class="watch-tag-avatar" src="${avatarAsset(profile.avatarId)}" alt="">` : html`<span class="watch-tag-avatar" aria-hidden="true">?</span>`}<span class="watch-tag-who"><strong>${profile ? profile.displayName : "Speaker to be announced"}</strong><span>${label}</span></span><span class="watch-eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="watch-tag-next" aria-hidden="true">NEXT</span><span class="sr-only" data-watch-tag-state></span></p>`;
  };
  // D7: the ··· sheet holds the page's own Outline, About and positions,
  // moved into these slots
  // while it is open (frontend/watch-screen.ts) and put back when it closes.
  const moreItem = (slot: string, label: string) =>
    html`<details class="watch-more-item"><summary>${label}</summary><div class="watch-more-slot" data-more-slot="${slot}"></div></details>`;
  const moreBody = html`${liveOutline ? moreItem("outline", "Outline") : ""}${moreItem("about", "About")}<div class="watch-more-slot watch-more-positions" data-more-slot="positions"><p class="watch-more-empty">Your positions · none yet</p></div>`;
  const watchSheet = (name: "turns" | "more" | "mic", title: string) =>
    html`<section class="watch-sheet" data-watch-sheet="${name}" role="dialog" aria-labelledby="watch-${name}-title" tabindex="-1" hidden><span class="watch-sheet-handle" aria-hidden="true"></span><div class="watch-sheet-head"><h2 id="watch-${name}-title">${title}</h2><button type="button" class="watch-round" data-watch-sheet-close aria-label="Close">${watchIcon("close")}</button></div><div class="watch-sheet-body" data-${name}-sheet-body>${name === "more" ? moreBody : ""}</div></section>`;
  const watchUi = html`<div class="watch-ui" data-watch-ui><button type="button" class="watch-stage" data-watch-stage aria-label="Show controls" aria-expanded="false"></button><div class="watch-cams" data-watch-cams aria-hidden="true"><div class="watch-cam" data-watch-cam="A"></div><div class="watch-cam" data-watch-cam="B"></div></div><div class="watch-shade watch-shade-top" aria-hidden="true"></div><div class="watch-shade watch-shade-bottom" aria-hidden="true"></div><div class="watch-segments" data-watch-segments role="img" aria-label="Turns"></div><button type="button" class="watch-icon watch-back" data-watch-back data-watch-control aria-label="Back">${watchIcon("back")}</button><button type="button" class="watch-icon watch-more" data-watch-open="more" data-watch-control aria-label="More" aria-haspopup="dialog">${watchIcon("more")}</button><div class="watch-tags" data-watch-control>${watchTag("A")}${watchTag("B")}</div><div class="watch-clock" data-watch-clock role="timer"><span class="watch-ring" aria-hidden="true"></span><span class="watch-clock-face" aria-hidden="true"><span class="watch-clock-next">NEXT</span><span class="watch-clock-time" data-watch-clock-time></span><span class="watch-clock-turn" data-watch-clock-turn></span></span></div><div class="watch-rail"><button type="button" class="watch-rail-button" data-watch-chat-toggle aria-label="Show chat" aria-pressed="false"><span class="watch-round">${watchIcon("chat")}</span><span class="watch-rail-label" aria-hidden="true">Chat</span></button><button type="button" class="watch-rail-button" data-watch-open="turns" aria-label="Turns" aria-haspopup="dialog"><span class="watch-round">${watchIcon("turns")}</span><span class="watch-rail-label" aria-hidden="true">Turns</span></button>${micLive ? html`<button type="button" class="watch-rail-button watch-mic" data-watch-open="mic" aria-label="Mic" aria-haspopup="dialog" hidden><span class="watch-round">${watchIcon("mic")}<span class="watch-mic-badge" data-mic-badge></span></span><span class="watch-rail-label" aria-hidden="true">Mic</span></button>` : ""}<button type="button" class="watch-rail-button watch-share" data-watch-share aria-label="Share"><span class="watch-round">${watchIcon("share")}</span><span class="watch-rail-label" aria-hidden="true">Share</span></button></div><div class="watch-chat" data-watch-chat></div><p class="watch-question" id="watch-question" data-watch-control>${title}</p><p class="watch-status" data-watch-status aria-hidden="true"></p><p class="watch-toast" data-watch-toast role="status" aria-live="polite"></p><button type="button" class="watch-sound" data-watch-sound hidden>Enable sound</button><button type="button" class="watch-pause" data-watch-pause data-watch-control aria-label="Pause" hidden>${watchIcon("pause")}</button><div class="watch-dock" data-watch-dock><div class="watch-bar" data-watch-bar></div><div class="watch-keys" role="group" aria-label="Your answer"><button type="button" class="watch-key" data-watch-key="YES" data-look="off" disabled>Yes</button><button type="button" class="watch-key" data-watch-key="NO" data-look="off" disabled>No</button></div></div><div class="watch-plate" data-watch-plate></div>${watchSheet("turns", "Turns")}${watchSheet("more", "More")}${micLive ? watchSheet("mic", "Mic") : ""}</div>`;

  // On computers and tablets the debaters and the turn clock sit over the
  // video instead of in a panel under it: a name tag in each camera's top
  // corner and a small clock on the seam between them. frontend/stage-hud.ts
  // runs the clock; frontend/debate-layout.ts marks who is speaking.
  const stageTag = (side: "A" | "B") => {
    const profile = side === "A" ? debate.speakerA : debate.speakerB;
    const label =
      side === "A" ? debate.topic.sideALabel : debate.topic.sideBLabel;
    return html`<p class="stage-tag" data-stage-tag="${side}">${profile ? html`<img class="stage-tag-avatar" src="${avatarAsset(profile.avatarId)}" alt="">` : html`<span class="stage-tag-avatar" aria-hidden="true">?</span>`}<span class="stage-tag-who">${profile ? html`<a href="/people/${encodeURIComponent(profile.handle)}">${profile.displayName}</a>` : html`<strong>Speaker to be announced</strong>`}<span>${label}</span></span><span class="stage-eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="sr-only" data-stage-tag-state></span></p>`;
  };
  const stageHud = html`<div class="stage-hud" data-stage-hud>${stageTag("A")}<div class="stage-clock" data-stage-clock role="timer"><span class="stage-ring" aria-hidden="true"></span><span class="stage-clock-face" aria-hidden="true"><span class="stage-clock-next">NEXT</span><span class="stage-clock-time" data-stage-clock-time></span><span class="stage-clock-turn" data-stage-clock-turn></span></span></div>${stageTag("B")}</div>`;

  // The video's empty state before the media starts and after it ends.
  const stageTitle = upcoming
    ? start
      ? `Starts ${start.full}`
      : "The stage is set"
    : live
      ? "The debate is live"
      : replay
        ? "Watch the replay"
        : debate.status === "ended"
          ? "Debate ended"
          : mode;
  const stageLine = upcoming
    ? "Video appears here when the debate begins."
    : live
      ? ""
      : replay
        ? ""
        : debate.status === "ended"
          ? ""
          : "This debate isn't taking place.";
  // The centre of the scoreboard: the turn clock (PR 2 draws the emblem
  // around it), a word when no turn is running, and the turn below it.
  const hole = upcoming
    ? (start?.day ?? "Soon")
    : replay
      ? "Replay"
      : live
        ? ""
        : "Closed";
  const turnTotal = timing
    ? `${timing.turnCount} turn${timing.turnCount === 1 ? "" : "s"}`
    : "";

  const card = (side: "A" | "B") => {
    const profile = side === "A" ? debate.speakerA : debate.speakerB;
    const label =
      side === "A" ? debate.topic.sideALabel : debate.topic.sideBLabel;
    return html`<div class="arena-side" data-side="${side}"><span class="arena-avatar" aria-hidden="true">${profile ? html`<img class="avatar-img" src="${avatarAsset(profile.avatarId)}" alt="">` : "?"}</span><span class="arena-side-who">${profile ? html`<a class="arena-side-name" href="/people/${encodeURIComponent(profile.handle)}">${profile.displayName}</a>` : html`<span class="arena-side-name">Speaker to be announced</span>`}<span class="arena-side-meta">${profile ? html`<span class="arena-side-handle">@${profile.handle}</span>` : ""}<span class="arena-side-state" data-side-state></span></span></span><span class="arena-side-pill">${label}</span></div>`;
  };
  // Over each debater's video: a frame that lights up while they have the
  // floor, and their name and handle, shown on hover. The scoreboard names
  // them for screen readers.
  const frame = (side: "A" | "B") => {
    const profile = side === "A" ? debate.speakerA : debate.speakerB;
    return html`<div class="arena-frame" data-side="${side}">${profile ? html`<p class="arena-frame-tag"><span class="arena-frame-name">${profile.displayName}</span><span class="arena-frame-handle">@${profile.handle}</span></p>` : ""}</div>`;
  };

  // Results by turn (direction BC1's replay board): a bar per turn around a
  // 50% line. On a replay it sits under the scoreboard; elsewhere it is the
  // rail panel's Results tab, which scrolls, so it takes focus there. With
  // Bots mode on, the bot history's line chart comes first, as before, until
  // a turn is revealed; its price inspector moves under the bars then.
  const priceInspector = html`<section class="arena-price-inspector" aria-labelledby="arena-price-title"><svg class="arena-price-scale" viewBox="0 0 720 104" role="img" aria-labelledby="arena-price-scale-title"><title id="arena-price-scale-title">Typical limits and drawn price, shown once results are revealed</title><line x1="46" x2="652" y1="28" y2="28" class="arena-price-track"/><g data-price-drawing></g>${[0, 25, 50, 75, 100].map((p) => html`<line x1="${46 + p * 6.06}" x2="${46 + p * 6.06}" y1="48" y2="53" class="arena-price-tick"/><text x="${46 + p * 6.06}" y="91" text-anchor="middle">${p === 100 ? "1 YC" : p ? (p / 100).toFixed(2) : "0"}</text>`)}</svg><p class="arena-price-order" data-price-order aria-hidden="true" hidden></p><div class="arena-price-heading"><h4 id="arena-price-title">Price and typical limits</h4><div class="arena-price-navigation"><button type="button" data-price-previous aria-label="Previous settled round" disabled>←</button><label class="sr-only" for="arena-price-round">Inspect a settled round</label><select id="arena-price-round" data-price-round disabled><option value="">No settled rounds</option></select><span class="arena-price-turn" data-price-turn></span><button type="button" data-price-next aria-label="Next settled round" disabled>→</button></div></div><p class="arena-price-context" data-price-context>Choose a round to see its drawn price.</p><div class="arena-offer-values"><div><span>Drawn Yes price</span><strong data-price-yes>—</strong></div><div><span>No price</span><strong data-price-no>—</strong></div></div><p class="arena-price-range" data-price-range hidden>Drawn over the whole range, from 0 to 1 YC.</p><p class="arena-price-explanation" data-price-explanation>Typical limits stay hidden until a turn’s results are revealed.</p><p class="arena-price-legend"><span class="lavender">● Typical limits / drawn price</span><span class="yes">│ Final yes share</span></p></section>`;
  const windowLength = timing
    ? `${timing.turnSeconds}-second window`
    : "turn's window";
  // The viewer's own revealed results and open positions, which
  // frontend/stake-panel.ts fills: with the results, not under Yes and No.
  const ownResults = html`<section class="stake-results" data-stake-results aria-labelledby="stake-results-title" hidden><h3 id="stake-results-title" data-stake-results-title></h3><ul data-stake-results-list></ul></section><details class="stake-positions" data-stake-positions-wrap hidden><summary>Your positions <span data-stake-positions-count></span></summary><ul data-stake-positions></ul></details>`;
  const results = html`<section class="arena-results" id="arena-results"${replay ? "" : html` tabindex="0"`} aria-labelledby="arena-results-title"><div class="arena-chart-panel">${ownResults}<header class="arena-results-head"><h2 class="arena-section-title" id="arena-results-title">${inscription("Results by turn")}</h2><p class="arena-results-sub arena-results-sub-wide">Share who said yes in each ${windowLength} · bars rise for a yes majority and drop for a no majority</p><p class="arena-results-sub arena-results-sub-phone">Share who said yes in each ${windowLength}<span data-price-hint${duelRule ? html` hidden` : ""}> · tap a turn for its price draw</span></p></header><p class="arena-results-status" data-results-status role="status" hidden>Results paused · reconnecting…</p><p class="arena-turn-caption" data-turn-caption></p><div class="arena-turns" data-turn-bars hidden><span class="arena-turns-even" aria-hidden="true">50%</span><ol class="arena-turns-list" data-turn-bar-list aria-label="Yes share by turn"></ol><p class="sr-only" id="arena-turns-hint">${replay ? "Choose a turn to see its result and play the replay from its start." : "Choose a turn to see its result."}</p></div><p class="arena-turns-empty" data-turn-empty${enabled ? html` hidden` : ""}>Results appear here once a turn's Yap Coins results are revealed.</p>${enabled ? html`<div class="arena-line-chart" data-line-chart><div class="arena-graph-main" data-arena-graph-main><div class="arena-chart-top"><div class="arena-round-state"><span data-arena-round-label>Round history</span><span class="arena-state-chip" data-arena-round-state>${replay ? "replay" : "waiting"}</span></div><span data-arena-countdown aria-live="off">Waiting for a round</span><div class="arena-volume"><span>Coins traded in these rounds</span><strong data-arena-volume>— Yap Coins</strong><small data-arena-participants>Revealed answers</small></div></div><p class="arena-chart-question">Share of people who said yes to:</p><h3 id="arena-chart-title">“${title}”</h3><div class="arena-chart-wrap" data-arena-chart><div class="arena-chart-plot"><svg class="arena-chart" viewBox="0 0 720 330" role="group" aria-labelledby="endorsement-chart-title endorsement-chart-desc"><title id="endorsement-chart-title">Share of yes answers by round</title><desc id="endorsement-chart-desc">Yes and no shares appear once each round’s results are revealed.</desc><defs><linearGradient id="arena-yes-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f7f7f7" stop-opacity=".28"/><stop offset="100%" stop-color="#f7f7f7" stop-opacity="0"/></linearGradient><linearGradient id="arena-no-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff536c" stop-opacity=".16"/><stop offset="100%" stop-color="#ff536c" stop-opacity="0"/></linearGradient></defs><g class="arena-chart-grid">${[0, 25, 50, 75, 100].map((p) => html`<line x1="46" x2="652" y1="${284 - p * 2.5}" y2="${284 - p * 2.5}"/><text x="34" y="${289 - p * 2.5}" text-anchor="end">${p}%</text>`)}</g><g data-chart-series></g><g data-chart-ticks></g><g data-chart-badges pointer-events="none"></g><g data-chart-cursor pointer-events="none"></g></svg><div class="arena-chart-empty" data-chart-empty>No revealed results or shared bot history for this debate yet.</div></div>${priceInspector}</div><div class="arena-chart-footer"><div class="arena-chart-key"><span class="yes">● YES</span><span class="no">● NO</span></div><span class="arena-sync" data-arena-sync>Revealed results · updates automatically</span></div><p class="arena-chart-help">Hover, touch or use arrow keys to inspect a round and its argument. Results stay hidden until they’re revealed.</p></div></div>` : ""}<details class="arena-price-details" data-price-details hidden><summary><span class="arena-price-wide">Price and typical limits</span><span class="arena-price-phone">Price draw · <i>a</i> &lt; <i>p</i> &lt; <i>b</i></span></summary>${enabled ? "" : priceInspector}</details></div><section class="arena-arguments" data-shared-arguments hidden><h2>Behind the position <small>Synthetic argument endorsements</small></h2><div data-shared-argument-list></div></section></section>`;

  return html`<div class="arena-workspace" data-arena data-a4-inline="${id}" data-bot-history="${String(enabled)}" data-debate-id="${id}" data-demo="${String(debate.isDemo)}" data-debate-status="${debate.status}" data-emblem="${asset("landing/yaparena-emblem.png")}"${mic ? html` data-mic="true"` : ""}${timing ? html` data-turn-count="${timing.turnCount}" data-turn-seconds="${timing.turnSeconds}"` : ""}>
    ${matchmaking ? html`<div class="queue-banner" data-queue-banner role="status" aria-live="polite" hidden></div>` : ""}<section class="arena-watch" aria-label="${replay ? "Debate replay" : "Debate broadcast"}" data-media-event="${id}"${autoWatch ? html` data-media-autowatch` : ""} data-media-replay-player="${asset("replay.bundle.js")}"><span class="sr-only">LIVE DEBATE & REPLAY</span>
      <div class="arena-video-slot"><div class="arena-video-surface" data-arena-video>
        <div class="arena-video-overlay arena-video-topic"><h1>${title}</h1><span>${debate.topic.title}</span></div>
        <div class="arena-video-overlay arena-video-status"><span class="arena-broadcast-badge${live ? " is-live" : ""}">${live ? html`<span class="arena-live-dot" aria-hidden="true"></span>` : ""}${mode}</span>${debate.isDemo ? html`<span class="arena-demo">Demo</span>` : ""}<span class="arena-watch-count" title="Browser tabs playing this debate right now" data-arena-viewers>— watching</span><span class="arena-watch-time" data-arena-playback></span></div>
        <div class="arena-video-empty">${upcoming || replay || debate.status === "ended" ? html`<img class="arena-emblem" src="${asset("landing/yaparena-emblem.png")}" alt="" width="2048" height="1715" decoding="async">` : ""}<p class="arena-stage-title">${inscription(stageTitle)}</p><p class="arena-stage-line"${live ? html` data-turn-summary` : ""}>${stageLine}</p><div class="arena-stage-actions">${notify ? html`<button type="button" class="arena-primary arena-notify" data-debate-notify="${id}" data-starts-at="${notify}"${pushKey ? html` data-push-key="${pushKey}"` : ""} aria-pressed="false">${icon("bell")}<span data-debate-notify-label>Notify me</span></button>` : ""}<button type="button" class="arena-primary" data-media-viewer hidden>${icon("play")}Join as viewer</button><button type="button" class="arena-primary" data-media-replay hidden>${icon("play")}Play replay</button>${notify ? html`<p class="arena-notify-status" data-debate-notify-status role="status" aria-live="polite"></p>` : ""}</div>${replay && timing ? html`<p class="arena-stage-line">${turnTotal} · ${clock(timing.turnCount * timing.turnSeconds)}</p>` : ""}</div>
        <div class="media-videos" data-media-videos role="group" aria-label="Live debate video"></div><div class="arena-frames" aria-hidden="true">${frame("A")}${frame("B")}</div>
        <video data-media-replay-video controls playsinline crossorigin="anonymous" preload="none" hidden><track kind="captions" src="/api/media/events/${id}/captions.vtt" srclang="en" label="English captions"></video>
        <section class="arena-chat live-chat" id="arena-chat" data-community-event="${id}" data-community-demo="${String(debate.isDemo)}" data-community-chat-panel aria-labelledby="community-chat-title"><div class="live-chat-heading"><h2 id="community-chat-title">${inscription("Chat")}</h2><span class="live-chat-connection" data-community-connection role="status" aria-live="polite">Connecting…</span><details class="chat-more" data-chat-more><summary aria-label="Like, share or report this debate">${icon("more")}</summary><div class="chat-more-panel"><div class="community-toolbar"><button type="button" data-community-like aria-pressed="false">Like this event</button><span data-community-likes>0 likes</span><button type="button" data-community-share>Copy event link</button><button type="button" data-community-refresh>Check chat now</button></div><p><a href="/debates/${slug}/qr.svg" target="_blank" rel="noopener">Event QR code ↗</a> · <a href="/overlay/${slug}" target="_blank" rel="noopener">Broadcast overlay ↗</a></p><p>Likes and chat show interest only. They are not votes or official event support.</p><form data-community-report-form><label for="community-report-reason">Reason</label><select id="community-report-reason" name="reasonCode" required><option value="">Choose a reason</option><option value="harassment">Harassment</option><option value="hate">Hate</option><option value="threat">Threat</option><option value="spam">Spam</option><option value="privacy">Privacy</option><option value="other">Other</option></select><label for="community-report-detail">What happened?</label><textarea id="community-report-detail" name="detail" minlength="10" maxlength="500" rows="3" required></textarea><button type="submit">Submit private report</button></form><a href="/account/moderation">My reports and appeals</a></div></details></div><p class="live-chat-state" data-community-chat-state role="status" aria-live="polite"></p><button type="button" class="chat-older" data-community-older hidden>Load earlier messages</button><ol class="community-messages" data-community-messages aria-label="Event chat messages" tabindex="0"></ol><button type="button" class="chat-new" data-community-new hidden></button><form data-community-chat-form><label class="sr-only" for="community-chat-body">Message this event</label><div class="arena-chat-compose"><textarea aria-describedby="community-chat-help" id="community-chat-body" name="body" maxlength="500" rows="1" placeholder="Say something…" required></textarea><button type="submit" aria-label="Send message">${icon("send")}</button></div><p class="form-help" id="community-chat-help">Published profile required. Enter sends · Shift+Enter adds a line.</p><p data-community-cooldown aria-live="off"></p><p class="sr-only" data-community-announcement role="status" aria-live="polite"></p><p data-community-send-status role="status" aria-live="polite"></p></form><p class="chat-status" role="status" aria-live="polite" data-community-status>Loading community activity…</p></section>
        <button type="button" class="arena-chat-toggle" data-chat-toggle aria-pressed="true" aria-controls="arena-chat" title="Hide chat">${icon("chat")}<span class="sr-only">Show chat over the video</span></button>
        <button type="button" class="arena-video-expand" data-video-expand aria-label="Enlarge video" aria-expanded="false" title="Enlarge video">${icon("expand")}</button>${stageHud}${micStage}${bar}${watchUi}
      </div></div>${replay ? html`<div class="arena-timeline" data-replay-timeline data-waiting role="group" aria-label="Replay timeline by turn"><ol class="arena-timeline-list" data-replay-timeline-list></ol></div>` : ""}${liveOutline ? html`<link rel="stylesheet" href="${asset("live-outline.css")}">` : ""}${micLive ? html`<link rel="stylesheet" href="${asset("mic.css")}">` : ""}${liveOutline && !replay ? html`<div class="live-captions" data-live-captions hidden><p class="live-captions-text" data-live-captions-text></p><button type="button" class="live-captions-toggle" data-live-captions-toggle aria-pressed="true">Captions</button></div>` : ""}
      <div class="media-status-row"><p data-media-status role="status" aria-live="polite">Checking media availability…</p><p data-media-microphone role="status" aria-live="polite" hidden></p></div>
      <div class="media-actions"><button type="button" data-media-speaker hidden>Check camera and join as speaker</button><button type="button" data-media-sound hidden>Enable sound</button><button type="button" data-media-mute aria-pressed="false" hidden>Mute microphone</button><button type="button" data-media-leave hidden>Leave live debate</button></div>
      <details class="media-operator" data-media-operator hidden><summary>Operator controls</summary><label>Reason for action<input data-media-reason maxlength="500" minlength="5" placeholder="Describe the action or incident"></label><div class="media-actions"><button type="button" data-media-action="start">Start</button><button type="button" data-media-action="pause">Pause</button><button type="button" data-media-action="resume">Resume</button><button type="button" data-media-action="end">End</button><button type="button" data-media-action="replay">Publish replay</button>${seam && micLive ? html`<button type="button" data-media-action="cut-asker" hidden>Cut asker's camera and voice</button>` : ""}</div><label>Reviewed WebVTT captions<textarea data-media-captions rows="5" maxlength="200000" placeholder="WEBVTT"></textarea></label><button type="button" data-media-captions-submit>Publish captions</button></details>
      <p class="sr-only" role="status" aria-live="polite" data-turn-announce></p><div class="arena-scoreboard" data-scoreboard>${card("A")}<div class="arena-turn"><div class="arena-turn-face"><strong class="arena-clock" data-media-clock aria-live="off"></strong><span class="arena-turn-hole" data-turn-hole>${hole ? inscription(hole) : ""}</span></div><span class="arena-turn-label" data-turn-label>${turnTotal && !live ? inscription(turnTotal) : ""}</span></div>${card("B")}${liveOutline ? html`<p class="arena-now" data-outline-now hidden><span class="arena-now-kicker" data-outline-now-kicker></span><span class="arena-now-label" data-outline-now-label></span></p>` : ""}</div>${replay ? results : ""}
    </section>
    <aside class="arena-rail" aria-label="${replay ? "Your answer and the AI outline" : "Your answer, the AI outline and results"}">
      <section class="stake-panel" data-stake-panel data-debate-id="${id}" data-debate-slug="${debate.slug}" data-debate-status="${debate.status}" data-speaker-a="${debate.speakerA?.displayName ?? "Speaker A"}" data-speaker-b="${debate.speakerB?.displayName ?? "Speaker B"}" data-side-a="${debate.topic.sideALabel}" data-side-b="${debate.topic.sideBLabel}" data-scheduled-at="${debate.scheduledAt ? new Date(debate.scheduledAt).toISOString() : ""}" aria-label="Answer this turn"><button type="button" class="stake-sheet-close" data-sheet-close>${icon("back")}Back</button><div class="stake-turn" data-stake-turn hidden><strong class="stake-turn-title" data-stake-turn-title></strong><p class="stake-meta" data-stake-meta></p><span class="stake-clock" data-stake-clock></span><div class="stake-progress" data-stake-progress role="progressbar" aria-label="Time left to answer this turn" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div></div><p class="stake-status" data-stake-status role="status" aria-live="polite">Checking this debate's Yap Coins rounds…</p><div class="stake-sides" role="group" aria-label="Your answer"><button type="button" class="stake-side stake-yes" data-stake-side="YES" aria-pressed="false" disabled>Yes</button><button type="button" class="stake-side stake-no" data-stake-side="NO" aria-pressed="false" disabled>No</button></div><form class="stake-ticket" data-stake-ticket hidden><div class="stake-ticket-head"><h2 class="stake-ticket-side" data-stake-ticket-side></h2><span class="stake-ticket-clock" data-stake-ticket-clock></span><button type="button" class="stake-ticket-close" data-sheet-close aria-label="Close">${icon("close")}</button></div><fieldset class="stake-size"><legend>Size</legend><div class="stake-chips">${[10, 25, 50, 75, 100].map((size) => html`<button type="button" data-stake-size="${size}" aria-pressed="${String(size === 10)}">${size}</button>`)}</div></fieldset><label class="stake-read" data-stake-read-wrap>What share will say yes this turn?<span class="stake-read-row"><input type="range" name="read" min="1" max="99" step="1" value="50"><output data-stake-read-out>50%</output></span></label><p class="stake-error" data-stake-error role="alert"></p><button type="submit" class="stake-confirm" data-stake-confirm></button><p class="stake-final">Final once placed. Yap Coins are play money with no cash value.</p></form><div class="stake-receipt" data-stake-receipt hidden></div><p class="stake-signin" data-stake-signin hidden><a href="/account?next=${encodeURIComponent("/debates/" + debate.slug)}">Sign in to answer →</a></p></section>
      <section class="arena-insight" data-insight aria-label="${replay ? "AI outline and about" : "AI outline, results and about"}"><div class="arena-tabs" role="tablist" aria-label="Show" data-arena-tabs>${liveOutline ? html`<button type="button" role="tab" id="arena-tab-outline" aria-controls="arena-outline" aria-selected="true"><span class="outline-name-wide">AI outline</span><span class="outline-name-phone">Arguments</span></button>` : ""}<button type="button" role="tab" id="arena-tab-chat" aria-controls="arena-chat" aria-selected="false" tabindex="-1">Chat<span data-chat-unseen></span></button>${micLive ? html`<button type="button" role="tab" id="arena-tab-mic" aria-controls="arena-mic" aria-selected="false" tabindex="-1" hidden>Mic<span class="mic-tab-badge" data-mic-badge></span></button>` : ""}${replay ? "" : html`<button type="button" role="tab" id="arena-tab-results" aria-controls="arena-results" aria-selected="${String(!liveOutline)}"${liveOutline ? html` tabindex="-1"` : ""}>Results</button>`}<button type="button" role="tab" id="arena-tab-about" aria-controls="arena-about" aria-selected="${String(replay && !liveOutline)}"${replay && !liveOutline ? "" : html` tabindex="-1"`}>About</button></div>
${
  liveOutline
    ? html`<section class="live-outline" id="arena-outline" data-live-outline${live ? html` data-outline-live` : ""} aria-labelledby="live-outline-title"><header class="live-outline-head"><h2 id="live-outline-title"><span class="outline-name-wide">${inscription("AI outline")}</span><span class="outline-name-phone">${inscription("Arguments")}</span></h2></header><div class="live-outline-body" tabindex="0" aria-label="AI outline, newest turn first"><div class="live-outline-group live-outline-now"><p class="live-outline-turn" data-live-outline-turn>Appears when a debater speaks</p><ol class="live-outline-arguments live-outline-current" data-live-outline-arguments></ol></div><div class="live-outline-earlier" data-live-outline-earlier hidden><h3 class="sr-only">Earlier turns</h3><ol data-live-outline-turns></ol></div></div><p class="live-outline-note">Written by AI from the live transcript, in the speaker’s language. It can be wrong; debaters can flag mistakes.</p><p class="sr-only" role="status" aria-live="polite" data-live-outline-announce></p><template data-live-outline-state>${JSON.stringify(
        {
          debateId: id,
          live,
          replay,
          sides: {
            A: {
              name: debate.speakerA?.displayName ?? null,
              label: debate.topic.sideALabel,
            },
            B: {
              name: debate.speakerB?.displayName ?? null,
              label: debate.topic.sideBLabel,
            },
          },
          state: liveOutline.state,
        },
      )}</template></section>`
    : ""
}
      ${replay ? "" : results}${micPanel}
      <section class="arena-about arena-info-card" id="arena-about" aria-labelledby="arena-info-title"><h2 class="arena-section-title" id="arena-info-title">${inscription("About this debate")}</h2><p class="arena-about-lead">A ${replay ? "recorded" : "public"} debate on <a href="/topics/${encodeURIComponent(debate.topic.slug)}">${debate.topic.title}</a> · ${debate.isDemo ? "Synthetic demo" : "Public debate"}</p><dl class="arena-info"><div><dt>Debate</dt><dd>${mode}</dd></div><div><dt>Scheduled</dt><dd>${start ? start.full : "To be announced"}</dd></div><div><dt>Rules version</dt><dd>${debate.rulesVersion}</dd></div><div><dt>How results work</dt><dd><span data-results-rule="a4"${duelRule ? html` hidden` : ""}>Each turn, a Yes contract pays the share of people who said yes, and a No contract the share who said no. Every answer counts once, whatever its size.</span><span data-results-rule="duels"${duelRule ? "" : html` hidden`}>Each turn, you answer Yes or No and say what share of the others will say yes. Your size rides on that read: closer reads win Yap Coins from reads that were further off. Your Yes or No counts once in the share and carries no coins. A turn with too few people watching or answering returns every size.</span></dd></div></dl><p class="arena-info-note">The chart shows each turn's share of yes answers once its results are revealed.${enabled ? " Before that, it shows labeled practice rounds played by bots." : ""}${bar ? " The bar along the video's bottom edge counts each account's last answer in this debate." : ""}</p>${enabled ? html`<p class="arena-bots-link"><a href="/coins?debate=${id}">Practice with bots →</a></p>` : ""}<p class="arena-about-links"><a href="/debates/${slug}/qr.svg" target="_blank" rel="noopener">Event QR code ↗</a> · <a href="/overlay/${slug}" target="_blank" rel="noopener">Broadcast overlay ↗</a> · <a href="/account/moderation">My reports and appeals</a></p><p class="arena-about-links arena-site-links"><a href="/topics">Topics</a> · <a href="/coins">Yap Coins</a> · <a href="/about">About YAP Arena</a></p><p class="arena-disclosure">Yap Coins are play money with no cash value.${enabled ? html`<br>Bot activity is synthetic and labeled.` : ""}</p></section></section>
    </aside>
    <script type="module" src="${asset("a4-inline.js")}"></script>
    ${activity ? html`<template data-shared-bootstrap>${JSON.stringify(activity)}</template>` : ""}<script type="module" src="${asset("arena.js")}"></script><script type="module" src="${asset("stake-panel.js")}"></script><script type="module" src="${asset("media.bundle.js")}"></script><script type="module" src="${asset("community.js")}"></script><script type="module" src="${asset("debate-layout.js")}"></script><script type="module" src="${asset("turn-clock.js")}"></script><script type="module" src="${asset("watch-screen.js")}"></script><script type="module" src="${asset("stage-hud.js")}"></script>${replay ? html`<script type="module" src="${asset("replay-timeline.js")}"></script>` : ""}${bar ? html`<script type="module" src="${asset("endorsement-bar.js")}"></script>` : ""}${notify ? html`<script type="module" src="${asset("debate-notify.js")}"></script>` : ""}${mic ? html`<script type="module" src="${asset("mic.js")}"></script>` : ""}
  </div>`;
}
