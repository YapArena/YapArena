// Decision 0019, founder decision 4: the seam opens in the Noir debate room
// for the viewer who holds the mic. The page carries the asker's seat, their
// keys and the operator's cut only with Noir and the mic on; the styles live
// in public/noir-seam.css, every rule scoped to html[data-noir].
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { renderDebate } from "../dist/features/discovery/web.js";
import { createLogger } from "../dist/platform/logger.js";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("public/noir-seam.css").replace(/\/\*[\s\S]*?\*\//g, "");

const debate = (status) => ({
  id: "33333330-3333-4333-8333-333333333333",
  slug: "a-debate",
  proposition: "Should cities ban cars downtown?",
  status,
  rulesVersion: "test-1",
  scheduledAt: new Date("2026-10-01T11:00:00Z"),
  liveStartedAt: new Date("2026-10-01T11:00:00Z"),
  liveEndedAt: status === "live" ? null : new Date("2026-10-01T12:00:00Z"),
  isDemo: false,
  createdAt: new Date("2026-09-01T00:00:00Z"),
  topic: {
    slug: "cars",
    title: "Should cities ban cars downtown?",
    sideALabel: "Yes",
    sideBLabel: "No",
    category: "society",
  },
  speakerA: { handle: "alex", displayName: "Alex", avatarId: "yap-owl" },
  speakerB: { handle: "sam", displayName: "Sam", avatarId: "yap-frog" },
  sponsor: null,
  turnCount: 12,
  turnSeconds: 60,
});
// origin, debate, a4, activity, matchmaking, liveOutline, pushKey,
// endorsementBar, mic, duels, autoWatch, seam
const page = (status, mic, seam) =>
  renderDebate(
    "https://arena.example",
    debate(status),
    true,
    undefined,
    false,
    { state: null },
    undefined,
    true,
    mic,
    false,
    false,
    seam,
  ).toString();
const seamParts = /data-mic-seat|data-mic-media|cut-asker/;

describe("the seam's markup", () => {
  it("is absent, and the page unchanged, without Noir or the mic", () => {
    const today = renderDebate(
      "https://arena.example",
      debate("live"),
      true,
      undefined,
      false,
      { state: null },
      undefined,
      true,
      true,
      false,
      false,
    ).toString();
    assert.equal(page("live", true, false), today);
    assert.doesNotMatch(today, seamParts);
    assert.doesNotMatch(page("live", false, true), seamParts);
    assert.doesNotMatch(page("replay", true, true), seamParts);
  });

  it("holds a hidden seat, the asker's toggles and the operator's cut", () => {
    const live = page("live", true, true);
    assert.match(
      live,
      /<section class="mic-seat" data-mic-seat data-look="typed" aria-label="The asker" hidden>/,
    );
    assert.match(live, /data-mic-seat-picture/);
    // Toggle keys keep their names; pressed means on.
    assert.match(
      live,
      /<button type="button" class="mic-plain mic-media-key" data-mic-camera aria-pressed="false" disabled>Camera<\/button>/,
    );
    assert.match(
      live,
      /<button type="button" class="mic-plain mic-media-key" data-mic-mute aria-pressed="false" disabled>Mic<\/button>/,
    );
    assert.match(live, /data-mic-media-note role="status" aria-live="polite"/);
    assert.match(
      live,
      /<button type="button" data-media-action="cut-asker" hidden>Cut asker’s camera and voice<\/button>/,
    );
    // The ids and hooks the browser modules rely on stay.
    for (const hook of ["data-mic-band", "data-watch-stage", "data-arena"])
      assert.match(live, new RegExp(hook));
  });

  it("is served only with NOIR_UI_ENABLED and MIC_ENABLED both on", async () => {
    const discovery = {
      listTopics: async () => ({ items: [], pagination: {} }),
      getDebate: async () => debate("live"),
    };
    const mic = { read: async () => ({}) };
    const base = {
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
    };
    const served = async (options) =>
      (
        await request(createApp({ ...base, ...options })).get(
          "/debates/a-debate",
        )
      ).text;
    assert.match(await served({ noirUi: true, mic }), seamParts);
    assert.doesNotMatch(await served({ noirUi: false, mic }), seamParts);
    assert.doesNotMatch(await served({ noirUi: true }), seamParts);
  });
});

describe("the seam's styles", () => {
  // Every rule's selectors, outside keyframes.
  const keyframes = /@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g;
  const rules = css.replace(keyframes, "");
  // A selector list's commas, but not those inside :is() or :not().
  const split = (list) => {
    const parts = [""];
    let depth = 0;
    for (const char of list) {
      if (char === "(") depth++;
      if (char === ")") depth--;
      if (char === "," && depth === 0) parts.push("");
      else parts[parts.length - 1] += char;
    }
    return parts;
  };
  const selectors = [];
  for (const match of rules.matchAll(/([^{};]+)\{/g)) {
    const selector = match[1].trim();
    if (!selector.startsWith("@")) selectors.push(...split(selector));
  }

  it("scopes every rule to Noir", () => {
    assert.ok(selectors.length > 40);
    for (const selector of selectors)
      assert.match(selector.trim(), /^html\[data-noir\]/, selector);
  });

  it("styles only classes the debate page and its modules have", () => {
    const sources = [
      page("live", true, true),
      ...readdirSync(new URL("../frontend/", import.meta.url))
        .filter((name) => name.endsWith(".ts"))
        .map((name) => read(`frontend/${name}`)),
      read("public/arena.css"),
      read("public/mic.css"),
    ].join("\n");
    const known = new Set(
      [...sources.matchAll(/[a-z][a-z0-9-]+/g)].map(([word]) => word),
    );
    for (const [, name] of css.matchAll(/\.(-?[a-z][a-z0-9-]*)/g))
      assert.ok(
        known.has(name),
        `noir-seam.css styles .${name}, found nowhere`,
      );
  });

  it("keeps orange for the mic's own parts", () => {
    for (const rule of rules.split("}")) {
      if (!/var\(--noir-mic\)|255 138 31/.test(rule)) continue;
      const selector = rule.slice(0, rule.indexOf("{"));
      assert.match(selector, /mic/, `orange outside the mic: ${selector}`);
    }
  });

  it("opens in 0.7 s, closes in 0.6 s, and holds still under reduced motion", () => {
    assert.match(css, /noir-seam-columns 0\.7s/);
    assert.match(css, /noir-seam-columns 0\.6s var\(--seam-ease\) reverse/);
    assert.match(css, /noir-seam-rows 0\.7s/);
    assert.match(css, /noir-seam-rows 0\.6s var\(--seam-ease\) reverse/);
    assert.match(css, /minmax\(0, 38fr\) minmax\(0, 24fr\) minmax\(0, 38fr\)/);
    assert.match(css, /minmax\(0, 36fr\) minmax\(0, 28fr\) minmax\(0, 36fr\)/);
    assert.match(css, /aspect-ratio: 8 \/ 9;/);
    const still = css.slice(
      css.indexOf("@media (prefers-reduced-motion: reduce)"),
    );
    assert.match(still, /animation: none !important;/);
    assert.match(still, /\.mic-seat\b/);
  });
});
