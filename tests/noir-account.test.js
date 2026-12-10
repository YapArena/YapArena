// Noir's Stash, Me and Yapper (Decision 0019, pull request 9): one stylesheet
// and no markup. These are the coin and sign-in screens, so the tests hold the
// stylesheet to what the pages already serve: it styles only what exists,
// un-hides nothing, keeps keys at least 44 px high on phones and keeps green,
// red and orange for yes, no and the mic.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { asset } from "../dist/features/discovery/assets.js";
import { createLogger } from "../dist/platform/logger.js";

const file = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = file("public/noir-account.css").replace(/\/\*[\s\S]*?\*\//g, "");

const profile = {
  id: "22222222-2222-4222-8222-222222222222",
  handle: "alex-public",
  displayName: "Alex Public",
  bio: "Public speaker",
  isDemo: true,
  avatarId: "yap-owl",
};
const debate = (status) => ({
  id: "33333333-3333-4333-8333-333333333333",
  slug: `debate-${status}`,
  proposition: "Should we debate this?",
  status,
  rulesVersion: "preview-1",
  scheduledAt: new Date("2026-10-01T17:00:00Z"),
  liveStartedAt: null,
  liveEndedAt: null,
  isDemo: true,
  createdAt: new Date("2026-09-01T00:00:00Z"),
  topic: {
    slug: "public-topic",
    title: "Public topic",
    sideALabel: "For",
    sideBLabel: "Against",
  },
  speakerA: {
    handle: profile.handle,
    displayName: profile.displayName,
    avatarId: profile.avatarId,
  },
  speakerB: null,
  sponsor: null,
});
const appWith = (options, debates = [debate("live"), debate("replay")]) =>
  createApp({
    discovery: {
      getProfile: async (handle) =>
        handle === profile.handle ? profile : null,
      listDebates: async () => ({
        items: debates,
        pagination: { limit: 12, offset: 12, hasMore: true },
      }),
    },
    messages: { isReady: async () => {} },
    users: { create: async () => ({}), findByEmail: async () => null },
    sessions: {
      create: async () => ({}),
      findUserByTokenHash: async () => null,
      deleteByTokenHash: async () => false,
    },
    logger: createLogger({ enabled: false }),
    applicationOrigin: "https://arena.example",
    // The Debating card is rendered only while the live outline runs.
    outlines: { snapshot: async () => null },
    ...options,
  });
const paths = ["/coins", "/account", `/people/${profile.handle}`];
const page = async (app, path) =>
  (await request(app).get(path).set("Accept", "text/html")).text;
const main = (text) => /<main id="main">[\s\S]*<\/main>/.exec(text)[0];

// The stylesheet's rules: each selector list with its declarations, the
// rules inside @media blocks included.
function rules(text) {
  const found = [];
  let depth = 0;
  let start = 0;
  let media = false;
  let prelude = "";
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === "{") {
      const head = text.slice(start, index).trim();
      if (depth === 0 && head.startsWith("@media")) media = true;
      else prelude = head;
      depth++;
      start = index + 1;
    } else if (character === "}") {
      if (depth === (media ? 2 : 1))
        found.push({ selector: prelude, body: text.slice(start, index) });
      depth--;
      if (depth === 0) media = false;
      start = index + 1;
    }
  }
  return found;
}
const sheet = rules(css);
// The names a selector uses: classes, ids and data attributes.
const names = (selector) => [
  ...new Set(
    [...selector.matchAll(/[.#]([a-z][a-z0-9-]*)|\[(data-[a-z-]+)/g)].map(
      ([, name, attribute]) => name ?? attribute,
    ),
  ),
];

describe("Noir's Stash, Me and Yapper", () => {
  it("serves the three pages' content unchanged and links the stylesheet", async () => {
    const off = appWith({});
    const on = appWith({ noirUi: true });
    const link = `<link rel="stylesheet" href="${asset("noir-account.css")}">`;
    for (const path of paths) {
      const before = await page(off, path);
      const after = await page(on, path);
      assert.ok(!before.includes("noir-account.css"), `${path}: off`);
      assert.ok(after.includes(`${link}</head>`), `${path}: link`);
      // Every form, field, link, script and word inside the page is today's.
      assert.equal(main(after), main(before), path);
    }
  });

  it("styles only what the pages and their scripts already have", async () => {
    const on = appWith({ noirUi: true });
    const quiet = appWith({ noirUi: true }, []);
    const corpus = [
      ...(await Promise.all(paths.map((path) => page(on, path)))),
      await page(quiet, paths[2]),
      // The modules that render these pages, and the scripts that build the
      // rest of them in the browser.
      ...[
        "src/features/discovery/web.ts",
        "src/features/discovery/account-web.ts",
        "src/features/discovery/cards-web.ts",
        "frontend/account.ts",
        "frontend/account-balance.ts",
        "frontend/account-coins.ts",
        "frontend/avatar.ts",
        "frontend/site.ts",
      ].map(file),
    ].join("\n");
    assert.ok(sheet.length > 100);
    for (const { selector } of sheet)
      for (const name of names(selector))
        assert.ok(
          new RegExp(`(?<![a-z0-9-])${name}(?![a-z0-9-])`).test(corpus),
          `${name} is styled but not on the pages: ${selector}`,
        );
  });

  it("never un-hides what a page hides", async () => {
    const on = appWith({ noirUi: true });
    const sources = [
      ...(await Promise.all(paths.map((path) => page(on, path)))),
      file("frontend/account-coins.ts"),
    ].join("\n");
    // Whatever is served hidden, and what the scripts hide and show.
    const hideable = new Set([
      "signed-in",
      "coin-sandbox",
      "coin-big",
      "coin-stats",
      "account-balances",
      "coin-wallet-status",
      "coin-wallet-signed-out",
      "account-checking-signout",
      "view-profile",
      "profile-url",
      "settings-banner",
      "settings-badge",
      "settings-error",
      "settings-panel",
      "debater-settings",
      "dcard-still",
    ]);
    for (const [tag] of sources.matchAll(
      /<[a-z0-9]+\s[^<>]*\shidden[\s>][^<>]*/g,
    ))
      for (const [, id, classes, attribute] of tag.matchAll(
        /\sid="([^"]+)"|\sclass="([^"]+)"|\s(data-[a-z-]+)/g,
      ))
        for (const name of (id ?? classes ?? attribute).split(/\s+/))
          hideable.add(name);
    for (const expected of [
      "signed-out",
      "data-coin-transfers",
      "data-coin-manual",
      "coin-wallet-signed-out",
      "settings-panel",
    ])
      assert.ok(hideable.has(expected), expected);
    // The site's own rule keeps the attribute's meaning, and nothing here
    // can outrank it.
    assert.match(
      file("public/arena.css"),
      /\[hidden\] \{\s*display: none !important;/,
    );
    assert.doesNotMatch(css, /!important/);
    assert.doesNotMatch(css, /\[hidden\]/);
    let shown = 0;
    for (const { selector, body } of sheet) {
      const display = /(?:^|;)\s*display:\s*([a-z-]+)/.exec(body)?.[1];
      // Purchases, withdrawals and manual rounds are never addressed at all.
      assert.doesNotMatch(
        selector,
        /data-coin-(transfers|manual|funding|withdraw|participate|receipts|reports|balances)|data-a4|a4-/,
        selector,
      );
      assert.doesNotMatch(body, /visibility|content-visibility/, selector);
      if (!display || display === "none") continue;
      shown++;
      for (const name of names(selector))
        assert.ok(
          !hideable.has(name),
          `display: ${display} on ${selector} could show ${name}`,
        );
    }
    assert.ok(shown >= 4);
  });

  it("keeps keys, tabs and fields at least 44 px high on phones", () => {
    const text = css.replace(/\s+/g, " ");
    // The pages' own keys (claim, sign out, view profile, cookie settings,
    // download) and both sign-in keys.
    assert.match(
      text,
      /html\[data-noir\] :is\(\.account-page, \.coin-wallet\) \.button-secondary \{ --noir-fill: var\(--noir-solid\); --noir-edge: var\(--noir-ctrl\); min-height: 44px;/,
    );
    assert.match(
      text,
      /html\[data-noir\] \.auth-sign-in-actions \.btn \{ min-height: 48px; \}/,
    );
    // The settings chips and "Show more" on touch screens.
    assert.match(
      text,
      /@media \(max-width: 999px\) and \(pointer: coarse\) \{ html\[data-noir\] \.settings-tab \{ min-height: 44px; \} \}/,
    );
    assert.match(
      text,
      /@media \(pointer: coarse\) \{ html\[data-noir\] \.settings-list \.load-more \{ min-height: 44px;/,
    );
    // No rule takes a control under 44 px except the chips' own 36 px, which
    // the touch rule above raises.
    for (const { selector, body } of sheet) {
      const height = /min-height:\s*(\d+)px/.exec(body)?.[1];
      if (!height || /dcard-meta/.test(selector)) continue;
      assert.ok(
        Number(height) >= 44 || /\.settings-tab$/.test(selector),
        `${selector}: ${height}px`,
      );
    }
    // Today's field height (48 px) and follow key (44 px on touch) stand.
    assert.doesNotMatch(text, /settings-form[^{]*\{[^}]*(min-)?height/);
    assert.doesNotMatch(text, /follow-button[^{]*\{[^}]*(min-)?height/);
  });

  it("keeps green, red and orange for yes, no and the mic", () => {
    assert.doesNotMatch(css, /--noir-(yes|no|mic)|--answer-|--warning/);
    // Every colour written out is a white, a grey or black.
    for (const [colour] of css.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
      const [r, g, b] = [1, 3, 5].map((at) =>
        parseInt(
          colour.length === 4
            ? colour[(at + 1) / 2].repeat(2)
            : colour.slice(at, at + 2),
          16,
        ),
      );
      assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 8, colour);
    }
    for (const [, r, g, b] of css.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g))
      assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 8, `${r},${g},${b}`);
  });

  it("uses the app's thresholds, not the prototype's", () => {
    const queries = [...css.matchAll(/@media ([^{]+)\{/g)].map(([, query]) =>
      query.trim(),
    );
    assert.ok(queries.length >= 6);
    // 600 and 1200 px are the app's; 1000 px is where /account already turns
    // its tabs into a column (public/account-auth.css).
    for (const query of queries)
      assert.match(
        query,
        /^(\((max-width: (599|999|1199)px|min-width: (600|1000|1200)px|pointer: coarse)\)( and )?)+$/,
        query,
      );
  });
});
