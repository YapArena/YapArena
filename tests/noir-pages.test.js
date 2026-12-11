// The Noir identity (Decision 0019) on the landing, About, the legal pages
// and the error pages. The landing is the one page here whose markup differs
// with the switch on; every other page is restyled by public/noir-pages.css
// alone, and the legal pages' text, links and anchors are the same bytes with
// the switch off or on.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import request from "../scripts/test-http-request.ts";

import { createApp } from "../dist/app.js";
import { asset } from "../dist/features/discovery/assets.js";
import { renderLanding } from "../dist/features/discovery/landing-web.js";
import {
  NOIR_GROUND,
  noirStylesheets,
} from "../dist/features/discovery/noir.js";
import { noirLockup } from "../dist/features/discovery/noir-chrome.js";
import {
  renderInvalidRequest,
  renderNotFound,
  renderUnavailable,
} from "../dist/features/discovery/web.js";
import { createLogger } from "../dist/platform/logger.js";

const css = readFileSync(
  new URL("../public/noir-pages.css", import.meta.url),
  "utf8",
);
const origin = "https://arena.example";
const listed = (items) => ({
  items,
  pagination: { limit: 12, offset: 0, hasMore: false },
});
const discovery = {
  listTopics: async () => listed([]),
  getTopic: async () => null,
  getProfile: async () => null,
  listDebates: async () => listed([]),
  getDebate: async () => null,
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
    applicationOrigin: origin,
    ...options,
  });
const off = appWith({});
const on = appWith({ noirUi: true });
const page = (app, path) => request(app).get(path).set("Accept", "text/html");

const headlinePreload =
  '<link rel="preload" href="/assets/landing/fonts/headline.woff2" as="font" type="font/woff2" crossorigin>';
const links = noirStylesheets("/")
  .map((name) => `<link rel="stylesheet" href="${asset(name)}">`)
  .join("");
const body = (html) => /<body[\s\S]*<\/body>/.exec(html)[0];
const main = (html) => /<main id="main"[\s\S]*<\/main>/.exec(html)[0];
const footer = (html) => /<footer[\s\S]*<\/footer>/.exec(html)[0];
// What a reader sees or hears: the text outside tags and script elements.
// A scan rather than a pattern, so a test helper is never mistaken for an
// HTML filter.
const words = (html) => {
  const lower = html.toLowerCase();
  let text = "";
  let index = 0;
  while (index < html.length) {
    const open = html.indexOf("<", index);
    if (open === -1) {
      text += html.slice(index);
      break;
    }
    text += `${html.slice(index, open)} `;
    const script = lower.startsWith("<script", open);
    const close = script
      ? lower.indexOf("</script>", open)
      : html.indexOf(">", open);
    if (close === -1) break;
    index = close + (script ? "</script>".length : 1);
  }
  return text.replace(/\s+/g, " ").trim();
};
const hrefs = (html) =>
  [...html.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map(([, href]) => href);
// Every id and data attribute, with its value, in page order.
const hooks = (html) =>
  [...html.matchAll(/\s(id|data-[\w-]+)(?:="([^"]*)")?(?=[\s>])/g)].map(
    ([, name, value]) => `${name}=${value ?? ""}`,
  );

const logoImage = `<a class="landing-brand" href="/"><img src="${asset("landing/yaparena-logo.png")}" width="575" height="151" alt="YAP Arena"></a>`;
const lockup = `<a class="landing-brand" href="/" aria-label="YAP Arena">${noirLockup}</a>`;
const signIn =
  '<div class="landing-sign-in reveal reveal-5"><p>Already have an account?</p><a class="landing-button landing-button-outline" href="/api/auth/login?return=%2Fhome">Sign in</a></div>';
const noirSignIn =
  '<div class="landing-sign-in reveal reveal-5"><a class="landing-button landing-button-outline" href="/api/auth/login?return=%2Fhome">I already have an account</a></div>';
const explore =
  '<a class="landing-explore reveal reveal-5" href="/home">Explore debates without an account <span aria-hidden="true">→</span></a>';
const noirExplore =
  '<a class="landing-explore reveal reveal-5" href="/home">Just watching? Lurk first</a>';

describe("the landing under Noir", () => {
  it("is served unchanged while the switch is off", async () => {
    const served = await page(off, "/");
    assert.equal(served.status, 200);
    assert.doesNotMatch(served.text, /noir/i);
    // The page sender adds only its own page flag to what is rendered, and
    // the render function's default is today's page.
    assert.equal(
      served.text,
      renderLanding(origin).replace(
        '<html lang="en">',
        '<html lang="en" data-email-first>',
      ),
    );
    assert.equal(renderLanding(origin), renderLanding(origin, false));
    for (const piece of [logoImage, signIn, explore, headlinePreload])
      assert.ok(served.text.includes(piece), piece);
    assert.match(served.text, /<span class="flip-word"> discvssions<\/span>/);
  });

  it("differs only by its head, the lockup, the headline's spelling and two labels", async () => {
    const before = await page(off, "/");
    const after = await page(on, "/");
    assert.equal(after.status, 200);
    for (const piece of [lockup, noirSignIn, noirExplore])
      assert.ok(after.text.includes(piece), piece);
    // Undoing each edit gives back the page as served today, byte for byte.
    const undone = after.text
      .replace('<html lang="en" data-noir', '<html lang="en"')
      .replace(`${links}</head>`, "</head>")
      .replace(
        `<meta name="theme-color" content="${NOIR_GROUND}">`,
        '<meta name="theme-color" content="#000000">',
      )
      .replace(lockup, logoImage)
      .replace(
        /<span class="flip-word">([^<]*)<\/span>/g,
        (_match, word) =>
          `<span class="flip-word">${word.replace(/u/g, "v")}</span>`,
      )
      .replace(noirSignIn, signIn)
      .replace(noirExplore, explore);
    assert.equal(undone, before.text.replace(headlinePreload, ""));
  });

  it("keeps every id, data attribute and link of today's landing", async () => {
    const before = body((await page(off, "/")).text);
    const after = body((await page(on, "/")).text);
    assert.ok(hooks(before).length >= 8);
    assert.deepEqual(hooks(after), hooks(before));
    assert.deepEqual(hrefs(after), hrefs(before));
    // The sign-in links and their targets, as today.
    for (const target of [
      'href="/api/auth/login?connection=google&amp;screen=signup&amp;return=%2Fhome" data-sign-in="google">Continue with Google<',
      'href="/api/auth/login?connection=email&amp;screen=signup&amp;return=%2Fhome" data-sign-in="email">Continue with email<',
      'href="/api/auth/login?return=%2Fhome">I already have an account<',
    ])
      assert.ok(after.includes(target), target);
    // The script, the stylesheet and nothing else: no new request but Noir's
    // stylesheets.
    const sources = (html) =>
      [...html.matchAll(/<(?:script|link)\s[^>]*>/g)].map(([tag]) => tag);
    const head = (html) => /<head>[\s\S]*<\/head>/.exec(html)[0];
    assert.deepEqual(sources(head((await page(on, "/")).text)), [
      ...sources(head((await page(off, "/")).text)).filter(
        (tag) => tag !== headlinePreload,
      ),
      ...noirStylesheets("/").map(
        (name) => `<link rel="stylesheet" href="${asset(name)}">`,
      ),
    ]);
  });

  it("keeps the accessible names, and spells the headline as it is read", async () => {
    const after = (await page(on, "/")).text;
    // The home link is named as the logo image names it today.
    assert.match(lockup, /aria-label="YAP Arena"/);
    assert.match(logoImage, /alt="YAP Arena"/);
    // The wordmark is a drawing, never live text.
    assert.match(lockup, /<svg class="noir-wordmark"[^>]*aria-hidden="true"/);
    assert.ok(
      after.includes(
        '<span class="sr-only">Your opinions, debates, ideas and discussions matter. Yappers matter.</span>',
      ),
    );
    // The rotating words are the same words, in the script's order
    // (frontend/landing-headline.ts), without the inscription's V for U.
    const shown = [
      ...after.matchAll(/<span class="flip-word">([^<]*)<\/span>/g),
    ].map(([, word]) => word);
    assert.deepEqual(shown, [
      "our",
      "appers",
      "our",
      " opinions",
      " debates",
      " ideas",
      " discussions",
      "",
      " opinions",
    ]);
    // No section is added or removed: the same elements, bar the paragraph
    // the sign-in key's new label replaces and the explore link's arrow.
    const tags = (html) =>
      [...body(html).matchAll(/<([a-z0-9]+)[\s>]/g)].map(([, tag]) => tag);
    const before = (await page(off, "/")).text;
    const count = (list, tag) => list.filter((name) => name === tag).length;
    for (const tag of ["header", "main", "section", "footer", "nav", "h1"])
      assert.equal(count(tags(after), tag), count(tags(before), tag), tag);
    for (const tag of ["h2", "a", "canvas"])
      assert.equal(count(tags(after), tag), count(tags(before), tag), tag);
    assert.equal(count(tags(after), "p"), count(tags(before), "p") - 1);
  });
});

describe("the legal pages under Noir", () => {
  for (const path of ["/privacy", "/terms", "/cookies"])
    it(`serves ${path} with the same text, links and anchors`, async () => {
      const before = (await page(off, path)).text;
      const after = (await page(on, path)).text;
      assert.match(after, /^<!doctype html><html lang="en" data-noir/);
      assert.ok(after.includes(asset("noir-pages.css")));
      // The whole of the page's own content, and the footer, byte for byte:
      // every word, heading, link, order and anchor.
      assert.ok(main(before).length > 5000);
      assert.equal(main(after), main(before));
      assert.equal(footer(after), footer(before));
      // The same again as a reader meets it, should the markup ever differ.
      assert.equal(words(main(after)), words(main(before)));
      assert.deepEqual(hrefs(main(after)), hrefs(main(before)));
      assert.deepEqual(hooks(main(after)), hooks(main(before)));
      assert.ok(hrefs(main(after)).length > 10);
      // And the page's title and description.
      for (const tag of [
        /<title>[^<]*<\/title>/,
        /<meta name="description"[^>]*>/,
      ])
        assert.equal(tag.exec(after)[0], tag.exec(before)[0]);
    });
});

describe("About and the error pages under Noir", () => {
  it("serves About and the 404 and 400 pages with the same content", async () => {
    for (const [path, status] of [
      ["/about", 200],
      ["/no-such-page", 404],
      ["/debates?limit=abc", 400],
    ]) {
      const before = await page(off, path);
      const after = await page(on, path);
      assert.equal(before.status, status, path);
      assert.equal(after.status, status, path);
      assert.match(after.text, /<html lang="en" data-noir/, path);
      // The invalid-link page names /debates as its canonical page, so it
      // takes that part's stylesheet (noirStylesheets), not this one.
      if (status !== 400)
        assert.ok(after.text.includes(asset("noir-pages.css")), path);
      assert.equal(main(after.text), main(before.text), path);
      assert.equal(footer(after.text), footer(before.text), path);
    }
  });

  it("styles the three error pages through the one composition", () => {
    for (const rendered of [
      renderNotFound(origin),
      renderInvalidRequest(origin),
      renderUnavailable("/home"),
    ]) {
      assert.match(rendered, /<section class="container error-page">/);
      assert.match(rendered, /<h1 class="display-title kit-reveal">/);
      assert.match(rendered, /<a class="text-link error-home" href="\/home">/);
    }
  });
});

describe("the stylesheet for the landing, About, legal and error pages", () => {
  // Top-level rules, with the rules inside @media blocks; comments removed.
  function selectors(text) {
    const found = [];
    const source = text.replace(/\/\*[\s\S]*?\*\//g, "");
    let depth = 0;
    let start = 0;
    let media = false;
    for (let index = 0; index < source.length; index++) {
      const character = source[index];
      if (character === "{") {
        const prelude = source.slice(start, index).trim();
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
  const own =
    /^(landing|landing-[a-z-]+|about-[a-z-]+|legal-[a-z-]+|error-[a-z-]+)$/;

  it("names one of its own pages' classes in every rule", () => {
    const rules = selectors(css);
    assert.ok(rules.length > 60);
    for (const rule of rules) {
      const first = /\.([a-z][a-z0-9-]*)/.exec(
        rule.replace(/^html\[data-noir\]/, ""),
      );
      assert.ok(first, `no class in ${rule}`);
      assert.match(first[1], own, `${rule} is not scoped to these pages`);
    }
  });

  it("cannot reach the Pit's pages, which link it too", async () => {
    for (const path of ["/queue", "/match"]) {
      const served = (await page(on, path)).text;
      assert.ok(served.includes(asset("noir-pages.css")), path);
      const classes = [...served.matchAll(/\sclass="([^"]*)"/g)].flatMap(
        ([, names]) => names.split(/\s+/),
      );
      assert.ok(classes.length > 20, path);
      for (const name of classes)
        assert.doesNotMatch(name, own, `${path} carries .${name}`);
    }
  });

  it("keeps Noir's colour rules and adds no motion", () => {
    // Orange is the mic's alone; green and red are for yes and no.
    assert.doesNotMatch(css, /#ff8a1f|--noir-(mic|yes|no)\b/i);
    // The headline's five random colours give way to white.
    assert.match(
      css,
      /\.landing-headline :is\(\.flip-word, \.headline-y\) \{\s*color: var\(--noir-text\) !important;/,
    );
    // Nothing here animates: the landing's own reveal, rotation and emblem
    // keep their reduced-motion rules (public/landing.css).
    assert.doesNotMatch(css, /animation|transition|@keyframes/);
    // The two tall keys and the two quiet ones are full touch targets.
    assert.match(css, /\.landing-button \{[^}]*min-height: 68px;/);
    assert.match(
      css,
      /:is\(\.landing-button-outline, \.landing-explore\) \{[^}]*min-height: 44px;/,
    );
  });
});
