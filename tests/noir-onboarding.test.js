import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { pickedText } from "../public/profile-setup.js";

const source = readFileSync(
  new URL("../frontend/profile-setup.ts", import.meta.url),
  "utf8",
);
const chrome = readFileSync(
  new URL("../public/noir-chrome.css", import.meta.url),
  "utf8",
);
const onboarding = chrome.slice(
  chrome.indexOf("/* ---- The onboarding after sign-in"),
);

// Decision 0019: the prototype's onboarding after sign-in, in the founder's
// order (2026-12-11): the profile with the tick, topic picks, the stash.
describe("the Noir onboarding", () => {
  it("counts the picks as the prototype does", () => {
    assert.equal(pickedText(0), "0 picked · 3 to go");
    assert.equal(pickedText(2), "2 picked · 1 to go");
    assert.equal(pickedText(3), "3 picked");
    assert.equal(pickedText(5), "5 picked");
  });

  it("only runs under Noir, and keeps today's pop-up otherwise", () => {
    assert.match(
      source,
      /const noir = document\.documentElement\.hasAttribute\("data-noir"\)/,
    );
    // Off, the guide switch still decides the last screen, as today.
    assert.match(
      source,
      /!noir && document\.documentElement\.hasAttribute\("data-first-run-welcome"\)/,
    );
    assert.match(source, /template\(guide, noir\)/);
  });

  it("asks for the age and terms tick before any profile is claimed", () => {
    // The Noir profile step carries the tick and the claim key together, and
    // the submit refuses without the tick.
    assert.match(
      source,
      /step === "details" && noir\) \{\s*if \(!detailsReady\(\)\) return;\s*if \(!terms\.checked\) \{/,
    );
    assert.match(source, /acceptTerms: terms\.checked/);
  });

  it("turns picks into topic follows through the existing endpoints", () => {
    assert.match(source, /\/api\/public\/topics\?category=/);
    assert.match(source, /\/api\/me\/follows\/topics\//);
    assert.match(source, /method: "PUT"/);
  });

  it("styles only under Noir", () => {
    assert.ok(onboarding.length > 0);
    for (const [, selectors] of onboarding.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      const list = selectors.replace(/\/\*[\s\S]*?\*\//g, "").trim();
      if (!list || list.startsWith("@media")) continue;
      // Split on the commas outside :is(…) and :not(…).
      for (const selector of list.split(/,(?![^(]*\))/))
        assert.match(selector.trim(), /^html\[data-noir\]/, selector);
    }
  });
});
