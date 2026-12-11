// The Noir identity's switch (Decision 0019): off, every page is served as
// before; on, a page changes only in the ways noirPage() and the page sender
// make (its mark, its head and its chrome), and the Noir stylesheets can
// restyle nothing outside html[data-noir].
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { asset } from "../dist/features/discovery/assets.js";
import {
  NOIR_GROUND,
  noirPage,
  noirStylesheets,
} from "../dist/features/discovery/noir.js";
import {
  noirChrome,
  noirLockup,
  noirNavMarkup,
  noirTabBarMarkup,
  noirTabFor,
} from "../dist/features/discovery/noir-chrome.js";
import { createPageSender } from "../dist/features/discovery/router.js";
import {
  siteHeaderMarkup,
  siteLogoImage,
  siteNavMarkup,
  siteTabBarMarkup,
} from "../dist/features/discovery/site-header-web.js";
import {
  renderInvalidRequest,
  renderNotFound,
} from "../dist/features/discovery/web.js";
import { createLogger } from "../dist/platform/logger.js";

const publicFile = (name) => new URL(`../public/${name}`, import.meta.url);
const noirCss = readFileSync(publicFile("noir.css"), "utf8");
const chromeCss = readFileSync(publicFile("noir-chrome.css"), "utf8");
// Every Noir stylesheet in public/, so a new one is checked without a change
// here.
const noirSheets = readdirSync(publicFile(""))
  .filter((name) => /^noir(-[a-z]+)?\.css$/.test(name))
  .sort();
// The links a page at a path takes: the shared stylesheets, then its part's.
const noirLinks = (path) =>
  noirStylesheets(path)
    .map((name) => `<link rel="stylesheet" href="${asset(name)}">`)
    .join("");
const headlinePreload =
  '<link rel="preload" href="/assets/landing/fonts/headline.woff2" as="font" type="font/woff2" crossorigin>';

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
const profile = {
  id: "22222222-2222-4222-8222-222222222222",
  handle: "alex-public",
  displayName: "Alex Public",
  bio: "Public speaker",
  isDemo: false,
  avatarId: "yap-owl",
};
const debate = {
  id: "33333333-3333-4333-8333-333333333333",
  slug: "public-debate",
  proposition: "Should we debate this?",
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
  speakerA: {
    handle: profile.handle,
    displayName: profile.displayName,
    avatarId: profile.avatarId,
  },
  speakerB: null,
  sponsor: null,
};
const listed = (items) => ({
  items,
  pagination: { limit: 12, offset: 0, hasMore: false },
});
const discovery = {
  listTopics: async () => listed([topic]),
  getTopic: async (slug) => (slug === topic.slug ? topic : null),
  getProfile: async (handle) => (handle === profile.handle ? profile : null),
  listDebates: async () => listed([debate]),
  getDebate: async (slug) => (slug === debate.slug ? debate : null),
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

// Every page the page sender serves, the styled not-found page included,
// with the tab and the header section today's chrome marks on it and the
// destination Noir's chrome marks.
const chrome = [
  ["/", null, null, null],
  ["/home", "home", null, "home"],
  ["/live", "live", "live", "live"],
  ["/debates", "explore", "explore", null],
  ["/topics", "explore", "explore", null],
  ["/queue", "queue", "queue", "pit"],
  [`/topics/${topic.slug}`, "explore", "explore", null],
  [`/debates/${debate.slug}`, "explore", "explore", null],
  [`/people/${profile.handle}`, "explore", "explore", null],
  ["/coins", null, null, "stash"],
  ["/match", "create", "create", "plus"],
  ["/about", null, null, null],
  ["/privacy", null, null, null],
  ["/terms", null, null, null],
  ["/cookies", null, null, null],
  ["/account", null, null, "me"],
  ["/no-such-page", null, null, null],
];
const pages = chrome.map(([path]) => path);
// Pages whose body a later pull request lays out anew under Noir, one path a
// line. Their body is no longer today's, so that part's own tests cover it
// (tests/noir-<part>.test.js); every other page must still undo to today's.
const relaid = new Set([
  // The landing (tests/noir-pages.test.js).
  "/",
  // Home's search entry (tests/noir-home.test.js).
  "/home",
]);

// Home embeds the time it was rendered, so two renders are compared at one
// instant.
const sameInstant = (context) =>
  context.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-10-01T12:00:00Z"),
  });

describe("the Noir switch", () => {
  it("serves every page unchanged while it is off", async (context) => {
    sameInstant(context);
    const off = appWith({ noirUi: false });
    const unset = appWith({});
    for (const path of pages) {
      const page = await request(off).get(path).set("Accept", "text/html");
      assert.match(page.text, /^<!doctype html><html lang="en"/, path);
      assert.doesNotMatch(page.text, /noir/i, `${path} mentions Noir`);
      const same = await request(unset).get(path).set("Accept", "text/html");
      assert.equal(page.status, same.status, path);
      assert.equal(page.text, same.text, path);
    }
  });

  it("changes only the page's mark, head and chrome while it is on", async (context) => {
    sameInstant(context);
    const off = appWith({});
    const on = appWith({ noirUi: true });
    for (const [path, tab, section, destination] of chrome) {
      const before = await request(off).get(path).set("Accept", "text/html");
      const after = await request(on).get(path).set("Accept", "text/html");
      assert.equal(after.status, before.status, path);
      assert.match(after.text, /^<!doctype html><html lang="en" data-noir/);
      const links = noirLinks(path.split("?")[0]);
      assert.ok(after.text.includes(`${links}</head>`), `${path}: link`);
      assert.ok(
        after.text.includes(
          `<meta name="theme-color" content="${NOIR_GROUND}">`,
        ),
        `${path}: theme colour`,
      );
      assert.ok(!after.text.includes("headline.woff2"), `${path}: preload`);
      // Undoing the head's four edits and the chrome's three swaps gives
      // back the page as served today. The tabs go back to the end of the
      // page from their place after the header.
      const oldTabs = siteTabBarMarkup(tab).toString();
      const hadTabs = before.text.includes(oldTabs);
      const noirTabs = `</header>${noirTabBarMarkup(destination)}`;
      assert.equal(after.text.includes(noirTabs), hadTabs, `${path}: tabs`);
      if (relaid.has(path)) continue;
      const undone = after.text
        .replace('<html lang="en" data-noir', '<html lang="en"')
        .replace(`${links}</head>`, "</head>")
        .replace(
          `<meta name="theme-color" content="${NOIR_GROUND}">`,
          '<meta name="theme-color" content="#000000">',
        )
        .replace(noirLockup.toString(), siteLogoImage.toString())
        .replace(noirTabs, "</header>")
        .replace("</body>", hadTabs ? `${oldTabs}</body>` : "</body>")
        .replace(
          noirNavMarkup(destination).toString(),
          siteNavMarkup(section).toString(),
        );
      assert.equal(undone, before.text.replace(headlinePreload, ""), path);
    }
  });

  it("leaves a page alone, and marks it after the other page flags", () => {
    const sent = (sender, body) => {
      const response = {
        status() {
          return this;
        },
        type() {
          return this;
        },
        send(text) {
          this.body = text;
          return this;
        },
      };
      return sender(response, body).body;
    };
    const page = '<!doctype html><html lang="en"><head></head><body></body>';
    assert.equal(sent(createPageSender({}), page), page);
    assert.equal(sent(createPageSender({ noir: false }), page), page);
    assert.equal(
      sent(
        createPageSender({
          emailFirst: true,
          matchmakingEnabled: true,
          noir: true,
        }),
        page,
      ),
      `<!doctype html><html lang="en" data-matchmaking data-noir data-email-first><head>${noirLinks(null)}</head><body></body>`,
    );
    // Only the head's closing tag takes the link.
    assert.equal(
      noirPage("</head></head>"),
      `${noirLinks(null)}</head></head>`,
    );
  });

  it("links the shared stylesheets, then the one for the page's part", () => {
    const shared = ["noir.css", "noir-chrome.css", "noir-pit.css"];
    // The debate room takes the seam's sheet after its own (decision 4).
    assert.deepEqual(noirStylesheets("/debates/some-debate"), [
      ...shared,
      "noir-room.css",
      "noir-seam.css",
    ]);
    for (const [path, part] of [
      ["/home", "noir-home.css"],
      ["/live", "noir-home.css"],
      ["/debates", "noir-home.css"],
      ["/topics", "noir-home.css"],
      ["/topics/some-topic", "noir-home.css"],
      ["/coins", "noir-account.css"],
      ["/account", "noir-account.css"],
      ["/people/some-handle", "noir-account.css"],
      ["/queue", "noir-pages.css"],
      ["/match", "noir-pages.css"],
      ["/", "noir-pages.css"],
      ["/about", "noir-pages.css"],
      ["/terms", "noir-pages.css"],
      ["/debates/some-debate/more", "noir-pages.css"],
      [null, "noir-pages.css"],
    ])
      assert.deepEqual(noirStylesheets(path), [...shared, part], `${path}`);
    // The error pages take theirs whatever page they point back to.
    for (const page of [
      renderNotFound("https://arena.example"),
      renderInvalidRequest("https://arena.example"),
    ]) {
      const served = noirPage(page.toString());
      assert.match(served, /noir-pages\.css/);
      assert.doesNotMatch(served, /noir-home\.css/);
    }
    // Every stylesheet a page can take exists, and none is left unlinked.
    assert.deepEqual(noirSheets, [
      "noir-account.css",
      "noir-chrome.css",
      "noir-home.css",
      "noir-pages.css",
      "noir-pit.css",
      "noir-room.css",
      "noir-seam.css",
      "noir.css",
    ]);
  });

  it("serves the stylesheets and the fonts from the app", async () => {
    const app = appWith({ noirUi: true });
    for (const name of noirSheets) {
      const sheet = await request(app).get(`/assets/${name}`);
      assert.equal(sheet.status, 200, name);
      assert.match(sheet.headers["content-type"], /text\/css/, name);
    }
    const fonts = [...noirCss.matchAll(/url\("(noir\/fonts\/[^"]+)"\)/g)].map(
      ([, file]) => file,
    );
    assert.equal(fonts.length, 5);
    for (const file of fonts) {
      const font = await request(app).get(`/assets/${file}`);
      assert.equal(font.status, 200, file);
      assert.match(font.headers["content-type"], /font\/woff2/, file);
    }
  });
});

describe("the Noir chrome", () => {
  const header = siteHeaderMarkup("queue", { title: "Queue" }).toString();
  const page = (tab) =>
    `<head><link rel="canonical" href="https://arena.example/queue?side=a&amp;x=1"></head>${header}${siteTabBarMarkup(tab)}`;

  it("draws the lockup in place of the logo, named as the logo is", () => {
    const lockup = noirLockup.toString();
    assert.equal(lockup.match(/<svg /g).length, 2);
    assert.equal(lockup.match(/<svg [^>]*aria-hidden="true"/g).length, 2);
    // The wordmark is a drawing: no live text, and no font to wait for.
    assert.doesNotMatch(lockup, /<text|font-family/);
    assert.match(lockup, /<span class="sr-only">YAP Arena home<\/span>$/);
    const swapped = noirChrome(page("queue"));
    assert.ok(
      swapped.includes(`<a class="site-logo" href="/home">${lockup}</a>`),
    );
    assert.doesNotMatch(swapped, /yaparena-logo\.png/);
  });

  it("offers Home, Live, Call out, Pit, Stash and Me at today's addresses", () => {
    const tabs = noirTabBarMarkup("pit").toString();
    assert.match(
      tabs,
      /^<nav class="site-tabbar" aria-label="Main navigation">/,
    );
    assert.deepEqual(
      [...tabs.matchAll(/<a class="noir-tab-(\w+)" href="([^"]+)"/g)].map(
        ([, key, href]) => [key, href],
      ),
      [
        ["home", "/home"],
        ["live", "/live"],
        ["plus", "/match"],
        ["pit", "/queue"],
        ["stash", "/coins"],
        ["me", "/account"],
      ],
    );
    assert.deepEqual(
      [...tabs.matchAll(/<span>([A-Z][a-z ]+)<\/span>/g)].map(
        ([, name]) => name,
      ),
      ["Home", "Live", "Call out", "Pit", "Stash", "Me"],
    );
    // Call out is an icon on phones, so the link carries its name.
    assert.match(
      tabs,
      /<a class="noir-tab-plus" href="\/match" aria-label="Call out: start a new question">/,
    );
    assert.equal(tabs.match(/aria-current="page"/g).length, 1);
    assert.match(
      tabs,
      /<a class="noir-tab-pit" href="\/queue" aria-current="page">/,
    );
    assert.doesNotMatch(noirTabBarMarkup().toString(), /aria-current/);
    // Icons are decoration: each tab is named by its text.
    assert.equal(
      tabs.match(/<svg /g).length,
      tabs.match(
        /<svg class="noir-icon" viewBox="0 0 24 24" aria-hidden="true">/g,
      ).length,
    );
  });

  it("marks the destination a page belongs to", () => {
    assert.deepEqual(
      ["/home", "/live", "/match", "/queue", "/coins", "/account"].map(
        noirTabFor,
      ),
      ["home", "live", "plus", "pit", "stash", "me"],
    );
    for (const path of [
      "/",
      "/debates",
      "/topics/x",
      "/people/x",
      "/about",
      null,
    ])
      assert.equal(noirTabFor(path), null, String(path));
  });

  it("swaps the tabs and the header's navigation, whatever they marked", () => {
    for (const tab of [null, "home", "live", "queue", "explore", "create"]) {
      const swapped = noirChrome(page(tab));
      // The tabs follow the header, ahead of the page's content.
      assert.ok(swapped.includes(`</header>${noirTabBarMarkup("pit")}`), tab);
      assert.ok(swapped.endsWith("</nav>"), tab);
      assert.ok(swapped.includes(noirNavMarkup("pit").toString()), tab);
      assert.equal(swapped.match(/<nav /g).length, 2, tab);
      assert.doesNotMatch(swapped, />(Queue|Explore|Create)</, tab);
    }
    // Everything else in the header is as rendered: the scripts' hooks stay.
    const hooks = (text) => text.match(/ data-[a-z-]+/g);
    assert.deepEqual(hooks(noirChrome(page("queue"))), hooks(page("queue")));
  });

  it("leaves a page without that chrome alone", () => {
    const bare =
      '<head><link rel="canonical" href="/"></head><body><main></main></body>';
    assert.equal(noirChrome(bare), bare);
    assert.equal(noirChrome("<p>$& $1</p>"), "<p>$& $1</p>");
  });

  it("keeps the tabs at least as tall as today's and the bar's menus on screen", () => {
    const css = chromeCss.replace(/\s+/g, " ");
    // Phones: 60 px tabs (56 px today). The rail: never under 44 px.
    assert.match(
      css,
      /html\[data-noir\] \.site-tabbar a \{ min-height: 60px; \}/,
    );
    assert.match(
      css,
      /html\[data-noir\] \.site-tabbar a \{ flex: 1; min-height: 44px; \}/,
    );
    // The frosted plate is a layer of its own: a filter on the bar itself
    // would trap the account drawer and the menus inside it.
    assert.match(
      css,
      /html\[data-noir\] \.site-header::before \{[^}]*backdrop-filter: blur\(20px\);/,
    );
    assert.doesNotMatch(
      css,
      /html\[data-noir\] \.site-header \{[^}]*backdrop-filter/,
    );
    // The drawer's slide is skipped under reduced motion.
    assert.match(
      css,
      /@media \(max-width: 599px\) and \(prefers-reduced-motion: no-preference\) \{ html\[data-noir\] \.header-user-menu > \.header-user-popover \{ animation-name: noir-drawer; \} \}/,
    );
  });
});

describe("the Noir stylesheets", () => {
  // Top-level rules, with the rules inside @media blocks; comments removed.
  function selectors(css) {
    const found = [];
    const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
    let depth = 0;
    let start = 0;
    let media = false;
    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (character === "{") {
        const prelude = text.slice(start, index).trim();
        if (depth === 0 && prelude.startsWith("@media")) media = true;
        else if (depth === (media ? 1 : 0)) found.push(prelude);
        depth++;
        start = index + 1;
      } else if (character === "}") {
        depth--;
        if (depth === 0) media = false;
        start = index + 1;
      } else if (character === ";" && depth > 0) start = index + 1;
    }
    return found;
  }

  // A selector list's selectors: its commas outside any brackets.
  function listed(rule) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < rule.length; index++) {
      if (rule[index] === "(") depth++;
      else if (rule[index] === ")") depth--;
      else if (rule[index] === "," && depth === 0) {
        parts.push(rule.slice(start, index));
        start = index + 1;
      }
    }
    return [...parts, rule.slice(start)].map((part) => part.trim());
  }

  it("scopes every rule to html[data-noir]", () => {
    assert.ok(selectors(noirCss).length > 30);
    assert.ok(selectors(chromeCss).length > 30);
    for (const name of noirSheets) {
      const rules = selectors(readFileSync(publicFile(name), "utf8"));
      for (const rule of rules) {
        // Fonts and keyframes are named for Noir; neither styles anything
        // until a scoped rule uses it.
        if (rule === "@font-face" || /^@keyframes noir-[a-z-]+$/.test(rule))
          continue;
        assert.doesNotMatch(rule, /^@/, `${name}: at-rule ${rule}`);
        // A selector list would let its second selector escape the scope.
        for (const selector of listed(rule))
          assert.match(
            selector,
            /^(html\[data-noir\]|:where\(html\[data-noir\]\))(\s|:|$)/,
            `${name}: unscoped rule ${rule}`,
          );
      }
    }
  });

  it("ships each font file with its licence", () => {
    const families = new Map([
      ["IBM Plex Sans", "OFL-ibm-plex-sans.txt"],
      ["Chakra Petch", "OFL-chakra-petch.txt"],
      ["Share Tech Mono", "OFL-share-tech-mono.txt"],
    ]);
    const faces = [...noirCss.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(
      ([, body]) => ({
        family: /font-family:\s*"([^"]+)"/.exec(body)[1],
        file: /url\("([^"]+)"\)/.exec(body)[1],
      }),
    );
    assert.deepEqual(
      [...new Set(faces.map((face) => face.family))].sort(),
      [...families.keys()].sort(),
    );
    for (const { family, file } of faces) {
      assert.ok(existsSync(publicFile(file)), `${file} is missing`);
      const licence = readFileSync(
        publicFile(`noir/fonts/${families.get(family)}`),
        "utf8",
      );
      assert.match(licence, /SIL OPEN FONT LICENSE Version 1\.1/, family);
    }
  });

  it("keeps touch targets and the reading order the current look has", () => {
    // Small buttons and chips stay 44 px high on touch screens.
    assert.match(
      noirCss.replace(/\s+/g, " "),
      /@media \(pointer: coarse\) \{ :where\(html\[data-noir\]\) :is\(\.btn-sm, \.chip\) \{ min-height: 44px; \} \}/,
    );
    // The inscribed capitals are hidden only beside their real spelling.
    assert.match(noirCss, /\.sr-only \+ \.ins \{\s*display: none;/);
    assert.match(noirCss, /\.sr-only:has\(\+ \.ins\) \{\s*position: static;/);
  });
});
