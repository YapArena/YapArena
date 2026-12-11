// Home, Live, Explore and the topic pages under the Noir identity (Decision
// 0019). Live, Explore and the topic pages take their look from
// public/noir-home.css alone. Home also takes a search entry (the app's own
// GET form to /debates) and its feed in the prototype's parts and words: live
// cards, a figure on finished rows, "on tape", and the prototype's category
// chips, filtered in the browser. These tests hold the entry to today's
// address and parameter, prove every id, data attribute and link of today's
// pages is kept, and that nothing changes while the switch is off.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import express from "express";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { asset } from "../dist/features/discovery/assets.js";
import {
  NOIR_GROUND,
  noirStylesheets,
} from "../dist/features/discovery/noir.js";
import {
  noirLockup,
  noirNavMarkup,
  noirTabBarMarkup,
} from "../dist/features/discovery/noir-chrome.js";
import {
  emptyHomeList,
  homeCategoryView,
  homeList,
  homeView,
  withWindows,
} from "../dist/features/discovery/home-list-model.js";
import {
  filterLabel,
  homeFeedMarkup,
  homeListMarkup,
} from "../dist/features/discovery/home-list-view.js";
import { createDiscoveryRepository } from "../dist/features/discovery/repository.js";
import { createDiscoveryRouter } from "../dist/features/discovery/router.js";
import { TOPIC_CATEGORIES } from "../dist/features/discovery/topic-categories.js";
import {
  siteLogoImage,
  siteNavMarkup,
  siteTabBarMarkup,
} from "../dist/features/discovery/site-header-web.js";
import { html } from "../dist/platform/html.js";
import { createLogger } from "../dist/platform/logger.js";

const sheet = readFileSync(
  new URL("../public/noir-home.css", import.meta.url),
  "utf8",
);

const topic = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "public-topic",
  title: "Public topic",
  summary: "A question worth debating.",
  sideALabel: "For",
  sideBLabel: "Against",
  isDemo: false,
  createdAt: new Date("2026-09-01T00:00:00Z"),
};
const speaker = (handle, displayName, avatarId) => ({
  handle,
  displayName,
  avatarId,
});
const debateWith = (slug, proposition, more) => ({
  id: `33333333-3333-4333-8333-${slug
    .padEnd(12, "0")
    .slice(0, 12)
    .replace(/[^a-f0-9]/g, "0")}`,
  slug,
  proposition,
  status: "scheduled",
  rulesVersion: "preview-1",
  scheduledAt: new Date("2026-10-01T17:00:00Z"),
  liveStartedAt: null,
  liveEndedAt: null,
  isDemo: false,
  createdAt: new Date("2026-09-01T00:00:00Z"),
  topic: {
    slug: topic.slug,
    title: topic.title,
    sideALabel: topic.sideALabel,
    sideBLabel: topic.sideBLabel,
  },
  speakerA: speaker("alex-public", "Alex Public", "yap-owl"),
  speakerB: speaker("sam-rivera", "Sam Rivera", "yap-frog"),
  sponsor: null,
  ...more,
});
// One debate of each kind Home lists: live, starting soon, and a replay.
const debates = [
  debateWith("live-debate", "Should cities ban cars downtown?", {
    status: "live",
    liveStartedAt: new Date("2026-10-01T11:50:00Z"),
  }),
  debateWith("soon-debate", "Should voting be mandatory?", { speakerB: null }),
  debateWith("replay-debate", "Is remote work better than the office?", {
    status: "replay",
    liveStartedAt: new Date("2026-09-30T10:00:00Z"),
    liveEndedAt: new Date("2026-09-30T10:30:00Z"),
  }),
];
const listed = (items) => ({
  items,
  pagination: { limit: 12, offset: 0, hasMore: false },
});
// This stand-in has no category read, so its Noir home has no category chips;
// "Home's category chips under Noir" below adds one.
const discovery = {
  listTopics: async () => listed([topic]),
  getTopic: async (slug) => (slug === topic.slug ? topic : null),
  getProfile: async () => null,
  listDebates: async ({ status } = {}) =>
    listed(
      status ? debates.filter((debate) => debate.status === status) : debates,
    ),
  getDebate: async () => null,
};
const appWith = (options) =>
  createApp({
    discovery,
    messages: { isReady: async () => {} },
    users: { create: async () => ({}), findByEmail: async () => null },
    sessions: {
      create: async () => ({}),
      findUserByTokenHash: async () => null,
      deleteByTokenHash: async () => false,
    },
    logger: createLogger({ enabled: false }),
    applicationOrigin: "https://arena.example",
    ...options,
  });
const sameInstant = (context) =>
  context.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-10-01T12:00:00Z"),
  });
const page = (app, path) => request(app).get(path).set("Accept", "text/html");

// The entry, whole: the form the header and Explore already send.
const search =
  '<form class="home-search" action="/debates" method="get" role="search">' +
  '<label class="sr-only" for="home-search">Search questions</label>' +
  '<div class="search-pill"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>' +
  '<input class="input" id="home-search" type="search" name="q" maxlength="80" placeholder="Search every question…" enterkeyhint="search"></div>' +
  '<button type="submit" class="sr-only" tabindex="-1">Search</button></form>';

// A Noir page with the switch's own edits undone (tests/noir-ui.test.js
// proves these are all it makes): what is left is the page's body.
function undone(text, path, tab, section, destination) {
  const links = noirStylesheets(path)
    .map((name) => `<link rel="stylesheet" href="${asset(name)}">`)
    .join("");
  const oldTabs = siteTabBarMarkup(tab).toString();
  return text
    .replace('<html lang="en" data-noir', '<html lang="en"')
    .replace(`${links}</head>`, "</head>")
    .replace(
      `<meta name="theme-color" content="${NOIR_GROUND}">`,
      '<meta name="theme-color" content="#000000">',
    )
    .replace(noirLockup.toString(), siteLogoImage.toString())
    .replace(`</header>${noirTabBarMarkup(destination)}`, "</header>")
    .replace("</body>", `${oldTabs}</body>`)
    .replace(
      noirNavMarkup(destination).toString(),
      siteNavMarkup(section).toString(),
    );
}
const headlinePreload =
  '<link rel="preload" href="/assets/landing/fonts/headline.woff2" as="font" type="font/woff2" crossorigin>';
const main = (text) =>
  text.slice(text.indexOf("<main"), text.indexOf("</main>"));
// Every id, data attribute, link, form address and accessible name in a
// page's content, in order.
const hooks = (text) =>
  [
    ...main(text).matchAll(
      /\s(id|data-[a-z-]+|href|action|name|for|aria-[a-z]+|role)(?:="([^"]*)")?/g,
    ),
  ].map(([, name, value]) => `${name}=${value ?? ""}`);

describe("Home's search entry under Noir", () => {
  it("is not on the page while the switch is off", async (context) => {
    sameInstant(context);
    for (const options of [{}, { noirUi: false }]) {
      const home = await page(appWith(options), "/home");
      assert.equal(home.status, 200);
      assert.doesNotMatch(home.text, /home-search/);
      assert.match(home.text, /class="chips home-chips"/);
    }
  });

  it("is the app's own search form, between the intro and the chips", async (context) => {
    sameInstant(context);
    const home = await page(appWith({ noirUi: true }), "/home");
    assert.equal(home.status, 200);
    assert.equal(home.text.split(search).length, 2, "the entry, once");
    assert.equal(home.text.match(/home-search/g).length, 3);
    // After the intro's close button, before the chips, inside the list the
    // browser module redraws from.
    assert.ok(
      home.text.includes(
        `</button></div>${search}<div class="chips home-chips" role="group" aria-label="Show">`,
      ),
    );
    const list = home.text.indexOf("data-home-list");
    const feed = home.text.indexOf("data-home-feed");
    const at = home.text.indexOf(search);
    assert.ok(list > 0 && list < at && at < feed);
  });

  it("sends what the header's search sends: GET /debates?q=", async (context) => {
    sameInstant(context);
    const home = await page(appWith({}), "/home");
    // Today's header form on the same page, which the entry repeats.
    const header = home.text.match(
      /<form class="arena-header-search"[^>]*>.*?<\/form>/s,
    )[0];
    for (const form of [header, search]) {
      assert.match(form, /^<form [^>]*action="\/debates"/);
      assert.match(form, /^<form [^>]*method="get"/);
      assert.match(form, /^<form [^>]*role="search"/);
      assert.equal(form.match(/<input /g).length, 1);
      assert.match(form, /<input [^>]*type="search"/);
      assert.match(form, /<input [^>]*name="q"/);
      assert.match(form, /<input [^>]*maxlength="80"/);
    }
    // Labelled, and named for assistive technology by a hidden submit button
    // that the Tab key skips: Enter in the field sends the form.
    assert.match(
      search,
      /<label class="sr-only" for="home-search">Search questions<\/label>/,
    );
    assert.match(
      search,
      /<button type="submit" class="sr-only" tabindex="-1">Search<\/button>/,
    );
    // The address it leads to answers as it does today.
    const results = await page(appWith({ noirUi: true }), "/debates?q=cars");
    assert.equal(results.status, 200);
    assert.match(
      results.text,
      /id="debate-search" name="q" maxlength="80" value="cars"/,
    );
  });

  it("comes with the feed in Noir's parts, and nothing else on the page changes", async (context) => {
    sameInstant(context);
    const before = await page(appWith({}), "/home");
    const after = await page(appWith({ noirUi: true }), "/home");
    assert.equal(after.status, before.status);
    // The page in three parts: up to the feed, the feed, and the rest.
    const open = '<div class="home-feed" data-home-feed>';
    const close = '</div><p class="sr-only" role="status" data-home-status>';
    const parts = (text) => {
      const start = text.indexOf(open) + open.length;
      const end = text.indexOf(close);
      assert.ok(start > open.length && end > start);
      return [text.slice(0, start), text.slice(start, end), text.slice(end)];
    };
    const [head, feed, rest] = parts(before.text.replace(headlinePreload, ""));
    const [noirHead, noirFeed, noirRest] = parts(
      undone(after.text.replace(search, ""), "/home", "home", null, "home"),
    );
    // Around the feed, only one chip's name differs; the data the browser
    // module redraws from is the same.
    assert.equal(noirHead.replace(">On tape · 1<", ">Replays · 1<"), head);
    assert.notEqual(noirHead, head);
    assert.equal(noirRest, rest);
    assert.match(rest, /<template id="home-list-data">/);
    assert.notEqual(noirFeed, feed);
    assert.match(noirFeed, /<ul class="home-cards"><li><a class="home-card"/);
    assert.doesNotMatch(feed, /home-card/);
    // Every id, data attribute, link and form field of today's page is still
    // there, as many times.
    const count = (list) => {
      const counts = new Map();
      for (const hook of list.filter((entry) =>
        /^(id|data-|href|action|name|for)/.test(entry),
      ))
        counts.set(hook, (counts.get(hook) ?? 0) + 1);
      return counts;
    };
    const kept = count(hooks(before.text));
    const now = count(hooks(after.text));
    assert.ok(kept.size > 15);
    for (const hook of [
      "data-home-list=",
      "data-home-intro=",
      "data-home-intro-close=",
      "data-home-filter=all",
      "data-home-filter=soon",
      "data-home-filter=replays",
      "data-home-status=",
      "data-home-feed=",
      `data-home-key=${debates[0].id}`,
      `data-home-key=${debates[1].id}`,
      `data-home-key=${debates[2].id}`,
      "data-home-countdown=start",
      "data-home-countdown=close",
      "data-home-section=soon",
      "id=home-top-title",
      "id=home-list-data",
      "href=/debates/live-debate",
      "href=/debates",
    ])
      assert.ok(kept.has(hook), `today's page has ${hook}`);
    for (const [hook, times] of kept)
      assert.ok((now.get(hook) ?? 0) >= times, `Noir keeps ${hook}`);
    // What Noir adds is the entry's own.
    assert.deepEqual([...now.keys()].filter((hook) => !kept.has(hook)).sort(), [
      "action=/debates",
      "for=home-search",
      "id=home-search",
      "name=q",
    ]);
  });

  it("is left out when the list cannot be loaded", async (context) => {
    sameInstant(context);
    const failing = {
      ...discovery,
      listDebates: async () => {
        throw new Error("database unavailable");
      },
    };
    const before = await page(appWith({ discovery: failing }), "/home");
    const after = await page(
      appWith({ discovery: failing, noirUi: true }),
      "/home",
    );
    assert.equal(before.status, 503);
    assert.equal(after.status, 503);
    assert.doesNotMatch(after.text, /home-search/);
    assert.equal(
      undone(after.text, "/home", "home", null, "home"),
      before.text.replace(headlinePreload, ""),
    );
  });

  it("is passed in by the page, so the shared list markup is today's without it", () => {
    const now = new Date("2026-10-01T12:00:00Z");
    const data = homeList(
      {
        live: debates.slice(0, 1),
        scheduled: debates.slice(1, 2),
        ended: debates.slice(2),
      },
      now,
    );
    const view = homeView(data, new Set(), []);
    const plain = homeListMarkup(data, view).toString();
    assert.equal(homeListMarkup(data, view, "").toString(), plain);
    assert.doesNotMatch(plain, /home-search|home-card|On tape/);
    const entry = html`<form class="home-search"></form>`;
    const withEntry = homeListMarkup(data, view, entry).toString();
    // The entry sits between the intro and the chips, and brings the feed
    // and the chips in Noir's words.
    assert.ok(
      withEntry.includes(
        `</button></div>${entry}<div class="chips home-chips" role="group" aria-label="Show">`,
      ),
    );
    assert.ok(
      withEntry.includes(
        `<div class="home-feed" data-home-feed>${homeFeedMarkup(view, now.getTime(), false, true)}</div>`,
      ),
    );
    assert.match(withEntry, />On tape · 1<\/button>/);
    // The unavailable state takes none.
    const down = emptyHomeList(now, false);
    assert.equal(
      homeListMarkup(down, homeView(down, new Set(), []), entry).toString(),
      homeListMarkup(down, homeView(down, new Set(), [])).toString(),
    );
  });
});

describe("Home's feed under Noir", () => {
  const now = new Date("2026-10-01T12:00:00Z");
  const at = now.getTime();
  const second = debateWith("live-two", "Public topic", {
    status: "live",
    liveStartedAt: new Date("2026-10-01T11:55:00Z"),
    isDemo: true,
  });
  const finished = debateWith("fed-debate", "Should voting be mandatory?", {
    status: "finalized",
    liveStartedAt: new Date("2026-09-20T10:00:00Z"),
    liveEndedAt: new Date("2026-09-20T10:30:00Z"),
  });
  const listOf = (sources) =>
    homeList({ live: [], scheduled: [], ended: [], ...sources }, now, {
      matchmaking: true,
      avatarUrl: (id) => `/assets/avatars/${id}.svg`,
    });
  // Two live debates, one starting soon, a replay taking answers and a
  // finished debate whose sixth window is revealed at 58% yes.
  const busy = withWindows(
    listOf({
      live: [debates[0], second],
      scheduled: [debates[1]],
      ended: [debates[2], finished],
    }),
    new Map([
      [
        finished.id,
        {
          serverNow: now.toISOString(),
          revealMode: "per_round",
          revealAt: null,
          windows: [
            {
              turnNumber: 6,
              state: "settled",
              pricing: { share: { n: "58", d: "100" } },
            },
          ],
        },
      ],
    ]),
  );
  const waiting = [
    {
      slug: topic.slug,
      title: topic.title,
      sideALabel: topic.sideALabel,
      sideBLabel: topic.sideBLabel,
      waiting: { sideA: 2, sideB: 0 },
    },
  ];
  const view = homeView(busy, new Set(), waiting);
  const plain = homeFeedMarkup(view, at, true).toString();
  const noir = homeFeedMarkup(view, at, true, true).toString();
  const all = (text, pattern) =>
    [...text.matchAll(pattern)].map(([, value]) => value).sort();

  it("is today's feed unless Noir asks for it", () => {
    assert.equal(homeFeedMarkup(view, at, true, false).toString(), plain);
    assert.doesNotMatch(
      plain,
      /home-card|home-figure|On tape|Roll the tape|Step into the room|Dead air/,
    );
    assert.notEqual(noir, plain);
  });

  it("keeps every key, section, heading and countdown of today's feed", () => {
    for (const pattern of [
      /data-home-key="([^"]*)"/g,
      /data-home-section="([^"]*)"/g,
      /data-home-countdown="([^"]*)"/g,
      / id="([^"]*)"/g,
      / href="([^"]*)"/g,
      /aria-labelledby="([^"]*)"/g,
      /<time class="num" datetime="([^"]*)"/g,
    ]) {
      assert.ok(all(plain, pattern).length > 0, `${pattern}`);
      assert.deepEqual(all(noir, pattern), all(plain, pattern), `${pattern}`);
    }
  });

  it("draws every live debate as the prototype's card, the top one first", () => {
    assert.equal(noir.match(/<ul class="home-cards">/g).length, 1);
    const cards = noir.match(/<li><a class="home-card".*?<\/a><\/li>/g);
    assert.equal(cards.length, 2);
    assert.match(
      cards[0],
      new RegExp(
        `^<li><a class="home-card" href="/debates/live-debate" data-home-key="${debates[0].id}">`,
      ),
    );
    assert.match(cards[1], /href="\/debates\/live-two"/);
    // Two halves: each side's avatar, its speaker's name and its arrow (up
    // for side A, down for side B), with "vs" between them for a screen
    // reader; then the Live tag.
    assert.ok(
      cards[0].includes(
        '<span class="home-stage"><span class="home-cam"><span class="avatar-slot" style="--avatar-size:96px" aria-hidden="true"><img class="avatar-img" src="/assets/avatars/yap-owl.svg" alt=""></span><span class="home-cam-name"><b>Alex Public</b><svg class="home-side home-side-a" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 9 6 3l4 6"></path></svg></span></span><span class="sr-only"> vs </span><span class="home-cam"><span class="avatar-slot" style="--avatar-size:96px" aria-hidden="true"><img class="avatar-img" src="/assets/avatars/yap-frog.svg" alt=""></span><span class="home-cam-name"><b>Sam Rivera</b><svg class="home-side home-side-b" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 3l4 6 4-6"></path></svg></span></span><span class="tag tag-live"><span class="live-pixel" aria-hidden="true"></span>Live</span></span>',
      ),
    );
    // Then the question, its topic when that adds something, and the way in
    // as words for a screen reader: the card is the link and has no key.
    assert.ok(
      cards[0].includes(
        '<span class="home-card-copy"><span class="home-card-title">Should cities ban cars downtown?</span><span class="home-row-meta"><span>Public topic</span></span><span class="sr-only">Step into the room</span></span></a></li>',
      ),
    );
    // A question that is its topic's title is not printed twice; a demo
    // keeps its label.
    assert.ok(
      cards[1].includes(
        '<span class="home-card-title">Public topic</span><span class="home-row-meta"> <span class="tag tag-quiet">Demo</span></span><span class="sr-only">Step into the room</span>',
      ),
    );
    for (const card of cards) assert.doesNotMatch(card, /class="btn|Watch/);
    // Today's feed has the feature card and a row instead.
    assert.match(
      plain,
      /<a class="card home-feature" href="\/debates\/live-debate"/,
    );
    assert.doesNotMatch(noir, /home-feature/);
  });

  it("gives a finished row its figure, and keeps Answer and the countdowns", () => {
    const row = (text, id) =>
      text.match(
        new RegExp(
          `<li><a class="home-row" [^>]*data-home-key="${id}">.*?</a></li>`,
        ),
      )[0];
    const done = row(noir, finished.id);
    assert.ok(
      done.endsWith(
        '<span class="home-row-meta">Ended 11 days ago · window 6</span></span><span class="home-figure"><span class="num">58%</span> <span class="home-figure-note">yes</span></span><span class="sr-only">Roll the tape</span></a></li>',
      ),
    );
    assert.doesNotMatch(done, /home-result|class="btn/);
    assert.match(
      row(plain, finished.id),
      /<strong class="home-result">Turn 6: 58% said yes<\/strong><\/span><\/span><span class="btn btn-outline btn-sm home-action">Watch<\/span>/,
    );
    // A replay still taking answers and a debate starting soon are today's
    // rows.
    assert.equal(row(noir, debates[2].id), row(plain, debates[2].id));
    assert.match(row(noir, debates[2].id), />Answer<\/span><\/a><\/li>$/);
    assert.equal(row(noir, debates[1].id), row(plain, debates[1].id));
    assert.match(row(noir, debates[1].id), /class="home-when"/);
    // So is the row for people waiting in the queue.
    const queue = (text) =>
      text.match(/<section [^>]*data-home-section="waiting">.*?<\/section>/)[0];
    assert.equal(queue(noir), queue(plain));
    assert.match(queue(noir), /Argue against/);
    // No finished row without a revealed window has a figure.
    const bare = homeFeedMarkup(
      homeView(listOf({ ended: [finished] }), new Set(), [], "replays"),
      at,
      true,
      true,
    ).toString();
    assert.doesNotMatch(bare, /home-figure/);
    assert.match(
      bare,
      /<span class="home-row-meta">Ended 11 days ago<\/span><\/span><span class="sr-only">Roll the tape<\/span><\/a>/,
    );
  });

  it("says on tape and window, as the prototype does", () => {
    const titles = (text) =>
      all(
        text,
        /<h2 [^>]*>(?:<span class="live-pixel" aria-hidden="true"><\/span>)?<span class="sr-only">([^<]*)</g,
      );
    assert.deepEqual(titles(plain).sort(), [
      "Finished debates",
      "Live now",
      "Replays you can still answer",
      "Someone&#39;s waiting",
      "Starting soon",
    ]);
    assert.deepEqual(titles(noir).sort(), [
      "Live now",
      "On tape",
      "On tape, answers open",
      "Someone&#39;s waiting",
      "Starting soon",
    ]);
    assert.equal(filterLabel("all", view, true), "All");
    assert.equal(filterLabel("soon", view, true), "Soon · 1");
    assert.equal(filterLabel("replays", view, true), "On tape · 2");
    assert.equal(filterLabel("replays", view), "Replays · 2");
    assert.equal(filterLabel("replays", view, false), "Replays · 2");
    // The filters' empty notes.
    const none = listOf({});
    const note = (filter, look) =>
      homeFeedMarkup(
        homeView(none, new Set(), [], filter),
        at,
        true,
        look,
      ).toString();
    assert.match(note("replays", true), />Nothing on tape yet\.</);
    assert.match(note("replays", false), />No replays yet\.</);
    assert.equal(note("soon", true), note("soon", false));
  });

  it("lists a top debate that is not live as the first row under its title", () => {
    // Nothing live: the next debate leads, under the quiet note.
    const quiet = homeView(
      listOf({ scheduled: [debates[1]], ended: [debates[2]] }),
      new Set(),
      [],
    );
    const today = homeFeedMarkup(quiet, at, true).toString();
    const look = homeFeedMarkup(quiet, at, true, true).toString();
    assert.match(
      today,
      /Nothing live right now\. Live debates show here first\./,
    );
    assert.match(look, /<\/span>Dead air\. Nothing live right now\.<\/p>/);
    assert.match(today, /<a class="card home-feature" /);
    assert.doesNotMatch(look, /home-feature|home-cards/);
    assert.match(
      look,
      new RegExp(
        `<section class="home-section home-top" aria-labelledby="home-top-title"><h2 class="home-section-title" id="home-top-title"><span class="sr-only">Next debate</span>.*?</h2><ul class="home-rows"><li><a class="home-row" href="/debates/soon-debate" data-home-key="${debates[1].id}">`,
      ),
    );
    // A replay on top takes Noir's title.
    const tape = homeFeedMarkup(
      homeView(listOf({ ended: [debates[2]] }), new Set(), []),
      at,
      true,
      true,
    ).toString();
    assert.match(
      tape,
      /id="home-top-title"><span class="sr-only">On tape, answers open</,
    );
    // The cards that start something are today's: queueing, or a first
    // debate.
    const first = homeView(listOf({}), new Set(), []);
    assert.equal(
      homeFeedMarkup(first, at, true, true).toString(),
      homeFeedMarkup(first, at, true).toString(),
    );
    // Under its own quiet note, so is the card for people waiting.
    const queued = homeView(listOf({}), new Set(), waiting);
    const card = (look) =>
      homeFeedMarkup(queued, at, true, look)
        .toString()
        .replace(/^<p class="home-quiet">.*?<\/p>/, "");
    assert.equal(card(true), card(false));
    assert.match(card(true), /^<section class="home-section home-top"/);
    assert.match(card(true), /<a class="card home-feature" /);
  });

  it("is drawn the same way by the browser module, which reads the page's mark", () => {
    const module = readFileSync(
      new URL("../frontend/home-list.ts", import.meta.url),
      "utf8",
    );
    assert.match(
      module,
      /const noir = document\.documentElement\.hasAttribute\("data-noir"\);/,
    );
    assert.match(
      module,
      /homeFeedMarkup\(\s*view,\s*now\(\),\s*data\.matchmaking,\s*noir,?\s*\)/,
    );
    assert.match(module, /filterLabel\(name, view, noir\)/);
    assert.equal(module.match(/homeFeedMarkup\(/g).length, 1);
    assert.equal(module.match(/filterLabel\(/g).length, 1);
  });
});

describe("Home's category chips under Noir", () => {
  const now = new Date("2026-10-01T12:00:00Z");
  const at = now.getTime();
  const inTopic = (slug, title) => ({
    slug,
    title,
    sideALabel: "For",
    sideBLabel: "Against",
  });
  // Beside the three debates of "Public topic" (politics): one live in a work
  // topic and one finished in a cities topic.
  const workLive = debateWith("work-live", "Is the office over?", {
    status: "live",
    liveStartedAt: new Date("2026-10-01T11:40:00Z"),
    topic: inTopic("work-topic", "Work topic"),
  });
  const cityDone = debateWith("city-done", "Should downtown be car-free?", {
    status: "finalized",
    liveStartedAt: new Date("2026-09-20T10:00:00Z"),
    liveEndedAt: new Date("2026-09-20T10:30:00Z"),
    topic: inTopic("city-topic", "City topic"),
  });
  const all = [...debates, workLive, cityDone];
  const categoryOf = new Map([
    [topic.slug, "politics"],
    ["work-topic", "work"],
    ["city-topic", "cities"],
  ]);
  const stub = (listTopicCategories) => ({
    ...discovery,
    listDebates: async ({ status } = {}) =>
      listed(all.filter((debate) => debate.status === status)),
    ...(listTopicCategories ? { listTopicCategories } : {}),
  });
  const reading = (calls = []) =>
    stub(async (slugs) => {
      calls.push(slugs);
      return new Map(
        slugs
          .filter((slug) => categoryOf.has(slug))
          .map((slug) => [slug, categoryOf.get(slug)]),
      );
    });
  const chips = TOPIC_CATEGORIES.map(
    ([id, name]) =>
      `<button class="chip" type="button" data-home-category="${id}" aria-pressed="false">${name}</button>`,
  ).join("");
  // The data the browser module redraws from, as the page carries it.
  const dataOf = (text) =>
    JSON.parse(
      text
        .match(/<template id="home-list-data">(.*?)<\/template>/s)[1]
        .replaceAll("&quot;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&"),
    );
  const lists = (data) => [
    ...data.live,
    ...data.soon,
    ...data.replays,
    ...data.finished,
  ];

  it("reads each topic's category in one read, and only with the switch on", async (context) => {
    sameInstant(context);
    const calls = [];
    const off = await page(appWith({ discovery: reading(calls) }), "/home");
    assert.equal(off.status, 200);
    assert.equal(calls.length, 0);
    // Switch off: the page is the one a stand-in without the read gives.
    assert.equal(
      off.text,
      (await page(appWith({ discovery: stub() }), "/home")).text,
    );
    assert.doesNotMatch(off.text, /data-home-category|categor/);
    assert.ok(
      lists(dataOf(off.text)).every((debate) => !("category" in debate)),
    );

    const on = await page(
      appWith({ discovery: reading(calls), noirUi: true }),
      "/home",
    );
    assert.equal(on.status, 200);
    assert.equal(calls.length, 1);
    assert.deepEqual([...new Set(calls[0])].sort(), [
      "city-topic",
      "public-topic",
      "work-topic",
    ]);
  });

  it("puts every category after the filters, in one row, and the category in the page's data", async (context) => {
    sameInstant(context);
    const on = await page(
      appWith({ discovery: reading(), noirUi: true }),
      "/home",
    );
    // All, Soon and On tape, then the founder's categories in their order,
    // none chosen.
    assert.ok(
      on.text.includes(
        `<div class="chips home-chips" role="group" aria-label="Show"><button class="chip" type="button" data-home-filter="all" aria-pressed="true">All</button><button class="chip" type="button" data-home-filter="soon" aria-pressed="false">Soon · 1</button><button class="chip" type="button" data-home-filter="replays" aria-pressed="false">On tape · 2</button>${chips}</div><div class="home-feed" data-home-feed>`,
      ),
    );
    assert.deepEqual(
      [...on.text.matchAll(/data-home-category="([a-z]+)"/g)].map(
        ([, id]) => id,
      ),
      [
        "politics",
        "society",
        "cities",
        "technology",
        "work",
        "climate",
        "education",
        "economy",
        "other",
      ],
    );
    const data = dataOf(on.text);
    assert.equal(data.categories, true);
    assert.deepEqual(
      Object.fromEntries(
        lists(data).map((debate) => [debate.slug, debate.category]),
      ),
      {
        "live-debate": "politics",
        "work-live": "work",
        "soon-debate": "politics",
        "replay-debate": "politics",
        "city-done": "cities",
      },
    );
    // The chips and those two fields are all the read adds to the page.
    const bare = await page(
      appWith({ discovery: stub(), noirUi: true }),
      "/home",
    );
    const outside = (text) =>
      text.replace(/<template id="home-list-data">.*?<\/template>/s, "");
    assert.equal(outside(on.text).replace(chips, ""), outside(bare.text));
    const plain = dataOf(bare.text);
    assert.equal("categories" in plain, false);
    delete data.categories;
    for (const debate of lists(data)) delete debate.category;
    assert.deepEqual(data, plain);
  });

  it("leaves the chips out, and Home up, when the read fails", async (context) => {
    sameInstant(context);
    const logged = [];
    const app = (discoveryStub) =>
      express()
        .use((request, _response, next) => {
          request.log = { error: (...args) => logged.push(args) };
          next();
        })
        .use(
          createDiscoveryRouter({
            discovery: discoveryStub,
            applicationOrigin: "https://arena.example",
            noir: true,
          }),
        );
    const failed = await page(
      app(
        stub(async () => {
          throw new Error("categories offline");
        }),
      ),
      "/home",
    );
    assert.equal(failed.status, 200);
    assert.match(failed.text, /data-home-filter="replays"/);
    assert.match(failed.text, /<ul class="home-cards">/);
    assert.doesNotMatch(failed.text, /data-home-category|categories offline/);
    assert.equal("categories" in dataOf(failed.text), false);
    assert.equal(logged.length, 1);
    assert.equal(logged[0][1], "home topic categories failed");
    assert.equal(logged[0][0].error.message, "categories offline");
    // A topic the read does not return leaves its debates without one.
    const partial = await page(
      app(stub(async () => new Map([["work-topic", "work"]]))),
      "/home",
    );
    assert.match(partial.text, /data-home-category="work"/);
    assert.deepEqual(
      lists(dataOf(partial.text)).map((debate) => debate.category ?? null),
      [null, "work", null, null, null],
    );
    assert.equal(logged.length, 1);
  });

  it("asks the database for the category of the published topics named, once each", async () => {
    const queries = [];
    const repository = createDiscoveryRepository({
      query: async (text, values) => {
        queries.push([text.replace(/\s+/g, " ").trim(), values]);
        return {
          rows: [
            { slug: "public-topic", category: "politics" },
            { slug: "work-topic", category: "work" },
          ],
        };
      },
    });
    const read = await repository.listTopicCategories([
      "public-topic",
      "work-topic",
      "public-topic",
    ]);
    assert.deepEqual(queries, [
      [
        "SELECT slug, category FROM topics WHERE slug = ANY($1::text[]) AND publication_state = 'published'",
        [["public-topic", "work-topic"]],
      ],
    ]);
    assert.deepEqual(
      [...read],
      [
        ["public-topic", "politics"],
        ["work-topic", "work"],
      ],
    );
    // No topic named, no read.
    assert.deepEqual([...(await repository.listTopicCategories([]))], []);
    assert.equal(queries.length, 1);
  });

  const data = homeList(
    {
      live: [debates[0], workLive],
      scheduled: [debates[1]],
      ended: [debates[2], cityDone],
    },
    now,
    { matchmaking: true, categories: categoryOf },
  );
  const waiting = [
    {
      slug: topic.slug,
      title: topic.title,
      sideALabel: topic.sideALabel,
      sideBLabel: topic.sideBLabel,
      waiting: { sideA: 2, sideB: 0 },
    },
  ];
  const keys = (view) => ({
    top: view.top?.debate?.id ?? view.top?.kind ?? null,
    topRows: view.topRows.map((debate) => debate.id),
    sections: Object.fromEntries(
      view.sections.map((part) => [
        part.key,
        (part.debates ?? part.rows).map((entry) => entry.id ?? entry.slug),
      ]),
    ),
  });

  it("filters the page's own data to one category, as All lists it", () => {
    const everything = homeView(data, new Set(), waiting);
    assert.deepEqual(keys(everything), {
      top: debates[0].id,
      topRows: [workLive.id],
      sections: {
        soon: [debates[1].id],
        waiting: [topic.slug],
        replays: [debates[2].id],
        finished: [cityDone.id],
      },
    });
    // Politics: its live debate on top, then what starts soon and what is on
    // tape. The people waiting are left out: their topics have no category
    // here.
    const politics = homeCategoryView(data, new Set(), "politics");
    assert.deepEqual(keys(politics), {
      top: debates[0].id,
      topRows: [],
      sections: { soon: [debates[1].id], replays: [debates[2].id] },
    });
    assert.equal(politics.filter, "all");
    assert.equal(politics.empty, null);
    assert.equal(politics.quiet, false);
    // Work: one live debate, nothing else.
    assert.deepEqual(keys(homeCategoryView(data, new Set(), "work")), {
      top: workLive.id,
      topRows: [],
      sections: {},
    });
    // Cities: nothing live, so the finished debate leads under the quiet note.
    const cities = homeCategoryView(data, new Set(), "cities");
    assert.deepEqual(keys(cities), {
      top: cityDone.id,
      topRows: [],
      sections: {},
    });
    assert.equal(cities.quiet, true);
    // The other chips keep counting everything.
    for (const view of [politics, cities])
      assert.deepEqual(view.counts, everything.counts);
    assert.deepEqual(everything.counts, { soon: 1, replays: 2 });
    // The data is left as it was.
    assert.equal(data.live.length, 2);
  });

  it("says dead air for a category with nothing, in the prototype's words", () => {
    const none = homeCategoryView(data, new Set(), "education");
    assert.deepEqual(none, {
      filter: "all",
      top: null,
      topRows: [],
      quiet: false,
      sections: [],
      empty: "category",
      counts: { soon: 1, replays: 2 },
    });
    assert.equal(
      homeFeedMarkup(none, at, true, true).toString(),
      '<p class="home-quiet"><span class="home-quiet-mark" aria-hidden="true"></span>Dead air. Nothing matches.</p><a class="text-link home-more" href="/debates">All debates <span aria-hidden="true">→</span></a>',
    );
    // Debates without a category (the read left their topic out) are in no
    // category's list.
    const bare = homeList({ live: [workLive], scheduled: [], ended: [] }, now);
    assert.equal("categories" in bare, false);
    assert.equal("category" in bare.live[0], false);
    assert.equal(homeCategoryView(bare, new Set(), "work").empty, "category");
    // The chips come only with Noir's entry and the categories.
    const entry = html`<form class="home-search"></form>`;
    const view = homeView(data, new Set(), []);
    assert.ok(homeListMarkup(data, view, entry).toString().includes(chips));
    assert.doesNotMatch(
      homeListMarkup(data, view).toString(),
      /data-home-category/,
    );
    assert.doesNotMatch(
      homeListMarkup(bare, homeView(bare, new Set(), []), entry).toString(),
      /data-home-category/,
    );
  });

  it("is run by the browser module on the data it holds, with no new request", () => {
    const module = readFileSync(
      new URL("../frontend/home-list.ts", import.meta.url),
      "utf8",
    );
    assert.match(
      module,
      /root\.querySelectorAll<HTMLButtonElement>\("\[data-home-category\]"\)/,
    );
    assert.match(
      module,
      /const view = category\s*\? homeCategoryView\(data, follows, category\)\s*: homeView\(data, follows, waiting, filter\);/,
    );
    // Choosing the chosen category again goes back to All; a filter chip
    // clears the category.
    assert.match(module, /category = name === category \? null : name;/);
    assert.match(module, /filter = next;\s*category = null;/);
    // One chip reads as chosen across both sets.
    assert.match(module, /String\(!category && name === filter\)/);
    assert.match(module, /String\(chip\.dataset\.homeCategory === category\)/);
    // The module's reads are today's three, and no other.
    assert.equal(module.match(/\bfetch\(/g).length, 1);
    assert.deepEqual(
      [...module.matchAll(/["`](\/api\/[^"`$?]*)/g)].map(([, path]) => path),
      ["/api/me/follows", "/api/matchmaking/waiting", "/api/public/debates/"],
    );
  });
});

describe("Live, Explore and the topic pages under Noir", () => {
  it("keep today's body: the look is the stylesheet's alone", async (context) => {
    sameInstant(context);
    const off = appWith({});
    const on = appWith({ noirUi: true });
    for (const [path, tab, section, destination] of [
      ["/live", "live", "live", "live"],
      ["/debates", "explore", "explore", null],
      ["/debates?q=nothing-matches", "explore", "explore", null],
      ["/debates?status=live", "explore", "explore", null],
      ["/topics", "explore", "explore", null],
      ["/topics?category=politics", "explore", "explore", null],
      [`/topics/${topic.slug}`, "explore", "explore", null],
    ]) {
      const before = await page(off, path);
      const after = await page(on, path);
      assert.equal(after.status, 200, path);
      assert.doesNotMatch(after.text, /home-search/, path);
      assert.equal(
        undone(after.text, path.split("?")[0], tab, section, destination),
        before.text.replace(headlinePreload, ""),
        path,
      );
      assert.deepEqual(hooks(after.text), hooks(before.text), path);
    }
  });

  it("take the part's stylesheet, and no other page does", () => {
    for (const path of [
      "/home",
      "/live",
      "/debates",
      "/topics",
      "/topics/some-topic",
    ])
      assert.equal(noirStylesheets(path).at(-1), "noir-home.css", path);
    for (const path of [
      "/",
      "/queue",
      "/match",
      "/coins",
      "/account",
      "/debates/some-debate",
      "/people/some-handle",
      "/about",
      null,
    ])
      assert.ok(!noirStylesheets(path).includes("noir-home.css"), `${path}`);
  });
});

describe("the Home, Live and Explore stylesheet", () => {
  const rules = sheet.replace(/\/\*[\s\S]*?\*\//g, "");

  it("restyles what the pages already render, and hides only what Noir repeats", () => {
    const hidden = [
      ...rules.matchAll(/([^{}]+)\{[^{}]*display:\s*none[^{}]*\}/g),
    ]
      .map(([, selector]) => selector.replace(/\s+/g, " ").trim())
      .sort();
    assert.deepEqual(hidden, [
      // The live cards' scrollbar; the line still scrolls.
      "html[data-noir] .home-cards::-webkit-scrollbar",
      // Home's intro: the prototype's Home opens on the search.
      "html[data-noir] .home-intro",
      // The label over the live cards, in sight only: each card has its Live
      // tag, and the heading keeps its words for a screen reader.
      'html[data-noir] .home-section-title:has(+ .home-cards) > [aria-hidden="true"]',
      // An empty list's decorative emblem (an image with no text).
      "html[data-noir] .state-emblem",
      // The bar's search, on Home only, where the entry is the same form.
      "html[data-noir] body:has(.home-search) :is(.arena-header-search, .header-search-toggle)",
    ]);
    // The stage's instruction is still read out: clipped, not removed.
    const hint = rules.match(/html\[data-noir\] \.live-hint \{([^}]*)\}/)[1];
    assert.match(hint, /clip-path: inset\(50%\)/);
    assert.doesNotMatch(hint, /display|visibility/);
    assert.doesNotMatch(
      rules,
      /visibility:\s*hidden|pointer-events|(?<![a-z-])content:/,
    );
  });

  it("keeps orange to the Live tag on Home's live cards", () => {
    const orange = [
      ...rules.matchAll(/([^{}]+)\{[^{}]*(?:ff8a1f|noir-mic|orange)[^{}]*\}/gi),
    ].map(([, selector]) => selector.replace(/\s+/g, " ").trim());
    assert.deepEqual(orange, ["html[data-noir] .home-stage .tag-live"]);
  });

  it("keeps the live cards on one sideways line at every width", () => {
    assert.doesNotMatch(rules, /\.home-cards \{[^}]*display: grid/);
    assert.doesNotMatch(rules, /\.home-cards \{[^}]*overflow: visible/);
  });

  it("keeps the app's breakpoints and a 16 px search field on phones", () => {
    const widths = new Set(
      [...rules.matchAll(/@media \(([^)]+)\)/g)].map(([, query]) => query),
    );
    // The app's three widths, and the one query motion lives under.
    assert.deepEqual([...widths].sort(), [
      "max-width: 599px",
      "min-width: 1200px",
      "min-width: 600px",
      "prefers-reduced-motion: no-preference",
    ]);
    // Motion only without reduced motion: the bar's easing and nothing else.
    const outsideMotion = rules.replace(
      /@media \(prefers-reduced-motion: no-preference\) \{[^}]*\{[^}]*\}\s*\}/g,
      "",
    );
    assert.doesNotMatch(outsideMotion, /transition|animation/);
    const motion = rules.match(
      /@media \(prefers-reduced-motion: no-preference\) \{([^}]*\{[^}]*\})\s*\}/,
    )[1];
    assert.match(motion, /\.home-bar-yes, \.home-bar-no/);
    // Before any media query: the phone's rule.
    const phone = rules.slice(0, rules.indexOf("@media (min-width: 600px)"));
    const field = phone.match(
      /html\[data-noir\] \.home-search \.input \{([^}]*)\}/,
    )[1];
    assert.match(field, /font-size: 1rem;/);
  });

  it("styles only classes the pages serve", async (context) => {
    sameInstant(context);
    const on = appWith({ noirUi: true });
    let served = readFileSync(
      new URL("../src/features/discovery/home-list-view.ts", import.meta.url),
      "utf8",
    );
    for (const name of [
      "web.ts",
      "cards-web.ts",
      "video-card-web.ts",
      "featured-web.ts",
      "topic-endorsement-web.ts",
      "site-header-web.ts",
      "kit-web.ts",
    ])
      served += readFileSync(
        new URL(`../src/features/discovery/${name}`, import.meta.url),
        "utf8",
      );
    for (const path of ["/home", "/live", "/debates", "/topics"])
      served += (await page(on, path)).text;
    const classes = new Set(
      [...rules.matchAll(/\.([a-z][a-z0-9-]*)/g)].map(([, name]) => name),
    );
    assert.ok(classes.size > 60);
    for (const name of classes)
      assert.ok(
        new RegExp(`[" ]${name}[" $]`).test(served),
        `.${name} is not a class these pages serve`,
      );
  });
});
