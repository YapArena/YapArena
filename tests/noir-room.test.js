// The Noir debate room (Decision 0019): public/noir-room.css restyles the
// debate page and its phone full screen without touching their markup,
// keeps orange for the mic, and never reaches the page LiveKit egress
// records. On a computer the room is the prototype's: frontend/
// debate-layout.ts arranges it, only with the switch on.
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

  describe("on a computer", () => {
    const query = "(min-width: 960px) and (min-height: 500px)";
    // The computer block of the stylesheet, up to its closing brace.
    const opening = css.indexOf(`@media ${query} {`);
    const room = (() => {
      let depth = 0;
      for (let index = css.indexOf("{", opening); ; index++) {
        if (css[index] === "{") depth++;
        else if (css[index] === "}" && --depth === 0)
          return css.slice(opening, index + 1);
      }
    })();
    const layout = read("frontend/debate-layout.ts");

    it("is the page's one-screen layout, read by the script from the same query", () => {
      assert.ok(opening > 0);
      assert.ok(
        layout.includes(`const noirRoom = matchMedia("${query}");`),
        "the script's query",
      );
      // The Call key and its popover are styled there and nowhere else.
      const elsewhere =
        css.slice(0, opening) + css.slice(opening + room.length);
      assert.doesNotMatch(elsewhere, /noir-call/);
      assert.match(room, /\.noir-call-pop\b/);
      // The stage fills the window: no page padding, the panel at 372 px.
      assert.match(room, /--rail: 372px;/);
      assert.match(room, /padding: 0;/);
    });

    it("takes a Noir branch only with the switch on", () => {
      assert.match(
        layout,
        /const noir = document\.documentElement\.hasAttribute\("data-noir"\);/,
      );
      assert.match(
        layout,
        /const noirStage = \(\) => noir && noirRoom\.matches;/,
      );
      // Chat sits in the panel, first, only in the prototype's room.
      assert.match(
        layout,
        /\(noirStage\(\) \|\| narrow\.matches \|\| !roomy\) && !watching/,
      );
      assert.match(layout, /if \(noir\) \{\s*arrange\(\);/);
      assert.match(layout, /const replayResults = noir\s*\?/);
      assert.match(layout, /if \(noir && topic\) \{/);
      assert.match(layout, /if \(noir && panel && surface\) \{/);
    });

    it("opens the page's own answer panel from a Call key that says what it does", () => {
      // A disclosure: a real button naming the popover it opens.
      assert.match(layout, /key\.setAttribute\("aria-expanded", "false"\);/);
      assert.match(
        layout,
        /key\.setAttribute\("aria-controls", "noir-call-pop"\);/,
      );
      assert.match(layout, /pop\.id = "noir-call-pop";/);
      // The same panel, moved in, and home again off a computer.
      assert.match(layout, /pop\.append\(panel\)/);
      assert.match(layout, /home\.parent\.insertBefore\(panel, home\.next\)/);
      // No key while the panel takes no answers.
      assert.match(layout, /attributeFilter: \["hidden", "data-closed"\]/);
      assert.match(
        layout,
        /const shown = \(\) => !panel\.hidden && !panel\.hasAttribute\("data-closed"\);/,
      );
      // Escape, before the enlarged video's own, and a click elsewhere close
      // it; the key gets the focus back.
      assert.match(layout, /event\.key !== "Escape"/);
      assert.match(layout, /event\.stopPropagation\(\);\s*close\(true\);/);
      assert.match(layout, /if \(refocus\) key\.focus\(\);/);
      assert.match(room, /\.noir-call\[hidden\]\s*\{\s*display: none;/);
    });

    it("moves nothing on the stage, and keeps green and red for the answers", () => {
      assert.doesNotMatch(room, /animation|transition/);
      for (const rule of room.split("}")) {
        if (!/var\(--noir-(yes|no)\)/.test(rule)) continue;
        const selector = rule.slice(0, rule.indexOf("{"));
        assert.match(
          selector,
          /data-side|data-stage-tag|data-active-side|endorsement|stake|ending/,
          `green or red outside the answers: ${selector}`,
        );
      }
    });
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
