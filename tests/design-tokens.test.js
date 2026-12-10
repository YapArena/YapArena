// The debate page shares the landing page's design values (direction BC1,
// docs/debate-page-design.md). landing.css stands alone, so both files carry
// them; this keeps them equal.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

const read = (name) =>
  readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
const landing = read("landing.css");
const site = read("site.css");

// Every custom property declared in a file's :root rules.
function tokens(css) {
  const found = new Map();
  for (const [, body] of css.matchAll(/:root\s*\{([^}]*)\}/g))
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
      found.set(name, value.replace(/\s+/g, " ").trim());
  return found;
}
const landingTokens = tokens(landing);
const siteTokens = tokens(site);

// site.css's --line has always been the divider (#202020); the landing's
// --line is the control border, which site.css calls --control-border.
const differentMeaning = new Set(["--line"]);
const renamed = { "--control-border": "--line" };

it("keeps every token shared with the landing at the landing's value", () => {
  let shared = 0;
  for (const [name, value] of siteTokens) {
    if (differentMeaning.has(name)) continue;
    const landingName = renamed[name] ?? name;
    if (!landingTokens.has(landingName)) continue;
    shared++;
    assert.equal(value, landingTokens.get(landingName), `${name} differs`);
  }
  // Colours, the rest opacity, eight spaces and the easing at least.
  assert.ok(shared >= 15, `only ${shared} shared tokens found`);
  for (const name of [
    "--bg",
    "--text",
    "--muted",
    "--acid",
    "--rest-opacity",
    "--ease-expo",
    "--space-1",
    "--space-8",
    "--container",
    "--gutter",
  ])
    assert.ok(siteTokens.has(name), `site.css lacks ${name}`);
});

it("takes the button values from the landing's buttons", () => {
  for (const name of [
    "--primary-gradient",
    "--on-acid",
    "--raised",
    "--button-text",
  ])
    assert.ok(
      landing.includes(siteTokens.get(name)),
      `landing.css has no ${siteTokens.get(name)} (${name})`,
    );
});

it("loads the landing fonts from the same files", () => {
  const faces = (css) =>
    [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => ({
      family: /font-family:\s*"([^"]+)"/.exec(body)[1],
      src: /src:\s*([^;]+);/.exec(body)[1].trim(),
    }));
  assert.deepEqual(faces(site), faces(landing));
});

// The Noir identity (docs/decisions/0019-noir-identity.md) is a second set of
// values in its own file, loaded only with NOIR_UI_ENABLED. It does not join
// the comparison above: the current look keeps the landing's values.
const noir = read("noir.css");
// Every custom property declared in the file's html[data-noir] token rules.
function noirTokens(css) {
  const found = new Map();
  for (const [, body] of css.matchAll(/\nhtml\[data-noir\]\s*\{([^}]*)\}/g))
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
      found.set(name, value.replace(/\s+/g, " ").trim());
  return found;
}

it("gives the Noir tokens the approved prototype's values", () => {
  const tokens = noirTokens(noir);
  const approved = {
    "--noir-bg": "#050506",
    "--noir-panel": "rgba(255, 255, 255, 0.06)",
    "--noir-raised": "rgba(255, 255, 255, 0.1)",
    "--noir-hover": "rgba(255, 255, 255, 0.16)",
    "--noir-line": "rgba(255, 255, 255, 0.14)",
    "--noir-ctrl": "rgba(255, 255, 255, 0.4)",
    "--noir-text": "#f2f2f3",
    "--noir-muted": "#a9a9b1",
    "--noir-solid": "#111113",
    "--noir-acid": "#f2f2f3",
    "--noir-on": "#0a0a0b",
    "--noir-yes": "#3ddc84",
    "--noir-no": "#ff5a5f",
    "--noir-yes-tint": "rgba(61, 220, 132, 0.15)",
    "--noir-no-tint": "rgba(255, 90, 95, 0.16)",
    "--noir-mic": "#ff8a1f",
    "--noir-display": '"Chakra Petch", "Arial Narrow", Arial, sans-serif',
    "--noir-body": '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
    "--noir-mono": '"Share Tech Mono", "IBM Plex Mono", monospace',
    "--noir-cut": "9px",
  };
  for (const [name, value] of Object.entries(approved))
    assert.equal(tokens.get(name), value, `${name} differs`);
});

it("gives the app's tokens Noir's values, with solid surfaces", () => {
  const tokens = noirTokens(noir);
  const mapped = {
    "--bg": "var(--noir-bg)",
    "--text": "var(--noir-text)",
    "--muted": "var(--noir-muted)",
    "--acid": "var(--noir-acid)",
    "--on-acid": "var(--noir-on)",
    "--answer-yes": "var(--noir-yes)",
    "--answer-no": "var(--noir-no)",
    "--font-display": "var(--noir-display)",
    "--font-body": "var(--noir-body)",
    // Opaque: menus, banners and sheets paint themselves with these.
    "--panel": "#141415",
    "--raised": "#1e1e1f",
    "--line": "#282829",
    "--control-border": "#69696a",
  };
  for (const [name, value] of Object.entries(mapped))
    assert.equal(tokens.get(name), value, `${name} differs`);
  // Every app token Noir sets exists in the current look, bar its own names
  // and arena.css's two.
  for (const name of tokens.keys())
    assert.ok(
      name.startsWith("--noir-") ||
        siteTokens.has(name) ||
        ["--yes", "--no"].includes(name),
      `${name} is not a token of the current look`,
    );
  // Orange is the mic's alone: no other Noir rule may use it.
  assert.equal(noir.match(/#ff8a1f/gi).length, 1);
});
