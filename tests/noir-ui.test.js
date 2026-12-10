// The Noir identity's switch (Decision 0019): off, every page is served as
// before; on, a page changes only in the four ways noirPage() and the page
// sender make, and noir.css can restyle nothing outside html[data-noir].
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { asset } from "../dist/features/discovery/assets.js";
import { NOIR_GROUND, noirPage } from "../dist/features/discovery/noir.js";
import { createPageSender } from "../dist/features/discovery/router.js";
import { createLogger } from "../dist/platform/logger.js";

const publicFile = (name) => new URL(`../public/${name}`, import.meta.url);
const noirCss = readFileSync(publicFile("noir.css"), "utf8");
const noirLink = `<link rel="stylesheet" href="${asset("noir.css")}">`;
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

// Every page the page sender serves, the styled not-found page included.
const pages = [
  "/",
  "/home",
  "/live",
  "/debates",
  "/topics",
  "/queue",
  `/topics/${topic.slug}`,
  `/debates/${debate.slug}`,
  `/people/${profile.handle}`,
  "/coins",
  "/match",
  "/about",
  "/privacy",
  "/terms",
  "/cookies",
  "/account",
  "/no-such-page",
];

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

  it("changes only the page's mark and head while it is on", async (context) => {
    sameInstant(context);
    const off = appWith({});
    const on = appWith({ noirUi: true });
    for (const path of pages) {
      const before = await request(off).get(path).set("Accept", "text/html");
      const after = await request(on).get(path).set("Accept", "text/html");
      assert.equal(after.status, before.status, path);
      assert.match(after.text, /^<!doctype html><html lang="en" data-noir/);
      assert.ok(after.text.includes(`${noirLink}</head>`), `${path}: link`);
      assert.ok(
        after.text.includes(
          `<meta name="theme-color" content="${NOIR_GROUND}">`,
        ),
        `${path}: theme colour`,
      );
      assert.ok(!after.text.includes("headline.woff2"), `${path}: preload`);
      // Undoing those four edits gives back the page as served today.
      const undone = after.text
        .replace('<html lang="en" data-noir', '<html lang="en"')
        .replace(`${noirLink}</head>`, "</head>")
        .replace(
          `<meta name="theme-color" content="${NOIR_GROUND}">`,
          '<meta name="theme-color" content="#000000">',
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
      `<!doctype html><html lang="en" data-matchmaking data-noir data-email-first><head>${noirLink}</head><body></body>`,
    );
    // Only the head's closing tag takes the link.
    assert.equal(noirPage("</head></head>"), `${noirLink}</head></head>`);
  });

  it("serves the stylesheet and its fonts from the app", async () => {
    const app = appWith({ noirUi: true });
    const sheet = await request(app).get("/assets/noir.css");
    assert.equal(sheet.status, 200);
    assert.match(sheet.headers["content-type"], /text\/css/);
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

describe("noir.css", () => {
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

  it("scopes every rule to html[data-noir]", () => {
    const rules = selectors(noirCss);
    assert.ok(rules.length > 30, `only ${rules.length} rules found`);
    for (const rule of rules) {
      if (rule === "@font-face") continue;
      assert.doesNotMatch(rule, /^@/, `unexpected at-rule: ${rule}`);
      // A selector list would let its second selector escape the scope.
      for (const selector of rule.split(/,(?![^()]*\))/))
        assert.match(
          selector.trim(),
          /^(html\[data-noir\]|:where\(html\[data-noir\]\))(\s|$)/,
          `unscoped rule: ${rule}`,
        );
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
