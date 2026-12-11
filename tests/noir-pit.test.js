// The Pit under the Noir identity (Decision 0019, public/noir-pit.css): the
// queue page, Create, the challenge dialog and the queue overlay. The
// stylesheet is linked on every page and much of what it styles is built by
// script at run time, so these checks read the sources: a rule may name only
// classes those sources write, must name one of the Pit's own, and may not
// show what a page hides.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  HEADLINES,
  headlines,
  holeView,
  lambdaParts,
  quoteAuthor,
  topicSide,
} from "../public/queue-overlay-logic.js";
import { inscribe } from "../dist/features/discovery/inscribe.js";
import {
  argueLabel,
  sideButtonView,
  waitingCardView,
} from "../public/queue-page-model.js";
import { renderQueue } from "../dist/features/discovery/web.js";
import { list, topic } from "./page-fixtures.js";

const file = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = file("public/noir-pit.css").replace(/\/\*[\s\S]*?\*\//g, "");
const overlay = file("frontend/queue-overlay.ts");
const matchmaking = file("frontend/matchmaking.ts");
// Where each class the stylesheet names is written: the scripts that build
// the Pit's pieces at run time, and the functions that render its pages.
const sources = [
  overlay,
  matchmaking,
  file("frontend/queue-page.ts"),
  file("frontend/matching.ts"),
  file("src/features/discovery/web.ts"),
  file("src/features/discovery/debate-web.ts"),
  file("src/features/discovery/kit-web.ts"),
];

// The stylesheet's rules as [selector list, declarations, inside @media
// prelude or ""], with @keyframes left out.
function rules(text) {
  const found = [];
  let depth = 0;
  let start = 0;
  let media = "";
  let skip = false;
  let prelude = "";
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === "{") {
      const before = text.slice(start, index).trim();
      if (depth === 0 && before.startsWith("@media")) media = before;
      else if (depth === 0 && before.startsWith("@")) skip = true;
      else if (!skip) prelude = before;
      depth++;
      start = index + 1;
    } else if (character === "}") {
      if (!skip && prelude && depth === (media ? 2 : 1))
        found.push([prelude, text.slice(start, index).trim(), media]);
      prelude = "";
      depth--;
      if (depth === 0) {
        media = "";
        skip = false;
      }
      start = index + 1;
    }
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
  return [...parts, rule.slice(start)].map((part) =>
    part.trim().replace(/\s+/g, " "),
  );
}

const classesIn = (selector) =>
  [...selector.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]);
const written = (name) =>
  sources.some((source) =>
    new RegExp(`(?<![a-z0-9-])${name}(?![a-z0-9-])`).test(source),
  );
// The Pit's own classes. Anything else in a selector (a kit button, a form,
// a page head) only narrows a rule that already names one of these.
const own =
  /^(queue-(page|page-note|list|row|row-[a-z]+|request|create|create-[a-z]+|similar|banner|overlay|wait|wait-[a-z]+|card|head|title|help|sides|side|button)|qo-[a-z-]+|match-(page|tab|panel-title|card-title|switch|switch-options|dialog|dialog-[a-z]+|countdown)|live-opinions(-[a-z]+)?)$/;

const all = rules(css);
const selectors = all.flatMap(([list]) => listed(list));

describe("the Pit's Noir stylesheet", () => {
  it("reads as rules", () => {
    assert.ok(all.length > 80);
    assert.ok(selectors.length >= all.length);
  });

  it("names one of the Pit's own classes in every selector", () => {
    for (const selector of selectors) {
      assert.ok(
        classesIn(selector).some((name) => own.test(name)),
        `${selector} would restyle other parts of the site`,
      );
    }
  });

  it("names only classes a Pit script or page still writes", () => {
    const names = new Set(selectors.flatMap(classesIn));
    assert.ok(names.size > 60);
    for (const name of names) {
      assert.ok(written(name), `.${name} is in no Pit script or page`);
    }
  });

  it("styles the overlay and the challenge dialog by classes their scripts write", () => {
    const names = new Set(selectors.flatMap(classesIn));
    for (const name of names) {
      if (/^(qo-|is-)/.test(name) || name === "lit") {
        assert.match(overlay, new RegExp(`(?<![a-z0-9-])${name}(?![a-z0-9-])`));
      }
      if (/^match-(dialog|countdown)/.test(name)) {
        assert.match(
          matchmaking,
          new RegExp(`(?<![a-z0-9-])${name}(?![a-z0-9-])`),
        );
      }
    }
    // The attributes the side keys are told apart by.
    for (const attribute of ["data-request-side", "data-queue-row-waiting"]) {
      assert.ok(css.includes(`[${attribute}`), attribute);
      assert.ok(
        sources.some((source) => source.includes(attribute)),
        attribute,
      );
    }
  });

  it("shows nothing a page hides", () => {
    // No rule selects on the hidden attribute, and the only rules that give
    // an element a display are for ones the scripts never hide.
    const shown = [];
    for (const [list, body] of all) {
      assert.ok(!/\[hidden/.test(list), list);
      assert.ok(!/visibility:|content-visibility:/.test(body), list);
      const display = /(?:^|;)\s*display:\s*([a-z-]+)/.exec(body);
      if (display && display[1] !== "none") shown.push(list);
    }
    assert.deepEqual(shown, [
      "html[data-noir] .queue-wait-row",
      "html[data-noir] .queue-wait-keys",
      "html[data-noir] .match-dialog-actions",
      "html[data-noir] .qo-la",
    ]);
    assert.ok(!/\bhead\.hidden\b/.test(overlay));
    assert.ok(!/\bactions\.hidden\b/.test(matchmaking));
  });

  it("writes the real spelling and the turned V only under Noir", () => {
    // Off, every word is inscribed for the Dydema face, as today.
    assert.deepEqual(headlines(false), HEADLINES);
    assert.equal(topicSide("Yes").shown, inscribe("you argue"));
    assert.equal(quoteAuthor("Ada Lovelace"), inscribe("ada lovelace"));
    const ticket = { queuedAt: new Date(0).toISOString() };
    assert.equal(
      holeView("waiting", { ticket }, 5000).label,
      inscribe("in queue"),
    );
    // On, the same words keep their spelling; what screen readers hear is
    // the same either way.
    assert.deepEqual(
      headlines(true).map(({ spoken }) => spoken),
      HEADLINES.map(({ spoken }) => spoken),
    );
    assert.deepEqual(headlines(true)[0].lines, ["finding", "other humans"]);
    assert.deepEqual(topicSide("Yes", true), {
      shown: "you argue",
      side: "yes",
      spoken: "You argue Yes on the topic",
    });
    assert.equal(quoteAuthor("Ada Lovelace", true), "ada lovelace");
    assert.equal(holeView("waiting", { ticket }, 5000, true).label, "in queue");
    // Each a of a headline line is its own piece, drawn as a turned V.
    assert.deepEqual(lambdaParts("the arena"), [
      { text: "the ", la: false },
      { text: "a", la: true },
      { text: "ren", la: false },
      { text: "a", la: true },
    ]);
    // The overlay asks the page, and the ember burns in Noir's red there.
    assert.match(
      overlay,
      /const noir = document\.documentElement\.hasAttribute\("data-noir"\)/,
    );
    assert.match(overlay, /getPropertyValue\("--noir-no"\)/);
    assert.match(overlay, /element\("span", "qo-la", "v"\)/);
    // Nothing in the stylesheet swaps the spelling any more.
    assert.doesNotMatch(css, /sr-only|content: "in queue"/);
  });

  it("words the Pit's keys and shows the waiting card only under Noir", () => {
    const keyText = (page, side, label) =>
      new RegExp(
        `data-request-side="${side}" data-side-label="${label}">([^<]*)</button>`,
      ).exec(page)?.[1];
    const off = renderQueue("https://arena.example", list([topic]), true);
    const on = renderQueue(
      "https://arena.example",
      list([topic]),
      true,
      null,
      true,
    );
    // Off, the key carries the side's own words, as today; on, the
    // prototype's, and the side's words stay the key's data.
    assert.equal(keyText(off, "A", topic.sideALabel), topic.sideALabel);
    assert.equal(
      keyText(on, "B", topic.sideBLabel),
      argueLabel(topic.sideBLabel),
    );
    assert.equal(argueLabel("Yes"), "Argue Yes");
    assert.equal(on.replace(/>Argue /g, ">"), off);
    // The script redraws the same words, and your side still reads Leave
    // queue.
    assert.match(
      file("frontend/queue-page.ts"),
      /const shownLabel = \(label: string\) => \(noir \? argueLabel\(label\) : label\)/,
    );
    const ticket = (status) => ({
      serverNow: "2026-11-06T12:00:00.000Z",
      ticket: {
        id: "t1",
        topicSlug: topic.slug,
        topicTitle: "Should cities ban cars?",
        side: "A",
        sideLabel: "Yes",
        status,
        closedReason: null,
        queuedAt: "2026-11-06T11:59:00.000Z",
      },
      offer: null,
      debate: null,
      challenge: null,
      upcoming: null,
    });
    assert.equal(
      sideButtonView(ticket("searching"), topic.slug, "A", argueLabel("Yes"))
        .text,
      "Leave queue",
    );
    // The card: only while the ticket waits for a match.
    assert.deepEqual(waitingCardView(ticket("searching"), "No"), {
      title: "Looking for someone to argue No",
      meta: "Should cities ban cars? · you: Yes",
    });
    assert.equal(
      waitingCardView(ticket("searching"), null).title,
      "Looking for someone on the other side",
    );
    assert.equal(waitingCardView(ticket("matched"), "No"), null);
    assert.equal(waitingCardView(null, "No"), null);
    // Its keys ask frontend/matchmaking.ts for the pill's own actions, and
    // the page builds it only under Noir.
    const page = file("frontend/queue-page.ts");
    assert.match(page, /const waitCard = noir \? createWaitCard\(\) : null;/);
    assert.match(page, /new Event\("yap:queue-open"\)/);
    assert.match(page, /new Event\("yap:queue-leave"\)/);
    assert.match(
      matchmaking,
      /addEventListener\("yap:queue-open", \(\) => \{\s*if \(ticketPhase\(state\) === "waiting" && state\?\.ticket\) reopen\(\);/,
    );
    assert.match(
      matchmaking,
      /addEventListener\("yap:queue-leave", \(\) => \{\s*if \(isQueued\(state\)\) void leave\(\);/,
    );
  });

  it("keeps the focus ring and moves nothing under reduced motion", () => {
    for (const [list, body, media] of all) {
      assert.ok(!/outline:\s*(none|0)\b/.test(body), list);
      if (/animation|transition/.test(body)) {
        assert.match(media, /prefers-reduced-motion: no-preference/, list);
      }
    }
    // The overlay's own ring, which this stylesheet leaves alone.
    assert.match(
      file("public/site.css"),
      /\.queue-overlay :focus-visible \{\s*outline: 2px solid/,
    );
  });

  it("keeps green and red for the sides, an acceptance and a warning", () => {
    for (const [list, body] of all) {
      if (/--noir-yes|--noir-no/.test(body)) {
        assert.match(
          list,
          /queue-request|queue-button|queue-create-choice|queue-create-error|\.queue-overlay$/,
          list,
        );
      }
      assert.ok(!/--noir-mic|#ff8a/i.test(body), list);
    }
  });
});
