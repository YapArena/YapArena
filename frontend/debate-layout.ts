// The debate page's layout behaviour (direction BC1,
// docs/debate-page-design.md): the scoreboard's speaking state and turn, the
// Outline | Chat tabs, the phone answer sheet and the visit's chat colours.
// It only reads the media, panel and chat state; it changes none of it.
import { inscribe } from "../src/features/discovery/inscribe.ts";
import { visitColors } from "./lib/visit-colors.js";
import {
  liveTurnView,
  openWindow,
  playingTurn,
  replayTurnView,
  type Side,
  type TurnDetail,
  type TurnView,
} from "./debate-layout-model.js";
import type { MicPastTurn } from "./mic-model.js";
import { onMic } from "./mic-state.js";
import type { PublicWindow } from "./stake-model.js";
import { onStakeWindows } from "./stake-windows.js";
import { PHONE_WATCH_QUERY } from "./watch-phone.js";
import type { RevealedWindow } from "./window-chart-model.js";

// The panel sends its whole public window list; the chart's event type
// names only the fields the chart reads.
const isTurnWindow = (window: RevealedWindow): window is PublicWindow =>
  "opensAt" in window && "side" in window;

const arena = document.querySelector<HTMLElement>("[data-arena]");
if (arena) {
  const debateId = arena.dataset.debateId!;
  const status = arena.dataset.debateStatus;
  const total = Number(arena.dataset.turnCount) || null;
  const panel = arena.querySelector<HTMLElement>("[data-stake-panel]");
  const names: Record<Side, string> = {
    A: panel?.dataset.speakerA ?? "Speaker A",
    B: panel?.dataset.speakerB ?? "Speaker B",
  };
  // Decision 0019: under Noir, a computer's room is the prototype's. The
  // stage fills the window under the header, chat is the panel's first tab
  // and the answer bar is the Call key's popover over the stage. Without
  // the switch, nothing below takes a Noir branch.
  const noir = document.documentElement.hasAttribute("data-noir");
  const noirRoom = matchMedia("(min-width: 960px) and (min-height: 500px)");
  const noirStage = () => noir && noirRoom.matches;

  // The visit's five landing colours, for chat author names (and the turn
  // clock's ember). The header paints with the same set (frontend/lib/visit-colors.ts).
  visitColors();

  // Dydema Capitals text: capitals with U shown as V for the eye, the real
  // spelling for screen readers.
  function inscribed(target: HTMLElement | null, text: string) {
    if (!target || target.dataset.text === text) return;
    target.dataset.text = text;
    if (!text) {
      target.replaceChildren();
      return;
    }
    const spoken = document.createElement("span");
    spoken.className = "sr-only";
    spoken.textContent = text;
    const shown = document.createElement("span");
    shown.className = "ins";
    shown.setAttribute("aria-hidden", "true");
    shown.textContent = inscribe(text.toLowerCase());
    target.replaceChildren(spoken, shown);
  }
  const hole = arena.querySelector<HTMLElement>("[data-turn-hole]");
  const label = arena.querySelector<HTMLElement>("[data-turn-label]");
  const summary = arena.querySelector<HTMLElement>("[data-turn-summary]");
  const cardStates = {
    A: arena.querySelector<HTMLElement>(
      '.arena-side[data-side="A"] [data-side-state]',
    ),
    B: arena.querySelector<HTMLElement>(
      '.arena-side[data-side="B"] [data-side-state]',
    ),
  };
  // Computers and tablets show the debaters as name tags over the video
  // (frontend/stage-hud.ts runs the clock between them).
  const stageTags = {
    A: arena.querySelector<HTMLElement>('[data-stage-tag="A"]'),
    B: arena.querySelector<HTMLElement>('[data-stage-tag="B"]'),
  };
  function apply(view: TurnView) {
    if (view.activeSide) arena!.dataset.activeSide = view.activeSide;
    else delete arena!.dataset.activeSide;
    for (const side of ["A", "B"] as const) {
      const node = cardStates[side];
      if (node && node.textContent !== view.states[side])
        node.textContent = view.states[side];
      const tag = stageTags[side];
      if (tag && tag.dataset.state !== view.states[side]) {
        tag.dataset.state = view.states[side];
        const spoken = tag.querySelector("[data-stage-tag-state]");
        if (spoken)
          spoken.textContent = view.states[side]
            ? `, ${view.states[side]}`
            : "";
      }
    }
    inscribed(hole, view.hole);
    inscribed(label, view.label);
    if (summary && summary.textContent !== view.summary)
      summary.textContent = view.summary;
  }

  let turn: TurnDetail | null = null;
  let windows: readonly PublicWindow[] = [];
  let position: number | null = null;
  // Decision 0018: a mic's turns, which the scoreboard names by their kind.
  let micTurns: readonly MicPastTurn[] | undefined;
  function render() {
    if (status === "replay" || status === "finalized") {
      if (position === null) return;
      const view = replayTurnView(
        playingTurn(windows, position),
        total,
        micTurns,
        names,
      );
      if (view) apply(view);
      return;
    }
    const offset = turn?.serverOffset ?? 0;
    const window =
      turn?.turnNumber == null
        ? openWindow(windows, Date.now() + offset)
        : null;
    const view = liveTurnView(turn, window, names, total, micTurns);
    if (view) apply(view);
  }
  onMic(debateId, (shared) => {
    micTurns = shared.mic?.turns;
    render();
  });
  window.addEventListener("yap:turn", (event) => {
    if (event.detail.debateId !== debateId) return;
    turn = event.detail;
    render();
  });
  onStakeWindows(debateId, (shared) => {
    windows = shared.filter(isTurnWindow);
    render();
  });
  window.addEventListener("yap:playback", (event) => {
    if (event.detail.debateId !== debateId) return;
    position = event.detail.positionSeconds;
    render();
  });
  // Without a media snapshot, the open turn window says who speaks; windows
  // open and close on their own clock.
  if (status === "live")
    setInterval(() => {
      if (!document.hidden && !turn) render();
    }, 1000);

  // The insight panel's tabs (WAI tabs pattern): AI outline, Results and
  // About in the rail, plus Chat when chat leaves the video: below 1200px,
  // and whenever the video is too small to leave room for chat over it
  // (under 800 × 480, about 1280 × 900 windows and smaller).
  const tablist = arena.querySelector<HTMLElement>("[data-arena-tabs]");
  const insight = arena.querySelector<HTMLElement>("[data-insight]");
  const chat = arena.querySelector<HTMLElement>("#arena-chat");
  const surface = arena.querySelector<HTMLElement>("[data-arena-video]");
  const chatHome = chat?.nextElementSibling ?? null;
  const narrow = matchMedia("(max-width: 1199px)");
  const fits = (width: number, height: number) => {
    const rem =
      parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return width >= 50 * rem && height >= 30 * rem;
  };
  const start = surface?.getBoundingClientRect();
  let roomy = start ? fits(start.width, start.height) : true;
  // Decision 0016: while the phone full screen is open, chat is its overlay
  // (frontend/watch-screen.ts says when).
  const watchChat = arena.querySelector<HTMLElement>("[data-watch-chat]");
  let watching = false;
  const inPanel = () => (noirStage() || narrow.matches || !roomy) && !watching;
  if (tablist && insight) {
    const tabs = [
      ...tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ];
    const chatTab = tabs.find((tab) => tab.id === "arena-tab-chat");
    // Under Noir on a computer the tabs take the prototype's order: Chat,
    // then the outline and the mic, then Results and About. A replay's
    // results, under the stage elsewhere, join the panel as a tab of their
    // own. Arrow keys follow the order shown.
    const chatTabNext = chatTab?.nextElementSibling ?? null;
    const replayResults = noir
      ? arena.querySelector<HTMLElement>(".arena-watch > #arena-results")
      : null;
    const resultsHome = replayResults
      ? {
          parent: replayResults.parentElement!,
          next: replayResults.nextElementSibling,
        }
      : null;
    const insightLabel = insight.getAttribute("aria-label");
    let resultsTab: HTMLButtonElement | null = null;
    function arrange() {
      const stage = noirStage();
      if (chatTab) {
        if (stage) tablist!.prepend(chatTab);
        else if (chatTab.nextElementSibling !== chatTabNext)
          tablist!.insertBefore(chatTab, chatTabNext);
      }
      if (replayResults && resultsHome) {
        if (stage && !resultsTab) {
          resultsTab = document.createElement("button");
          resultsTab.type = "button";
          resultsTab.id = "arena-tab-results";
          resultsTab.setAttribute("role", "tab");
          resultsTab.setAttribute("aria-controls", replayResults.id);
          resultsTab.setAttribute("aria-selected", "false");
          resultsTab.tabIndex = -1;
          resultsTab.textContent = "Results";
          tablist!.insertBefore(
            resultsTab,
            tablist!.querySelector("#arena-tab-about"),
          );
          tabs.push(resultsTab);
          insight!.insertBefore(
            replayResults,
            insight!.querySelector("#arena-about"),
          );
          replayResults.tabIndex = 0;
          insight!.setAttribute("aria-label", "AI outline, results and about");
        } else if (!stage && resultsTab) {
          tabs.splice(tabs.indexOf(resultsTab), 1);
          resultsTab.remove();
          resultsTab = null;
          resultsHome.parent.insertBefore(replayResults, resultsHome.next);
          replayResults.removeAttribute("tabindex");
          replayResults.removeAttribute("role");
          if (insightLabel) insight!.setAttribute("aria-label", insightLabel);
        }
      }
      tabs.sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      );
    }
    const unseenLabel =
      tablist.querySelector<HTMLElement>("[data-chat-unseen]");
    const messages = arena.querySelector<HTMLElement>(
      "[data-community-messages]",
    );
    let unseen = 0;
    const panelOf = (tab: HTMLButtonElement) =>
      document.getElementById(tab.getAttribute("aria-controls")!);
    const usable = () => tabs.filter((tab) => !tab.hidden);
    function showUnseen() {
      if (unseenLabel)
        unseenLabel.textContent = unseen ? ` · ${unseen} new` : "";
    }
    function select(tab: HTMLButtonElement, focus = false) {
      for (const item of tabs) {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
      }
      arena!.dataset.tab = tab.id.replace("arena-tab-", "");
      if (arena!.dataset.tab === "chat") {
        unseen = 0;
        showUnseen();
      }
      if (focus) tab.focus();
    }
    // Chat sits over a large enough video from 1200px, else in the panel.
    function sync() {
      const panel = inPanel();
      if (chat && chatTab) {
        chatTab.hidden = !panel;
        const target =
          watching && watchChat ? watchChat : panel ? insight : surface;
        if (target && chat.parentElement !== target) {
          if (target === watchChat) watchChat.append(chat);
          else if (panel) tablist!.after(chat);
          else surface!.insertBefore(chat, chatHome);
        }
      }
      for (const tab of tabs) panelOf(tab)?.setAttribute("role", "tabpanel");
      if (chat && !panel) chat.removeAttribute("role");
      const selected = tabs.find(
        (tab) => tab.getAttribute("aria-selected") === "true" && !tab.hidden,
      );
      // Back from the full screen, the Chat tab is selected again if it was.
      const resumed = !watching && resumeChat && chatTab && !chatTab.hidden;
      if (!watching) resumeChat = false;
      select(resumed ? chatTab : (selected ?? usable()[0]!));
    }
    let resumeChat = false;
    window.addEventListener("yap:watch", (event) => {
      if (event.detail.debateId !== debateId || event.detail.open === watching)
        return;
      if (event.detail.open) resumeChat = arena!.dataset.tab === "chat";
      watching = event.detail.open;
      sync();
    });
    tablist.addEventListener("click", (event) => {
      const tab = (event.target as Element).closest<HTMLButtonElement>(
        '[role="tab"]',
      );
      if (tab) select(tab);
    });
    tablist.addEventListener("keydown", (event) => {
      const list = usable();
      const index = list.indexOf(document.activeElement as HTMLButtonElement);
      if (index < 0) return;
      const next =
        event.key === "ArrowRight"
          ? list[(index + 1) % list.length]
          : event.key === "ArrowLeft"
            ? list[(index - 1 + list.length) % list.length]
            : event.key === "Home"
              ? list[0]
              : event.key === "End"
                ? list.at(-1)
                : undefined;
      if (!next) return;
      event.preventDefault();
      select(next, true);
    });
    // "Chat · N new" counts messages that arrive while chat is a hidden tab.
    // The first batch is the chat's history, not news.
    let history = true;
    if (messages)
      new MutationObserver((records) => {
        if (history) {
          history = false;
          return;
        }
        if (!inPanel() || arena!.dataset.tab === "chat") return;
        for (const record of records)
          if (record.nextSibling === null)
            for (const node of record.addedNodes)
              if (
                node instanceof HTMLElement &&
                node.classList.contains("community-message")
              )
                unseen++;
        showUnseen();
      }).observe(messages, { childList: true });
    narrow.addEventListener("change", sync);
    // The video's size doesn't depend on where chat is, so this can't loop.
    if (surface)
      new ResizeObserver(([entry]) => {
        const next = fits(entry!.contentRect.width, entry!.contentRect.height);
        if (next === roomy) return;
        roomy = next;
        sync();
      }).observe(surface);
    if (noir) {
      arrange();
      // The prototype's room opens on Chat.
      if (noirStage() && chatTab)
        for (const tab of tabs)
          tab.setAttribute("aria-selected", String(tab === chatTab));
      noirRoom.addEventListener("change", () => {
        arrange();
        sync();
      });
    }
    sync();
  }

  // Under Noir on a computer the stage's top left reads as the prototype's:
  // the live line, the question, then the argument being made now. The
  // live line and the now-line (the scoreboard's, hidden on computers) move
  // into the question's corner while the room is the prototype's, and back.
  const topic = surface?.querySelector<HTMLElement>(".arena-video-topic");
  if (noir && topic) {
    const parts = [
      surface!.querySelector<HTMLElement>(":scope > .arena-video-status"),
      arena.querySelector<HTMLElement>("[data-outline-now]"),
    ].flatMap((part) =>
      part
        ? [{ part, parent: part.parentElement!, next: part.nextSibling }]
        : [],
    );
    const placeTopic = () => {
      for (const { part, parent, next } of parts) {
        if (noirRoom.matches) {
          if (part.parentElement === topic) continue;
          if (part.matches(".arena-video-status")) topic.prepend(part);
          else topic.append(part);
        } else if (part.parentElement !== parent)
          parent.insertBefore(part, next);
      }
    };
    noirRoom.addEventListener("change", placeTopic);
    placeTopic();
  }

  // Computers (founder, 2026-11-25): the answer bar sits right under the
  // video's status line. The video is the largest 16:9 box its column
  // allows, so on a wide, tall window the column has room left under it;
  // the bar moves up by that much (public/arena.css reads --stage-slack)
  // instead of leaving a gap between the video and its controls.
  const watch = arena.querySelector<HTMLElement>(".arena-watch");
  if (watch && surface) {
    const oneScreen = matchMedia("(min-width: 960px) and (min-height: 500px)");
    const measure = () => {
      let slack = 0;
      if (oneScreen.matches && !surface.classList.contains("is-expanded")) {
        const box = watch.getBoundingClientRect();
        let bottom = box.top;
        for (const child of watch.children) {
          const rect = child.getBoundingClientRect();
          if (rect.height > 1) bottom = Math.max(bottom, rect.bottom);
        }
        slack = Math.max(0, Math.floor(box.bottom - bottom));
      }
      const value = `${slack}px`;
      if (arena.style.getPropertyValue("--stage-slack") !== value)
        arena.style.setProperty("--stage-slack", value);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(watch);
    for (const child of watch.children) observer.observe(child);
    oneScreen.addEventListener("change", measure);
    measure();
  }

  // Wide screens: chat over the video, which the viewer can hide (like
  // Twitch's and Kick's overlay chat). The choice is kept on this device.
  const chatToggle =
    arena.querySelector<HTMLButtonElement>("[data-chat-toggle]");
  if (chatToggle && surface) {
    const key = "yaparena-chat-overlay";
    const showChat = (shown: boolean) => {
      if (shown) delete surface.dataset.chat;
      else surface.dataset.chat = "hidden";
      chatToggle.setAttribute("aria-pressed", String(shown));
      chatToggle.title = shown ? "Hide chat" : "Show chat";
    };
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      // Storage can be unavailable; chat then shows.
    }
    showChat(stored !== "hidden");
    chatToggle.addEventListener("click", () => {
      const shown = chatToggle.getAttribute("aria-pressed") !== "true";
      showChat(shown);
      try {
        localStorage.setItem(key, shown ? "shown" : "hidden");
      } catch {
        // A per-device convenience only.
      }
    });
  }

  // Phones: picking Yes or No opens the pinned answer bar as a sheet. Back
  // or Escape closes it and returns focus to the answer picked.
  // Decision 0016: also a landscape phone, where the full screen opens it.
  const phone = matchMedia(PHONE_WATCH_QUERY);
  if (panel) {
    let picked: HTMLButtonElement | null = null;
    const close = () => {
      if (!("sheet" in panel.dataset)) return;
      delete panel.dataset.sheet;
      (
        panel.querySelector<HTMLButtonElement>(
          '[data-stake-side][aria-pressed="true"]',
        ) ?? picked
      )?.focus();
    };
    panel.addEventListener("click", (event) => {
      const target = event.target as Element;
      if (target.closest("[data-sheet-close]")) {
        close();
        return;
      }
      const side = target.closest<HTMLButtonElement>("[data-stake-side]");
      if (side && !side.disabled && phone.matches) {
        picked = side;
        panel.dataset.sheet = "";
      }
    });
    panel.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        !panel.querySelector("dialog[open]") &&
        "sheet" in panel.dataset
      ) {
        event.preventDefault();
        close();
      }
    });
    phone.addEventListener("change", () => {
      if (!phone.matches) delete panel.dataset.sheet;
    });
  }

  // Under Noir on a computer the answer bar is the prototype's Call key at
  // the stage's bottom right, with the turn's window clock under it. The
  // key opens the same panel, moved into a popover over the stage; Escape
  // or a click elsewhere closes it and gives the key its focus back. The
  // key shows only while the panel does: a debate that takes no answers
  // shows none.
  if (noir && panel && surface) {
    const home = { parent: panel.parentElement!, next: panel.nextSibling };
    const group = document.createElement("div");
    group.className = "noir-call";
    group.hidden = true;
    const key = document.createElement("button");
    key.type = "button";
    key.className = "noir-call-key";
    key.textContent = "Call";
    key.setAttribute("aria-label", "Make your call");
    key.setAttribute("aria-expanded", "false");
    key.setAttribute("aria-controls", "noir-call-pop");
    const pop = document.createElement("div");
    pop.className = "noir-call-pop";
    pop.id = "noir-call-pop";
    pop.tabIndex = -1;
    pop.hidden = true;
    const time = document.createElement("span");
    time.className = "noir-call-clock";
    time.setAttribute("aria-hidden", "true");
    group.append(key, pop, time);

    const open = () => {
      pop.hidden = false;
      key.setAttribute("aria-expanded", "true");
      const first = [
        ...pop.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), a[href]",
        ),
      ].find((node) => node.getClientRects().length > 0);
      (first ?? pop).focus();
    };
    const close = (refocus: boolean) => {
      if (pop.hidden) return;
      pop.hidden = true;
      key.setAttribute("aria-expanded", "false");
      if (refocus) key.focus();
    };
    key.addEventListener("click", () => {
      if (pop.hidden) open();
      else close(true);
    });
    group.addEventListener("keydown", (event) => {
      if (
        event.key !== "Escape" ||
        pop.hidden ||
        panel.querySelector("dialog[open]")
      )
        return;
      // Before the enlarged video's own Escape.
      event.preventDefault();
      event.stopPropagation();
      close(true);
    });
    group.addEventListener("focusout", (event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && !group.contains(next)) close(false);
    });
    document.addEventListener("click", (event) => {
      if (pop.hidden || event.composedPath().includes(group)) return;
      const active = document.activeElement;
      close(!active || active === document.body || pop.contains(active));
    });

    const shown = () => !panel.hidden && !panel.hasAttribute("data-closed");
    const show = () => {
      group.hidden = !shown();
      if (group.hidden) close(false);
    };
    new MutationObserver(show).observe(panel, {
      attributes: true,
      attributeFilter: ["hidden", "data-closed"],
    });
    // The window's clock, as the panel's own turn clock reads it.
    const turnClock = panel.querySelector<HTMLElement>("[data-stake-clock]");
    if (turnClock) {
      const tick = () => {
        if (time.textContent !== turnClock.textContent)
          time.textContent = turnClock.textContent;
        time.toggleAttribute(
          "data-ending",
          turnClock.classList.contains("is-ending"),
        );
      };
      new MutationObserver(tick).observe(turnClock, {
        childList: true,
        characterData: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class"],
      });
      tick();
    }
    const place = () => {
      // A control keeps the focus across the move, or hands it to the key
      // when the popover it moves into is closed.
      const active = document.activeElement;
      const focused =
        active instanceof HTMLElement && panel.contains(active) ? active : null;
      if (noirRoom.matches) {
        if (group.parentElement !== surface) surface.append(group);
        if (panel.parentElement !== pop) pop.append(panel);
      } else if (group.isConnected) {
        close(false);
        home.parent.insertBefore(panel, home.next);
        group.remove();
      }
      if (focused && document.activeElement !== focused)
        (focused.getClientRects().length ? focused : key).focus({
          preventScroll: true,
        });
    };
    noirRoom.addEventListener("change", place);
    place();
    show();
  }

  // The chat's "⋯" menu closes on Escape or a click elsewhere.
  const more = arena.querySelector<HTMLDetailsElement>("[data-chat-more]");
  if (more) {
    more.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !more.open) return;
      event.preventDefault();
      more.open = false;
      more.querySelector("summary")?.focus();
    });
    document.addEventListener("click", (event) => {
      if (more.open && !more.contains(event.target as Node)) more.open = false;
    });
    // The menu ends just above the composer, whatever the lines under it
    // take, so the composer stays reachable while the menu is open.
    const form = chat?.querySelector<HTMLElement>("[data-community-chat-form]");
    more.addEventListener("toggle", () => {
      if (!more.open || !chat || !form) return;
      const below =
        chat.getBoundingClientRect().bottom - form.getBoundingClientRect().top;
      chat.style.setProperty("--chat-menu-bottom", `${Math.ceil(below) + 8}px`);
    });
  }
}
