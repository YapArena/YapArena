// The home's debate list (src/features/discovery/home-list-view.ts). The
// server renders what every reader sees; this adds the reader's followed
// topics, who is waiting in the live queue and each replay's and finished
// debate's turn windows, then renders the feed again, once. It also runs the
// chips, the countdowns and the closable intro. Under the Noir identity it
// also reads the first live debates' windows for their share, and moves the
// synthetic live debates' generated figures on.
import {
  homeCategoryView,
  homeView,
  homeFilters,
  closesText,
  startsText,
  withSeries,
  withWindows,
  type HomeDebate,
  type HomeFilter,
  type HomeListData,
  type HomeWindows,
  type WaitingTopic,
} from "../src/features/discovery/home-list-model.ts";
import {
  filterLabel,
  homeFeedMarkup,
} from "../src/features/discovery/home-list-view.ts";
import { driftFigures } from "../src/features/discovery/synthetic-figures.ts";
import {
  isTopicCategory,
  type TopicCategory,
} from "../src/features/discovery/topic-categories.ts";
import type { CollectionPage, FollowEntry } from "./account-types.js";
// session-coordination.js creates the page's session store (window.yapSession,
// frontend/lib/session.ts) before this module runs. It is read from there:
// bundling lib/session.ts here would leave its own sibling import pointing at
// the wrong address.

/* global window, document, localStorage, CSS */
// Selectors below come from the server-rendered markup in home-list-view.ts;
// non-null assertions state its guarantees.
const root = document.querySelector<HTMLElement>("[data-home-list]");
const template = document.getElementById(
  "home-list-data",
) as HTMLTemplateElement | null;

// The intro stays closed on this device once closed (Cookie Policy).
const INTRO_KEY = "yaparena-home-intro";
const COUNTDOWN_MS = 15_000;
// Under Noir, the live debates whose windows are read, at most: with the
// replays and finished debates, a visit stays within a dozen reads.
const LIVE_READS = 4;

function introClosed() {
  try {
    return localStorage.getItem(INTRO_KEY) === "closed";
  } catch {
    // Storage can be unavailable; the intro then shows.
    return false;
  }
}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const body: T = await response.json();
  return body;
}

if (root && template) {
  const initial: HomeListData = JSON.parse(template.content.textContent!);
  // Countdowns follow the server's clock, as the page was built.
  const offset = Date.parse(initial.now) - Date.now();
  const now = () => Date.now() + offset;
  const feed = root.querySelector<HTMLElement>("[data-home-feed]")!;
  const status = root.querySelector<HTMLElement>("[data-home-status]")!;
  const intro = root.querySelector<HTMLElement>("[data-home-intro]")!;
  const chips = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-home-filter]"),
  ];
  let data = initial;
  let follows = new Set<string>();
  let waiting: WaitingTopic[] = [];
  let filter: HomeFilter = "all";
  // The Noir identity (Decision 0019) marks the page; the feed is then drawn
  // as the server drew it, in the prototype's parts and words.
  const noir = document.documentElement.hasAttribute("data-noir");
  // Its category chips, which only that page has. One chip is chosen across
  // both sets: a category shows All's list for that category alone.
  const categoryChips = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-home-category]"),
  ];
  let category: TopicCategory | null = null;

  function render() {
    const view = category
      ? homeCategoryView(data, follows, category)
      : homeView(data, follows, waiting, filter);
    const focused =
      document.activeElement?.closest<HTMLElement>("[data-home-key]")?.dataset
        .homeKey;
    feed.innerHTML = homeFeedMarkup(
      view,
      now(),
      data.matchmaking,
      noir,
    ).toString();
    for (const chip of chips) {
      const name = chip.dataset.homeFilter as HomeFilter;
      chip.textContent = filterLabel(name, view, noir);
      chip.setAttribute("aria-pressed", String(!category && name === filter));
    }
    for (const chip of categoryChips)
      chip.setAttribute(
        "aria-pressed",
        String(chip.dataset.homeCategory === category),
      );
    if (focused)
      feed
        .querySelector<HTMLElement>(`[data-home-key="${CSS.escape(focused)}"]`)
        ?.focus({ preventScroll: true });
  }

  // Under Noir, each countdown step also moves the synthetic live debates'
  // generated share and watchers on, in place, so a card the reader scrolled
  // to stays where it is. The bar eases only without reduced motion (CSS).
  let driftStep = 0;
  function drift() {
    driftStep += 1;
    const moved = new Map<string, HomeDebate>();
    for (const debate of data.live) {
      const { series, watching } = debate;
      if (!debate.synthetic || !series || watching === undefined) continue;
      const next = driftFigures(debate.id, { series, watching }, driftStep);
      moved.set(debate.id, {
        ...debate,
        series: next.series,
        watching: next.watching,
        result: { turn: next.series.length, yes: next.yes },
      });
      const card = feed.querySelector<HTMLElement>(
        `.home-card[data-home-key="${CSS.escape(debate.id)}"]`,
      );
      if (!card) continue;
      const share = card.querySelector<HTMLElement>("[data-home-yes]");
      if (share) share.textContent = `${next.yes}%`;
      card
        .querySelector<HTMLElement>("[data-home-bar]")
        ?.style.setProperty("--home-yes", String(next.yes));
      const count = card.querySelector<HTMLElement>("[data-home-watching]");
      if (count) count.textContent = String(next.watching);
    }
    if (moved.size)
      data = {
        ...data,
        live: data.live.map((debate) => moved.get(debate.id) ?? debate),
      };
  }

  function tick() {
    for (const time of feed.querySelectorAll<HTMLTimeElement>(
      "time[data-home-countdown]",
    ))
      time.textContent =
        time.dataset.homeCountdown === "start"
          ? startsText(time.dateTime, now())
          : closesText(time.dateTime, now());
    if (noir) drift();
  }

  // Your topics are the ones you follow; signed out, there are none.
  async function readFollows() {
    const user = window.yapSession
      ? await window.yapSession.me().catch(() => null)
      : undefined;
    if (user === null) return new Set<string>();
    const page = await readJson<CollectionPage<FollowEntry>>(
      "/api/me/follows?limit=50",
    );
    return new Set(
      page.items
        .filter((item) => item.targetType === "topic")
        .map((item) => item.slug),
    );
  }

  async function readWaiting() {
    if (!data.matchmaking) return [];
    return (
      await readJson<{ topics: WaitingTopic[] }>("/api/matchmaking/waiting")
    ).topics;
  }

  // Each replay and finished debate's public turn windows: whether a replay
  // still takes answers, and a finished debate's latest result. Under Noir,
  // also the first live debates' (their share, once a window is revealed),
  // and never a synthetic debate's, whose figures are generated.
  async function readWindows() {
    const real = (debates: HomeDebate[]) =>
      debates.filter((debate) => !debate.synthetic);
    const debates = noir
      ? [
          ...real(data.live).slice(0, LIVE_READS),
          ...real(data.replays),
          ...real(data.finished),
        ]
      : [...data.replays, ...data.finished];
    const reads = await Promise.allSettled(
      debates.map((debate) =>
        readJson<HomeWindows>(
          `/api/public/debates/${encodeURIComponent(debate.id)}/windows`,
        ),
      ),
    );
    const windows = new Map<string, HomeWindows>();
    reads.forEach((read, index) => {
      if (read.status === "fulfilled")
        windows.set(debates[index]!.id, read.value);
    });
    return windows;
  }

  intro.hidden = introClosed();
  intro
    .querySelector<HTMLButtonElement>("[data-home-intro-close]")!
    .addEventListener("click", () => {
      intro.hidden = true;
      try {
        localStorage.setItem(INTRO_KEY, "closed");
      } catch {
        // A per-device convenience only.
      }
      chips[0]?.focus();
    });

  root.addEventListener("click", (event) => {
    const target = event.target as Element;
    const picked = target.closest<HTMLButtonElement>("[data-home-category]");
    if (picked) {
      const name = picked.dataset.homeCategory;
      if (!isTopicCategory(name)) return;
      // Choosing the chosen category again goes back to All, as the
      // prototype's chips do.
      category = name === category ? null : name;
      filter = "all";
      render();
      status.textContent = `Showing ${(category ? picked : chips[0]!).textContent}.`;
      return;
    }
    const chip = target.closest<HTMLButtonElement>("[data-home-filter]");
    if (!chip) return;
    const next = chip.dataset.homeFilter as HomeFilter;
    if (!homeFilters.includes(next) || (next === filter && !category)) return;
    filter = next;
    category = null;
    render();
    status.textContent = `Showing ${chip.textContent}.`;
  });

  let timer = window.setInterval(tick, COUNTDOWN_MS);
  window.addEventListener("pagehide", () => window.clearInterval(timer));
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    tick();
    timer = window.setInterval(tick, COUNTDOWN_MS);
  });

  void Promise.allSettled([readFollows(), readWaiting(), readWindows()]).then(
    ([followed, queue, windows]) => {
      if (followed.status === "fulfilled") follows = followed.value;
      if (queue.status === "fulfilled") waiting = queue.value;
      if (windows.status === "fulfilled" && windows.value.size) {
        data = withWindows(data, windows.value);
        // Noir's figures: each revealed window's share, nothing before.
        if (noir) data = withSeries(data, windows.value);
      }
      // An account that follows topics is past its first visit.
      if (follows.size) intro.hidden = true;
      if (follows.size || waiting.length || data !== initial) render();
    },
  );
}
