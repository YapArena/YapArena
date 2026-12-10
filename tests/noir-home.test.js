// Home, Live, Explore and the topic pages under the Noir identity (Decision
// 0019). Their look comes from public/noir-home.css alone, but for one thing:
// Home takes a search entry, the app's own GET form to /debates. These tests
// hold that entry to today's address and parameter, and prove everything else
// on the five pages (every id, data attribute, link and name) is still
// today's.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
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
  homeList,
  homeView,
} from "../dist/features/discovery/home-list-model.js";
import { homeListMarkup } from "../dist/features/discovery/home-list-view.js";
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
    status: "replay_ready",
    liveStartedAt: new Date("2026-09-30T10:00:00Z"),
    liveEndedAt: new Date("2026-09-30T10:30:00Z"),
  }),
];
const listed = (items) => ({
  items,
  pagination: { limit: 12, offset: 0, hasMore: false },
});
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

  it("is all that changes in Home's body", async (context) => {
    sameInstant(context);
    const before = await page(appWith({}), "/home");
    const after = await page(appWith({ noirUi: true }), "/home");
    assert.equal(after.status, before.status);
    assert.equal(
      undone(after.text.replace(search, ""), "/home", "home", null, "home"),
      before.text.replace(headlinePreload, ""),
    );
    // So every hook the Home module and the tests look for is still there,
    // in today's order, with the entry's own added.
    const kept = hooks(before.text);
    const now = hooks(after.text);
    assert.ok(kept.length > 20);
    for (const hook of [
      "data-home-list=",
      "data-home-intro=",
      "data-home-intro-close=",
      "data-home-filter=all",
      "data-home-filter=soon",
      "data-home-filter=replays",
      "data-home-status=",
      "data-home-feed=",
      "data-home-key=33333333-3333-4333-8333-",
      "data-home-countdown=",
      "id=home-list-data",
      "href=/debates/live-debate",
      "href=/debates",
    ])
      assert.ok(
        kept.some((entry) => entry.startsWith(hook)),
        `today's page has ${hook}`,
      );
    assert.deepEqual(
      now.filter((hook) => !hooks(`<main>${search}</main>`).includes(hook)),
      kept.filter((hook) => !hooks(`<main>${search}</main>`).includes(hook)),
    );
    assert.deepEqual(hooks(`<main>${search}</main>`), [
      "action=/debates",
      "role=search",
      "for=home-search",
      "aria-hidden=true",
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
    assert.doesNotMatch(plain, /home-search/);
    const entry = html`<form class="home-search"></form>`;
    const withEntry = homeListMarkup(data, view, entry).toString();
    assert.equal(withEntry.replace(entry.toString(), ""), plain);
    // The unavailable state takes none.
    const down = emptyHomeList(now, false);
    assert.equal(
      homeListMarkup(down, homeView(down, new Set(), []), entry).toString(),
      homeListMarkup(down, homeView(down, new Set(), [])).toString(),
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

  it("keeps the orange for the mic: live is white here", () => {
    assert.doesNotMatch(sheet, /ff8a1f|noir-mic|orange/i);
  });

  it("keeps the app's breakpoints and a 16 px search field on phones", () => {
    const widths = new Set(
      [...rules.matchAll(/@media \(([^)]+)\)/g)].map(([, query]) => query),
    );
    assert.deepEqual([...widths].sort(), [
      "max-width: 599px",
      "min-width: 1200px",
      "min-width: 600px",
    ]);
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
