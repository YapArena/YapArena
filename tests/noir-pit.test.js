// The Pit under the Noir identity (Decision 0019, public/noir-pit.css): the
// queue page, Create, the challenge dialog and the queue overlay. The
// stylesheet is linked on every page and much of what it styles is built by
// script at run time, so these checks read the sources: a rule may name only
// classes those sources write, must name one of the Pit's own, and may not
// show what a page hides.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const file = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = file("public/noir-pit.css").replace(/\/\*[\s\S]*?\*\//g, "");
const overlay = file("frontend/queue-overlay.ts");
const overlayLogic = file("frontend/queue-overlay-logic.ts");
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
  /^(queue-(page|page-note|list|row|row-[a-z]+|request|create|create-[a-z]+|similar|banner|overlay)|qo-[a-z-]+|match-(page|tab|panel-title|card-title|switch|switch-options|dialog|dialog-[a-z]+|countdown)|live-opinions(-[a-z]+)?)$/;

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
    // an element a display are for two the scripts never hide.
    const shown = [];
    for (const [list, body] of all) {
      assert.ok(!/\[hidden/.test(list), list);
      assert.ok(!/visibility:|content-visibility:/.test(body), list);
      const display = /(?:^|;)\s*display:\s*([a-z-]+)/.exec(body);
      if (display && display[1] !== "none") shown.push(list);
    }
    assert.deepEqual(shown, [
      "html[data-noir] .match-dialog-actions",
      "html[data-noir] .qo-head",
    ]);
    assert.ok(!/\bhead\.hidden\b/.test(overlay));
    assert.ok(!/\bactions\.hidden\b/.test(matchmaking));
  });

  it("shows the real spelling only where the overlay writes one", () => {
    // noir-pit.css hides the capitals written with V for U and shows their
    // spoken twin; that holds only while each of the three has one.
    assert.match(overlay, /element\("span", "sr-only", text\)/);
    assert.match(overlay, /sideLine\.append\(sideSpoken, sideShown\)/);
    assert.match(overlay, /head\.append\(headSpoken, track\)/);
    assert.match(overlay, /who\.append\(whoSpoken, whoShown\)/);
    assert.ok(
      selectors.includes(
        'html[data-noir] .queue-overlay :is(.qo-topic-side, .qo-head, .qo-who) > [aria-hidden="true"]',
      ),
    );
    assert.ok(
      selectors.includes(
        "html[data-noir] .queue-overlay :is(.qo-topic-side, .qo-head, .qo-who) > .sr-only",
      ),
    );
    // The label under the waiting time has no twin; the stylesheet writes it.
    assert.match(overlayLogic, /label: inscribe\("in queue"\)/);
    assert.match(
      css,
      /html\[data-noir\] \.queue-overlay\.is-waiting \.qo-hole-label::after \{\s*content: "in queue";/,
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
          /queue-request|queue-create-choice|queue-create-error|\.queue-overlay$/,
          list,
        );
      }
      assert.ok(!/--noir-mic|#ff8a/i.test(body), list);
    }
  });
});
