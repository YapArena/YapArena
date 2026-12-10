// The Noir debate room (Decision 0019): public/noir-room.css restyles the
// debate page and its phone full screen without touching their markup or
// scripts, keeps orange for the mic, and never reaches the page LiveKit
// egress records.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { renderDebate } from "../dist/features/discovery/web.js";
import { createLogger } from "../dist/platform/logger.js";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("public/noir-room.css").replace(/\/\*[\s\S]*?\*\//g, "");

const debate = {
  id: "33333330-3333-4333-8333-333333333333",
  slug: "a-debate",
  proposition: "Should cities ban cars downtown?",
  status: "live",
  rulesVersion: "test-1",
  scheduledAt: new Date("2026-10-01T11:00:00Z"),
  liveStartedAt: new Date("2026-10-01T11:00:00Z"),
  liveEndedAt: null,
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
};

// Every class the stylesheet names, with the places that can carry it: the
// page's markup with every feature on, the modules that build parts of it at
// run time, and the stylesheets whose rules it restyles.
function classesIn(text) {
  return new Set(
    [...text.matchAll(/\.(-?[a-z][a-z0-9-]*)/g)].map(([, name]) => name),
  );
}

describe("the Noir debate room", () => {
  it("styles only classes the debate page has", () => {
    const page = renderDebate(
      "https://arena.example",
      debate,
      true,
      undefined,
      true,
      { state: null },
      "key",
      true,
      true,
      true,
      true,
    ).toString();
    const sources = [
      page,
      ...readdirSync(new URL("../frontend/", import.meta.url))
        .filter((name) => name.endsWith(".ts"))
        .map((name) => read(`frontend/${name}`)),
      read("public/arena.css"),
      read("public/mic.css"),
    ].join("\n");
    const known = new Set(
      [...sources.matchAll(/[a-z][a-z0-9-]+/g)].map(([word]) => word),
    );
    for (const name of classesIn(css))
      assert.ok(
        known.has(name),
        `noir-room.css styles .${name}, found nowhere`,
      );
  });

  it("keeps orange for the mic's own parts", () => {
    assert.doesNotMatch(css, /#ff8a1f/i);
    for (const rule of css.split("}")) {
      if (!rule.includes("var(--noir-mic)")) continue;
      const selector = rule.slice(0, rule.indexOf("{"));
      assert.match(selector, /mic/, `orange outside the mic: ${selector}`);
    }
  });

  it("blinks the live square only for viewers who allow motion", () => {
    const blink = css.indexOf("animation: noir-blink");
    assert.ok(blink > 0);
    const before = css.slice(0, blink);
    assert.ok(
      before.lastIndexOf("prefers-reduced-motion: no-preference") >
        before.lastIndexOf("}\n}"),
    );
  });

  it("leaves the recording page egress records as it is", async () => {
    const options = {
      messages: { list: async () => [] },
      sessions: {
        findUserByTokenHash: async () => null,
        deleteByTokenHash: async () => false,
      },
      logger: createLogger({ enabled: false }),
      applicationOrigin: "https://arena.example",
      mediaProvider: {
        publicUrl: "wss://trial.livekit.cloud",
        playbackOrigin: "https://storage.example",
      },
    };
    const off = await request(createApp(options)).get("/recording-template/");
    const on = await request(createApp({ ...options, noirUi: true })).get(
      "/recording-template/",
    );
    assert.equal(off.status, 200);
    assert.equal(on.text, off.text);
    assert.doesNotMatch(on.text, /noir|data-noir/);
    assert.equal(
      on.headers["content-security-policy"],
      off.headers["content-security-policy"],
    );
  });
});
