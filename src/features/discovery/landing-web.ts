import { asset } from "./assets.ts";
import { inscribe } from "./inscribe.ts";
import { noirLockup } from "./noir-chrome.ts";
import { iconLinks, shareMetadata } from "./page-chrome-web.ts";
import { html } from "../../platform/html.ts";

export { inscribe };

// The headline's flip tracks. frontend/landing-headline.ts holds the same
// words for its step logic; tests/landing.test.js keeps the two in step.
const pronouns = ["our", "appers", "our"];
const nouns = ["opinions", "debates", "ideas", "discussions", "", "opinions"];

// Noir sets the headline in Chakra Petch, in sentence case: its words keep
// their real spelling (Decision 0019), so they are not inscribed.
const track = (words: string[], space: string, noir: boolean) =>
  html`<span class="flip-track">${words.map((word) => html`<span class="flip-word">${word && space + (noir ? word : inscribe(word))}</span>`)}</span>`;

// "Y" + "our"/"appers" + noun on line 1, "matter" on line 2. Phones set both
// on one line, so a real space separates them: the font's own word space.
// Screen readers get one stable sentence; the animated lines are hidden from
// them.
const headline = (noir: boolean) =>
  html`<h1 id="landing-title" class="landing-headline" data-headline><span class="sr-only">Your opinions, debates, ideas and discussions matter. Yappers matter.</span><span class="headline-line reveal" aria-hidden="true"><span class="headline-y">Y</span><span class="flip" data-flip="pronoun">${track(pronouns, "", noir)}</span><span class="flip" data-flip="noun">${track(nouns, " ", noir)}</span></span> <span class="headline-line reveal reveal-2" aria-hidden="true">matter</span></h1>`;

// The three pieces Noir words or draws differently (Decision 0019): the
// lockup in place of the logo image, under the same accessible name, and the
// prototype's wording for the two quiet ways in. Every link target stays.
const brand = (noir: boolean) =>
  noir
    ? html`<a class="landing-brand" href="/" aria-label="YAP Arena">${noirLockup}</a>`
    : html`<a class="landing-brand" href="/"><img src="${asset("landing/yaparena-logo.png")}" width="575" height="151" alt="YAP Arena"></a>`;
const signIn = (noir: boolean) =>
  noir
    ? html`<div class="landing-sign-in reveal reveal-5"><a class="landing-button landing-button-outline" href="/api/auth/login?return=%2Fhome">I already have an account</a></div>`
    : html`<div class="landing-sign-in reveal reveal-5"><p>Already have an account?</p><a class="landing-button landing-button-outline" href="/api/auth/login?return=%2Fhome">Sign in</a></div>`;
const explore = (noir: boolean) =>
  noir
    ? html`<a class="landing-explore reveal reveal-5" href="/home">Just watching? Lurk first</a>`
    : html`<a class="landing-explore reveal reveal-5" href="/home">Explore debates without an account <span aria-hidden="true">→</span></a>`;

// The landing page at / for readers without a session (docs/landing-page.md).
// It stands alone: no site header, homepage bundle or account scripts.
// The headline font is preloaded at the exact, unversioned URL that
// landing.css resolves, so it downloads once.
// With the Noir switch on, the page sender also restyles it; here only the
// lockup, the headline's spelling and two labels differ.
export function renderLanding(origin: string, noir = false) {
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="dark"><meta name="theme-color" content="#000000"><title>YAP Arena</title><meta name="description" content="Follow an idea. Hear both sides. Take a position."><link rel="canonical" href="${origin}/">${iconLinks()}${shareMetadata({ origin, title: "YAP Arena", description: "Follow an idea. Hear both sides. Take a position.", url: `${origin}/` })}<link rel="preload" href="/assets/landing/fonts/headline.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${asset("landing.css")}"><script type="module" src="${asset("landing.js")}"></script></head><body class="landing"><a class="skip-link" href="#main">Skip to content</a><header class="landing-header landing-container">${brand(noir)}</header><main id="main" class="landing-main landing-container"><section class="landing-join" aria-labelledby="landing-title">${headline(noir)}<p class="landing-lead reveal reveal-3">Live video debates. Say if you agree, turn by turn.</p><h2 class="reveal reveal-3">Join the arena.</h2><div class="landing-actions reveal reveal-4"><a class="landing-button landing-button-primary" href="/api/auth/login?connection=google&amp;screen=signup&amp;return=%2Fhome" data-sign-in="google">Continue with Google</a><a class="landing-button landing-button-secondary" href="/api/auth/login?connection=email&amp;screen=signup&amp;return=%2Fhome" data-sign-in="email">Continue with email</a></div>${signIn(noir)}${explore(noir)}</section><div class="landing-emblem"><div class="pixel-logo" data-pixel-logo><canvas class="aura" aria-hidden="true"></canvas><img id="pixel-logo" src="${asset("landing/yaparena-emblem.png")}" width="2048" height="1715" alt=""><canvas class="bloom" aria-hidden="true"></canvas><canvas class="cores" aria-hidden="true"></canvas></div><p class="sr-only">Light spreads through neighboring pixels of the YAP Arena emblem. Move the mouse across it to awaken more signals. Press Space to pause or resume the emblem and the headline.</p><span class="sr-only" role="status" data-pixel-status></span></div></main><footer class="landing-footer landing-container"><nav aria-label="Site"><a href="/topics">Topics</a><a href="/coins">Yap Coins</a><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/cookies">Cookies</a><span>Play money</span></nav></footer></body></html>`.toString();
}
