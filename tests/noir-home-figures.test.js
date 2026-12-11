// The Noir home's numbers (Decision 0019; founder, 2026-12-11: "Synthetic demo
// debates"). Real debates show the share of their revealed windows and
// nothing else; the staging seed's synthetic debates, and only they, get
// generated figures. These tests hold the generator to its ranges, keep
// synthetic debates out of every list but the Noir home's, draw the figures as
// the prototype does, keep the production service and the switch-off page as
// they are, and check the seed's rows and guards without a database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import express from "express";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import {
  homeList,
  homeView,
  revealedSeries,
  withSeries,
  withWindows,
} from "../dist/features/discovery/home-list-model.js";
import {
  homeFeedMarkup,
  sparkline,
} from "../dist/features/discovery/home-list-view.js";
import { createDiscoveryRepository } from "../dist/features/discovery/repository.js";
import { createDiscoveryRouter } from "../dist/features/discovery/router.js";
import {
  SYNTHETIC_PREFIX,
  driftFigures,
  hashText,
  isSynthetic,
  seededRandom,
  syntheticFigures,
  volumeText,
} from "../dist/features/discovery/synthetic-figures.js";
import { TOPIC_CATEGORY_IDS } from "../dist/features/discovery/topic-categories.js";
import { isAvatarId } from "../dist/features/identity/avatars.js";
import { createLogger } from "../dist/platform/logger.js";
import {
  DEBATES,
  SPEAKERS,
  SeedError,
  debateId,
  parseArguments,
  refuseProduction,
  remove,
  runCommand,
  seed,
  seedRows,
} from "../scripts/seed-noir-demo.ts";

const now = new Date("2026-10-01T12:00:00Z");
const at = now.getTime();
const kinds = ["live", "soon", "replay", "finished"];

// The seed's rows as the repository reads them back.
const rows = seedRows(now);
const profileOf = new Map(rows.profiles.map((row) => [row.handle, row]));
const speakerOf = (handle) => {
  const { displayName, avatarId } = profileOf.get(handle);
  return { handle, displayName, avatarId };
};
const synthetic = rows.debates.map((row) => ({
  id: row.id,
  slug: row.slug,
  proposition: row.proposition,
  status: row.status,
  rulesVersion: "preview-1",
  scheduledAt: row.scheduledAt,
  liveStartedAt: row.liveStartedAt,
  liveEndedAt: row.liveEndedAt,
  isDemo: true,
  createdAt: new Date("2026-09-01T00:00:00Z"),
  topic: {
    slug: row.topicSlug,
    title: row.proposition,
    sideALabel: "Yes",
    sideBLabel: "No",
  },
  speakerA: speakerOf(row.speakerA),
  speakerB: speakerOf(row.speakerB),
  sponsor: null,
}));
const bySlug = (slug) =>
  synthetic.find((debate) => debate.slug === `${SYNTHETIC_PREFIX}${slug}`);

// Real debates: one live, one finished.
const realDebate = (slug, more) => ({
  ...synthetic[0],
  id: `33333333-3333-4333-8333-${String(slug.length).padStart(12, "0")}`,
  slug,
  proposition: "Should cities ban cars downtown?",
  isDemo: false,
  topic: {
    slug: "public-topic",
    title: "Public topic",
    sideALabel: "For",
    sideBLabel: "Against",
  },
  speakerA: { handle: "alex-public", displayName: "Alex", avatarId: "yap-owl" },
  speakerB: { handle: "sam-rivera", displayName: "Sam", avatarId: "yap-frog" },
  ...more,
});
const realLive = realDebate("real-live", {
  status: "live",
  liveStartedAt: new Date("2026-10-01T11:50:00Z"),
  liveEndedAt: null,
});
const realDone = realDebate("real-finished", {
  status: "finalized",
  liveStartedAt: new Date("2026-09-20T10:00:00Z"),
  liveEndedAt: new Date("2026-09-20T10:30:00Z"),
});
const revealed = (shares) => ({
  serverNow: now.toISOString(),
  revealMode: "per_round",
  revealAt: null,
  windows: shares.map((share, index) => ({
    turnNumber: index + 1,
    state: "settled",
    pricing: share === null ? null : { share: { n: String(share), d: "100" } },
  })),
});

describe("the synthetic debates' generated figures", () => {
  it("hashes and draws as the prototype's seeded generator", () => {
    // FNV-1a of the empty text and of "a".
    assert.equal(hashText(""), 0x811c9dc5);
    assert.equal(hashText("a"), 0xe40c292c);
    const first = seededRandom(42);
    const again = seededRandom(42);
    const draws = Array.from({ length: 50 }, () => first());
    assert.deepEqual(
      draws,
      Array.from({ length: 50 }, () => again()),
    );
    assert.ok(draws.every((value) => value >= 0 && value < 1));
    // A zero seed still moves.
    const zero = seededRandom(0);
    assert.notEqual(zero(), zero());
  });

  it("gives each kind only what it could show, the same on every load", () => {
    for (const debate of synthetic) {
      for (const kind of kinds) {
        const figures = syntheticFigures(debate.id, kind);
        assert.deepEqual(syntheticFigures(debate.id, kind), figures);
        if (kind === "soon") {
          // Nothing before a debate starts.
          assert.deepEqual(figures, {});
          continue;
        }
        assert.ok(figures.volume >= 2_500 && figures.volume <= 16_000);
        assert.equal(figures.volume % 100, 0);
        if (kind === "replay") {
          // Answers still open: nothing is revealed, only the volume.
          assert.deepEqual(Object.keys(figures), ["volume"]);
          continue;
        }
        const { series } = figures;
        assert.ok(series.length >= 12 && series.length <= 24);
        assert.ok(series.every((share) => share >= 6 && share <= 94));
        assert.ok(Number.isInteger(series.at(-1)));
        assert.ok(series.at(-1) >= 22 && series.at(-1) <= 78);
        // A walk: each window within the step of the one before.
        const step = kind === "live" ? 3 : 2;
        for (let index = 1; index < series.length; index += 1)
          assert.ok(Math.abs(series[index] - series[index - 1]) <= step);
        if (kind === "live")
          assert.ok(figures.watching >= 12 && figures.watching <= 59);
        else assert.equal("watching" in figures, false);
      }
    }
    // Different debates, different figures.
    const shown = new Set(
      synthetic.map((debate) =>
        syntheticFigures(debate.id, "finished").series.join(),
      ),
    );
    assert.equal(shown.size, synthetic.length);
  });

  it("moves a live debate on by at most two points, keeping the series' length", () => {
    const start = { series: [50, 51, 52, 94], watching: 6 };
    for (let step = 1; step <= 40; step += 1) {
      const next = driftFigures("debate", start, step);
      assert.deepEqual(driftFigures("debate", start, step), next);
      assert.equal(next.series.length, 4);
      assert.deepEqual(next.series.slice(0, 3), [51, 52, 94]);
      assert.equal(next.series.at(-1), next.yes);
      assert.ok(Math.abs(next.yes - 94) <= 2 && next.yes <= 94);
      assert.ok(next.watching >= 5 && Math.abs(next.watching - 6) <= 2);
    }
    // The input is left as it was.
    assert.deepEqual(start, { series: [50, 51, 52, 94], watching: 6 });
  });

  it("writes a volume as the prototype does, never splitting YC from it", () => {
    assert.equal(volumeText(15_000), "15k\u00a0YC");
    assert.equal(volumeText(10_000), "10k\u00a0YC");
    assert.equal(volumeText(9_100), "9.1k\u00a0YC");
    assert.equal(volumeText(1_000), "1k\u00a0YC");
    assert.equal(volumeText(850), "850\u00a0YC");
  });

  it("takes a debate as synthetic only with every mark of the seed", () => {
    const debate = bySlug("free-transit");
    assert.equal(isSynthetic(debate), true);
    assert.equal(isSynthetic({ ...debate, isDemo: false }), false);
    assert.equal(isSynthetic({ ...debate, slug: "free-transit" }), false);
    assert.equal(
      isSynthetic({ ...debate, topic: { ...debate.topic, slug: "transit" } }),
      false,
    );
    // An ordinary demo debate is not the seed's.
    assert.equal(isSynthetic({ ...realLive, isDemo: true }), false);
  });
});

describe("the Noir home's lists with synthetic debates", () => {
  const sources = {
    live: [realLive],
    scheduled: [],
    ended: [realDone],
  };
  const list = (more) => homeList(sources, now, { matchmaking: true, ...more });

  it("is today's list without them", () => {
    assert.deepEqual(list({ synthetic: [] }), list());
    // A row with the seed's marks among the real ones is left out there.
    assert.deepEqual(
      homeList({ ...sources, live: [realLive, bySlug("free-transit")] }, now, {
        matchmaking: true,
      }),
      list(),
    );
  });

  it("puts them after the real debates of each list, in the prototype's order", () => {
    const data = list({ synthetic });
    const slugs = (part) =>
      data[part].map((debate) => debate.slug.replace(SYNTHETIC_PREFIX, ""));
    // Live by watchers (55, 39, 17), soon by start, the others by volume.
    assert.deepEqual(slugs("live"), [
      "real-live",
      "online-anonymity",
      "ai-code-review",
      "free-transit",
    ]);
    assert.deepEqual(slugs("soon"), [
      "four-day-week",
      "nuclear-net-zero",
      "basic-income",
    ]);
    assert.deepEqual(slugs("replays"), [
      "phones-in-class",
      "rent-cap",
      "car-free-downtown",
    ]);
    assert.deepEqual(slugs("finished"), [
      "real-finished",
      "no-homework",
      "end-tipping",
      "meat-tax",
      "id-to-post",
      "remote-work",
      "label-ai-images",
      "mandatory-voting",
    ]);
    // Real debates carry no generated field.
    for (const debate of [data.live[0], data.finished[0]]) {
      for (const field of ["synthetic", "series", "watching", "volume"])
        assert.equal(field in debate, false, field);
      assert.equal(debate.result, null);
    }
    // A synthetic debate's share is its latest result.
    const live = data.live[1];
    assert.equal(live.synthetic, true);
    assert.equal(live.watching, 55);
    assert.deepEqual(live.result, {
      turn: live.series.length,
      yes: live.series.at(-1),
    });
    assert.deepEqual(data.soon[0].result, null);
    assert.equal("volume" in data.soon[0], false);
    assert.equal(data.replays[0].result, null);
    assert.equal(data.replays[0].volume, 12_600);
  });

  it("ignores a debate passed as synthetic without the seed's marks", () => {
    assert.deepEqual(
      list({ synthetic: [{ ...realLive, isDemo: true }] }),
      list(),
    );
  });

  it("keeps the real lists' limits, which synthetic debates do not count against", () => {
    const many = Array.from({ length: 6 }, (_, index) =>
      realDebate(`real-done-${index}`, {
        id: `33333333-3333-4333-8333-00000000000${index}`,
        status: "finalized",
        liveStartedAt: new Date("2026-09-20T10:00:00Z"),
        liveEndedAt: new Date(Date.UTC(2026, 8, 20 + index, 11)),
      }),
    );
    const data = homeList({ live: [], scheduled: [], ended: many }, now, {
      synthetic,
    });
    assert.equal(data.finished.filter((debate) => !debate.synthetic).length, 4);
    assert.equal(data.finished.filter((debate) => debate.synthetic).length, 7);
  });

  it("never reads a synthetic debate's windows, and keeps it after the real ones", () => {
    const data = list({ synthetic });
    // A read for every debate, as if one came back for each.
    const all = [...data.live, ...data.replays, ...data.finished];
    const windows = new Map(
      all.map((debate) => [debate.id, revealed([10, 20])]),
    );
    const moved = withSeries(withWindows(data, windows), windows);
    for (const part of ["live", "replays", "finished"])
      for (const debate of moved[part].filter((entry) => entry.synthetic))
        assert.deepEqual(
          debate,
          data[part].find((entry) => entry.id === debate.id),
        );
    assert.equal(moved.finished[0].id, realDone.id);
    assert.deepEqual(moved.finished[0].series, [10, 20]);
    assert.deepEqual(moved.finished[0].result, { turn: 2, yes: 20 });
    assert.ok(moved.finished.slice(1).every((debate) => debate.synthetic));
  });

  it("gives real debates their revealed windows' shares, and nothing before reveal", () => {
    assert.deepEqual(
      revealedSeries([
        {
          turnNumber: 3,
          state: "settled",
          pricing: { share: { n: "3", d: "5" } },
        },
        {
          turnNumber: 1,
          state: "settled",
          pricing: { share: { n: "1", d: "4" } },
        },
        { turnNumber: 2, state: "settled", pricing: null },
        { turnNumber: 4, state: "open", pricing: null },
      ]),
      [25, 60],
    );
    const data = list();
    const windows = new Map([
      [realLive.id, revealed([40, 47])],
      [realDone.id, revealed([55, 52, 41])],
    ]);
    const read = withSeries(data, windows);
    assert.deepEqual(read.live[0].series, [40, 47]);
    assert.deepEqual(read.live[0].result, { turn: 2, yes: 47 });
    assert.deepEqual(read.finished[0].series, [55, 52, 41]);
    // Before reveal a window has no share: no series, no result.
    const sealed = withSeries(
      data,
      new Map([[realLive.id, revealed([null, null])]]),
    );
    assert.deepEqual(sealed.live[0].series, []);
    assert.equal(sealed.live[0].result, null);
    // A debate without a read stays as it was.
    assert.deepEqual(withSeries(data, new Map()), data);
  });
});

describe("the Noir home's figures, drawn", () => {
  const data = withSeries(
    homeList({ live: [realLive], scheduled: [], ended: [realDone] }, now, {
      matchmaking: true,
      synthetic,
    }),
    new Map([
      [realLive.id, revealed([40, 47])],
      [realDone.id, revealed([55, 52, 49, 41])],
    ]),
  );
  const noir = homeFeedMarkup(
    homeView(data, new Set(), []),
    at,
    true,
    true,
  ).toString();
  const card = (id) =>
    noir.match(
      new RegExp(
        `<li><a class="home-card" [^>]*data-home-key="${id}">.*?</a></li>`,
      ),
    )[0];
  const row = (id) =>
    noir.match(
      new RegExp(
        `<li><a class="home-row" [^>]*data-home-key="${id}">.*?</a></li>`,
      ),
    )[0];

  it("gives a live card its share and bar once a window is revealed", () => {
    assert.ok(
      card(realLive.id).includes(
        '<span class="home-card-title">Should cities ban cars downtown?</span><span class="home-card-foot"><span class="home-row-meta"><span>Public topic</span></span><span class="home-card-yes"><span class="num" data-home-yes>47%</span><span class="sr-only"> said yes</span></span></span><span class="home-bar" style="--home-yes:47" aria-hidden="true" data-home-bar><span class="home-bar-yes"></span><span class="home-bar-no"></span></span><span class="sr-only">Step into the room</span>',
      ),
    );
    // No watchers or volume for a real debate: left out, never zero.
    assert.doesNotMatch(card(realLive.id), /watching|YC/);
    // Before reveal: today's card.
    const sealed = homeFeedMarkup(
      homeView(
        homeList({ live: [realLive], scheduled: [], ended: [] }, now),
        new Set(),
        [],
      ),
      at,
      true,
      true,
    ).toString();
    assert.match(
      sealed,
      /<span class="home-card-title">Should cities ban cars downtown\?<\/span><span class="home-row-meta"><span>Public topic<\/span><\/span><span class="sr-only">Step into the room<\/span>/,
    );
    assert.doesNotMatch(sealed, /home-card-foot|home-bar|data-home-yes/);
  });

  it("gives a synthetic live card its watchers, share and bar, with the hooks the drift moves", () => {
    const debate = data.live.find((entry) => entry.synthetic);
    const yes = debate.series.at(-1);
    assert.ok(
      card(debate.id).includes(
        `<span class="home-card-foot"><span class="home-row-meta"><span><span class="num" data-home-watching>${debate.watching}</span> watching</span> <span class="tag tag-quiet">Demo</span></span><span class="home-card-yes"><span class="num" data-home-yes>${yes}%</span><span class="sr-only"> said yes</span></span></span><span class="home-bar" style="--home-yes:${yes}" aria-hidden="true" data-home-bar>`,
      ),
    );
  });

  it("gives a finished row the prototype's sparkline, figure, change and volume", () => {
    // A real debate: its four revealed windows, down 14 points; no volume.
    assert.ok(
      row(realDone.id).endsWith(
        `<span class="home-row-meta">Ended 11 days ago · window 4</span></span>${sparkline([55, 52, 49, 41])}<span class="home-figure"><span class="num">41%</span> <span class="home-delta home-delta-down" aria-hidden="true"><svg class="home-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 3l4 6 4-6"></path></svg>−14</span><span class="sr-only"> said yes, down 14 points across 4 windows</span></span><span class="sr-only">Roll the tape</span></a></li>`,
      ),
    );
    assert.doesNotMatch(row(realDone.id), /YC/);
    // A synthetic one: the same parts, and its volume after the window.
    const debate = data.finished.find((entry) => entry.synthetic);
    const text = row(debate.id);
    assert.ok(
      text.includes(
        `window ${debate.series.length} · ${volumeText(debate.volume)}</span></span>${sparkline(debate.series)}<span class="home-figure"><span class="num">${debate.series.at(-1)}%</span>`,
      ),
    );
    // Level reads as up, as the prototype marks it.
    const level = data.finished.find(
      (entry) => entry.synthetic && entry.series[0] === entry.series.at(-1),
    );
    assert.match(
      row(level.id),
      /<span class="home-delta home-delta-up" aria-hidden="true"><svg class="home-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 9 6 3l4 6"><\/path><\/svg>\+0<\/span><span class="sr-only"> said yes, level across \d+ windows<\/span>/,
    );
  });

  it("draws the sparkline as the prototype: steps over a dashed 50%, for sight only", () => {
    assert.equal(
      sparkline([40, 60]).toString(),
      '<svg class="home-spark home-spark-up" viewBox="0 0 52 26" width="52" height="26" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><path class="home-spark-mid" d="M0 14.0H52"></path><path class="home-spark-line" d="M0 22.5H52.0V5.5"></path></svg>',
    );
    assert.match(sparkline([60, 40]).toString(), /home-spark-down/);
  });

  it("keeps Answer on a replay, with its volume, and a countdown on a debate starting soon", () => {
    const replay = data.replays[0];
    assert.match(
      row(replay.id),
      new RegExp(
        `Answers close <time class="num" datetime="[^"]+" data-home-countdown="close">[^<]+</time> · ${volumeText(replay.volume)}</span></span><span class="btn btn-outline btn-sm home-action">Answer</span></a></li>$`,
      ),
    );
    const soon = data.soon[0];
    assert.doesNotMatch(row(soon.id), /YC|home-figure|home-spark/);
    assert.match(row(soon.id), /class="home-when"/);
  });

  it("draws none of it with the switch off", () => {
    const plain = homeFeedMarkup(
      homeView(data, new Set(), []),
      at,
      true,
      false,
    ).toString();
    assert.doesNotMatch(
      plain,
      /home-spark|home-delta|home-bar|home-card|data-home-yes|watching|YC/,
    );
    // The series the browser adds under Noir changes nothing there.
    const read = withSeries(
      homeList({ live: [], scheduled: [], ended: [realDone] }, now, {
        matchmaking: true,
      }),
      new Map([[realDone.id, revealed([55, 41])]]),
    );
    const today = (list) =>
      homeFeedMarkup(homeView(list, new Set(), []), at, true).toString();
    const unread = {
      ...read,
      finished: read.finished.map((debate) => {
        const copy = { ...debate };
        delete copy.series;
        return copy;
      }),
    };
    assert.equal(today(read), today(unread));
    assert.match(today(read), /Turn 2: 41% said yes/);
  });
});

describe("the Noir home's reads", () => {
  const listed = (items) => ({
    items,
    pagination: { limit: 12, offset: 0, hasMore: false },
  });
  const stub = (calls, listSyntheticDebates) => ({
    listTopics: async () => listed([]),
    getTopic: async () => null,
    getProfile: async () => null,
    listDebates: async ({ status } = {}) =>
      listed([realLive, realDone].filter((debate) => debate.status === status)),
    getDebate: async () => null,
    listTopicCategories: async (slugs) => {
      calls.push(["categories", slugs]);
      return new Map();
    },
    listSyntheticDebates:
      listSyntheticDebates ??
      (async () => {
        calls.push(["synthetic"]);
        return synthetic;
      }),
  });
  const routed = (options, logged = []) =>
    express()
      .use((request_, _response, next) => {
        request_.log = { error: (...args) => logged.push(args) };
        next();
      })
      .use(
        createDiscoveryRouter({
          applicationOrigin: "https://arena.example",
          ...options,
        }),
      );
  const page = (app) => request(app).get("/home").set("Accept", "text/html");
  const sameInstant = (context) =>
    context.mock.timers.enable({ apis: ["Date"], now });

  it("reads the synthetic debates once, only under Noir and only when asked", async (context) => {
    sameInstant(context);
    const calls = [];
    const on = await page(
      routed({ discovery: stub(calls), noir: true, syntheticDebates: true }),
    );
    assert.equal(on.status, 200);
    assert.deepEqual(
      calls.filter(([name]) => name === "synthetic"),
      [["synthetic"]],
    );
    // Their topics' categories come in the same single read.
    const categories = calls.filter(([name]) => name === "categories");
    assert.equal(categories.length, 1);
    assert.ok(categories[0][1].includes(`${SYNTHETIC_PREFIX}free-transit`));
    assert.match(on.text, /data-home-watching/);
    assert.match(on.text, /noir-demo-free-transit/);
    for (const options of [
      { noir: true },
      { noir: false, syntheticDebates: true },
      {},
    ]) {
      const quiet = [];
      const off = await page(routed({ discovery: stub(quiet), ...options }));
      assert.equal(off.status, 200);
      assert.doesNotMatch(off.text, /noir-demo-|data-home-watching/);
      assert.equal(
        quiet.some(([name]) => name === "synthetic"),
        false,
      );
    }
  });

  it("leaves them out, and Home up, when the read fails", async (context) => {
    sameInstant(context);
    const logged = [];
    const failed = await page(
      routed(
        {
          discovery: stub([], async () => {
            throw new Error("synthetic offline");
          }),
          noir: true,
          syntheticDebates: true,
        },
        logged,
      ),
    );
    assert.equal(failed.status, 200);
    assert.match(failed.text, /<ul class="home-cards">/);
    assert.doesNotMatch(failed.text, /noir-demo-|synthetic offline/);
    assert.equal(logged.length, 1);
    assert.equal(logged[0][1], "home synthetic debates failed");
    assert.equal(logged[0][0].error.message, "synthetic offline");
  });

  it("is never made on the production service, nor with the switch off", async (context) => {
    sameInstant(context);
    const appWith = (calls, options) =>
      createApp({
        discovery: stub(calls),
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
    const read = async (options) => {
      const calls = [];
      const response = await page(appWith(calls, options));
      assert.equal(response.status, 200);
      return calls.some(([name]) => name === "synthetic");
    };
    assert.equal(await read({ noirUi: true }), true);
    assert.equal(await read({ noirUi: true, productionService: true }), false);
    assert.equal(await read({ noirUi: false }), false);
  });

  it("asks the database only for rows with both of the seed's marks", async () => {
    const queries = [];
    const repository = createDiscoveryRepository({
      query: async (text, values) => {
        queries.push([text.replace(/\s+/g, " ").trim(), values]);
        return { rows: [] };
      },
    });
    await repository.listSyntheticDebates();
    const [text, values] = queries[0];
    assert.equal(values, undefined);
    assert.match(
      text,
      /WHERE d\.publication_state = 'published' AND \(d\.is_demo AND d\.slug LIKE 'noir-demo-%'\) AND \(t\.is_demo AND t\.slug LIKE 'noir-demo-%'\) AND d\.status IN \('live', 'scheduled', 'ready', 'replay', 'finalized'\) ORDER BY d\.created_at DESC, d\.id DESC LIMIT 24$/,
    );
    // Every other list leaves them out; a synthetic topic's or speaker's own
    // page lists its debates.
    await repository.listDebates({});
    assert.match(
      queries[1][0],
      /WHERE d\.publication_state = 'published' AND \(NOT \(d\.is_demo AND d\.slug LIKE 'noir-demo-%'\) OR \$3::text LIKE 'noir-demo-%' OR \$4::text LIKE 'noir-demo-%'\) AND/,
    );
    await repository.listTopics({});
    assert.match(
      queries[2][0],
      /WHERE publication_state = 'published' AND NOT \(topics\.is_demo AND topics\.slug LIKE 'noir-demo-%'\) AND/,
    );
  });
});

describe("the browser module's Noir reads", () => {
  const module = readFileSync(
    new URL("../frontend/home-list.ts", import.meta.url),
    "utf8",
  );

  it("reads today's windows with the switch off, and the first live debates' too under Noir", () => {
    assert.match(
      module,
      /const debates = noir\s*\?\s*\[\s*\.\.\.real\(data\.live\)\.slice\(0, LIVE_READS\),\s*\.\.\.real\(data\.replays\),\s*\.\.\.real\(data\.finished\),\s*\]\s*:\s*\[\.\.\.data\.replays, \.\.\.data\.finished\];/,
    );
    assert.match(module, /const LIVE_READS = 4;/);
    assert.match(
      module,
      /if \(noir\) data = withSeries\(data, windows\.value\);/,
    );
    // The drift runs on the countdown's tick, under Noir only, and patches the
    // page in place rather than drawing the feed again.
    assert.match(module, /if \(noir\) drift\(\);/);
    assert.equal(module.match(/homeFeedMarkup\(/g).length, 1);
    for (const hook of ["data-home-yes", "data-home-bar", "data-home-watching"])
      assert.ok(module.includes(`[${hook}]`), hook);
  });
});

describe("the synthetic demo seed", () => {
  it("writes sixteen debates in the founder's eight categories, every row marked", () => {
    assert.equal(rows.debates.length, 16);
    assert.equal(rows.topics.length, 16);
    assert.equal(rows.profiles.length, 6);
    const counts = Object.groupBy(DEBATES, (debate) => debate.kind);
    assert.deepEqual(
      Object.fromEntries(
        Object.entries(counts).map(([kind, list]) => [kind, list.length]),
      ),
      { live: 3, soon: 3, replay: 3, finished: 7 },
    );
    assert.deepEqual(
      [...new Set(rows.topics.map((topic) => topic.category))].sort(),
      [
        "cities",
        "climate",
        "economy",
        "education",
        "politics",
        "society",
        "technology",
        "work",
      ],
    );
    for (const topic of rows.topics) {
      assert.ok(TOPIC_CATEGORY_IDS.includes(topic.category));
      assert.match(topic.slug, /^noir-demo-[a-z0-9-]+$/);
      assert.match(topic.slug, /^[a-z0-9][a-z0-9-]{2,79}$/);
      assert.match(topic.summary, /^Synthetic demo/);
      assert.deepEqual([topic.sideALabel, topic.sideBLabel], ["Yes", "No"]);
    }
    for (const profile of rows.profiles) {
      assert.match(profile.handle, /^noir-demo-[a-z]+$/);
      assert.match(profile.handle, /^[a-z0-9][a-z0-9-]{2,39}$/);
      assert.ok(isAvatarId(profile.avatarId), profile.avatarId);
      assert.match(profile.bio, /^Synthetic demo speaker/);
    }
    assert.equal(new Set(SPEAKERS.map(([, , avatar]) => avatar)).size, 6);
    for (const debate of rows.debates) {
      assert.match(debate.slug, /^noir-demo-/);
      assert.match(debate.slug, /^[a-z0-9][a-z0-9-]{2,99}$/);
      assert.notEqual(debate.speakerA, debate.speakerB);
      assert.ok(
        profileOf.has(debate.speakerA) && profileOf.has(debate.speakerB),
      );
      assert.ok(rows.topics.some((topic) => topic.slug === debate.topicSlug));
    }
  });

  it("times each debate from the run, as the database's checks require", () => {
    for (const debate of rows.debates) {
      const { status, scheduledAt, liveStartedAt, liveEndedAt } = debate;
      if (liveEndedAt) assert.ok(liveStartedAt && liveEndedAt >= liveStartedAt);
      if (status === "live") {
        assert.ok(liveStartedAt < now && liveEndedAt === null);
        assert.ok(now - liveStartedAt < 3_600_000);
      }
      if (status === "scheduled") {
        assert.equal(liveStartedAt, null);
        // Starting soon: within the home's day.
        assert.ok(scheduledAt > now && scheduledAt - now < 86_400_000);
      }
      if (status === "replay")
        // Answers still open: within the 120-hour close.
        assert.ok(now - liveEndedAt < 120 * 3_600_000);
      if (status === "finalized")
        assert.ok(now - liveEndedAt > 120 * 3_600_000);
    }
  });

  it("keeps each debate's id, and so its figures, across runs", () => {
    const later = seedRows(new Date("2026-10-05T12:00:00Z"));
    assert.deepEqual(
      later.debates.map((debate) => debate.id),
      rows.debates.map((debate) => debate.id),
    );
    assert.equal(debateId("noir-demo-meat-tax"), bySlug("meat-tax").id);
    for (const debate of rows.debates)
      assert.match(
        debate.id,
        /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    assert.equal(new Set(rows.debates.map((debate) => debate.id)).size, 16);
  });

  it("refuses production, and anything but its own flag", () => {
    const staging = {
      DATABASE_URL: "postgresql://yaparena_owner@staging.example/postgres",
    };
    assert.equal(refuseProduction(staging), staging.DATABASE_URL);
    for (const environment of [
      { ...staging, NODE_ENV: "production" },
      { ...staging, PRODUCTION_SERVICE: "true" },
      {
        DATABASE_URL:
          "postgresql://yaparena_owner@db.example/postgres?sslrootcert=/Users/me/yaparena-private/production/supabase-ca.crt",
      },
      {
        DATABASE_URL:
          "postgresql://yaparena_owner@db.example/postgres?sslrootcert=%2FUsers%2Fme%2Fyaparena-private%2Fproduction%2Fca.crt",
      },
      {},
    ])
      assert.throws(() => refuseProduction(environment), SeedError);
    assert.deepEqual(parseArguments([]), { remove: false });
    assert.deepEqual(parseArguments(["--remove"]), { remove: true });
    assert.throws(() => parseArguments(["--force"]), SeedError);
    assert.throws(() => parseArguments(["--remove", "extra"]), SeedError);
  });

  it("refuses production before it connects", async () => {
    await assert.rejects(
      runCommand({
        argv: [],
        environment: {
          NODE_ENV: "production",
          DATABASE_URL: "postgresql://127.0.0.1:1/none",
        },
      }),
      SeedError,
    );
  });

  const recording = (answer = () => [{ id: "x" }]) => {
    const queries = [];
    return {
      queries,
      client: {
        query: async (text, values) => {
          queries.push([text.replace(/\s+/g, " ").trim(), values]);
          return { rows: answer(text) };
        },
      },
    };
  };

  it("upserts only its own rows, and writes nothing about coins or windows", async () => {
    const { queries, client } = recording();
    assert.deepEqual(await seed(client, now), {
      profiles: 6,
      topics: 16,
      debates: 16,
    });
    assert.equal(queries.length, 38);
    for (const [text] of queries) {
      assert.match(text, /^INSERT INTO (public_profiles|topics|debates) \(/);
      assert.doesNotMatch(text, /coin|ledger|stake|window|a4_|wallet|DELETE/i);
    }
    const [profile] = queries;
    assert.match(
      profile[0],
      /ON CONFLICT \(handle\) DO UPDATE SET .* WHERE public_profiles\.is_demo AND public_profiles\.user_id IS NULL RETURNING id$/,
    );
    assert.match(profile[0], /'published', true, \$4\)/);
    assert.deepEqual(profile[1], [
      "noir-demo-odile",
      "Odile",
      rows.profiles[0].bio,
      "yap-gem",
    ]);
    const topic = queries[6];
    assert.match(
      topic[0],
      /ON CONFLICT \(slug\) DO UPDATE SET .* WHERE topics\.is_demo AND topics\.creator_user_id IS NULL RETURNING id$/,
    );
    assert.equal(topic[1][5], "cities");
    const debate = queries[22];
    assert.match(
      debate[0],
      /SELECT \$1, \$2, t\.id, \$4, a\.id, b\.id, \$7, 'published', r\.version, r\.rules, \$8, \$9, \$10, true FROM topics t, public_profiles a, public_profiles b, event_rule_versions r WHERE t\.slug = \$3 AND t\.is_demo AND a\.handle = \$5 AND a\.is_demo AND b\.handle = \$6 AND b\.is_demo AND r\.version = 'preview-1' ON CONFLICT \(slug\) DO UPDATE SET .* WHERE debates\.is_demo RETURNING id$/,
    );
    assert.deepEqual(debate[1].slice(0, 7), [
      rows.debates[0].id,
      "noir-demo-free-transit",
      "noir-demo-free-transit",
      rows.debates[0].proposition,
      "noir-demo-odile",
      "noir-demo-rook",
      "live",
    ]);
  });

  it("stops at a row that is not its own", async () => {
    for (const taken of ["public_profiles", "topics", "debates"]) {
      const { client } = recording((text) =>
        text.includes(`INSERT INTO ${taken}`) ? [] : [{ id: "x" }],
      );
      await assert.rejects(seed(client, now), SeedError);
    }
  });

  it("removes only rows with both of its marks", async () => {
    const { queries, client } = recording(() => [{ slug: "x" }]);
    assert.deepEqual(await remove(client), {
      profiles: 1,
      topics: 1,
      debates: 1,
    });
    assert.deepEqual(
      queries.map(([text]) => text),
      [
        "DELETE FROM debates WHERE is_demo AND slug LIKE 'noir-demo-%' RETURNING slug",
        "DELETE FROM topics WHERE is_demo AND slug LIKE 'noir-demo-%' AND creator_user_id IS NULL RETURNING slug",
        "DELETE FROM public_profiles WHERE is_demo AND handle LIKE 'noir-demo-%' AND user_id IS NULL RETURNING handle",
      ],
    );
  });
});
