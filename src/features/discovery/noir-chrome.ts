// The Noir identity's chrome (Decision 0019): the lockup, the tabs and the
// header's navigation. A page is rendered with today's chrome first; with
// NOIR_UI_ENABLED on, noirChrome() swaps these three pieces in the rendered
// page and moves the tabs up to follow the header. Each piece it looks for is produced by the function that rendered it,
// so the two cannot drift apart, and the current look's code is untouched.
import { html, type SafeHtml } from "../../platform/html.ts";
import {
  siteLogoImage,
  siteNavMarkup,
  siteSectionChoices,
  siteTabBarMarkup,
  siteTabChoices,
} from "./site-header-web.ts";

/** Noir's destinations. "plus" is the Call out key: the Create page. */
export type NoirTab = "home" | "live" | "plus" | "pit" | "stash" | "me";

// The ring, as the prototype draws it for Noir.
const mark = html`<svg class="noir-mark" viewBox="0 0 16 13" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M.804 6.5a7.196 6.442 0 1 0 14.392 0a7.196 6.442 0 1 0-14.392 0ZM2.893 8.009a5.049 4.817 0 1 0 10.098 0a5.049 4.817 0 1 0-10.098 0Z"/></svg>`;
// "YΛP ΛRΞNΛ" is one drawing, not live text (the founder's decision).
const wordmark = html`<svg class="noir-wordmark" viewBox="5 0 6563 700" aria-hidden="true" fill="currentColor"><path d="M252 412 5 0H132L309 304H311L488 0H615L368 412V700H252Z"/><path d="M1387 700H1267L1082 138H1080L895 700H775L1023 0H1139Z"/><path d="M1612 0H2038L2140 103V341L2037 445H1728V700H1612ZM1986 347 2026 307V138L1986 98H1728V347Z"/><path d="M3350 700H3230L3045 138H3043L2858 700H2738L2986 0H3102Z"/><path d="M4107 474V700H3991V502L3919 423H3691V700H3575V0H4001L4103 103V318L4030 391ZM3691 327H3949L3989 287V138L3949 98H3691Z"/><rect x="4362" y="0" width="560" height="100" rx="50"/><rect x="4440.4" y="292" width="403.2" height="100" rx="50"/><rect x="4362" y="600" width="560" height="100" rx="50"/><path d="M5182 0H5288L5618 509H5620V0H5731V700H5625L5295 192H5293V700H5182Z"/><path d="M6568 700H6448L6263 138H6261L6076 700H5956L6204 0H6320Z"/></svg>`;

/** The mark and the wordmark, named for screen readers as the logo is. */
export const noirLockup = html`${mark}${wordmark}<span class="sr-only">YAP Arena home</span>`;

// 24-unit line icons with square ends, as in the prototype.
const icon = (drawing: SafeHtml) =>
  html`<svg class="noir-icon" viewBox="0 0 24 24" aria-hidden="true">${drawing}</svg>`;
const icons = {
  home: icon(html`<path d="M4 11l8-7 8 7v9H4z"/>`),
  live: icon(
    html`<rect x="10" y="10" width="4" height="4" fill="currentColor" stroke="none"/><path d="M6 6v12M18 6v12M2.5 9v6M21.5 9v6"/>`,
  ),
  plus: icon(html`<path d="M12 5v14M5 12h14"/>`),
  pit: icon(html`<path d="M5 10l7-7 7 7M5 14l7 7 7-7"/>`),
  stash: icon(
    html`<rect x="5" y="5" width="14" height="14"/><path d="M9 9l3 4 3-4M12 13v3"/>`,
  ),
  me: icon(
    html`<rect x="8" y="4" width="8" height="7"/><path d="M4 20v-5h16v5"/>`,
  ),
} satisfies Record<NoirTab, SafeHtml>;

type Destination = [tab: NoirTab, href: string, label: string];
// Call out sits between these two groups in the tabs.
const first: Destination[] = [
  ["home", "/home", "Home"],
  ["live", "/live", "Live"],
];
const last: Destination[] = [
  ["pit", "/queue", "Pit"],
  ["stash", "/coins", "Stash"],
  ["me", "/account", "Me"],
];

const marked = (tab: NoirTab, current: NoirTab | null) =>
  tab === current ? html` aria-current="page"` : "";

/**
 * The tabs: a bottom bar on phones, a rail or a column on wider screens
 * (public/noir-chrome.css). They keep the tab bar's class, so every rule and
 * script that makes room for it still applies. Call out sits in the middle.
 */
export function noirTabBarMarkup(current: NoirTab | null = null) {
  const tab = ([key, href, label]: Destination) =>
    html`<a class="noir-tab-${key}" href="${href}"${marked(key, current)}>${icons[key]}<span>${label}</span></a>`;
  return html`<nav class="site-tabbar" aria-label="Main navigation">${first.map(tab)}<a class="noir-tab-plus" href="/match" aria-label="Call out: start a new question"${marked("plus", current)}><span>${icons.plus}<span>Call out</span></span></a>${last.map(tab)}</nav>`;
}

/** The header's navigation, for pages without the tabs (the debate page). */
export function noirNavMarkup(current: NoirTab | null = null) {
  return html`<nav class="site-nav" aria-label="Main navigation">${[
    ...first,
    ...last,
  ].map(
    ([key, href, label]) =>
      html`<a href="${href}"${marked(key, current)}>${label}</a>`,
  )}</nav>`;
}

/**
 * The page's own path, from its canonical link, or null without one. Only
 * the path is read, so the query's escaping does not matter.
 */
export function canonicalPath(page: string) {
  const href = /<link rel="canonical" href="([^"]*)">/.exec(page)?.[1];
  if (href === undefined) return null;
  return new URL(href, "https://yaparena.invalid").pathname;
}

/** The Noir destination a path belongs to, or none. */
export function noirTabFor(path: string | null): NoirTab | null {
  if (path === "/home") return "home";
  if (path === "/live") return "live";
  if (path === "/match") return "plus";
  if (path === "/queue") return "pit";
  if (path === "/coins") return "stash";
  if (path === "/account") return "me";
  return null;
}

const logo = siteLogoImage.toString();
const tabBars = siteTabChoices.map((tab) => siteTabBarMarkup(tab).toString());
const navs = siteSectionChoices.map((section) =>
  siteNavMarkup(section).toString(),
);

const headerStart = '<header class="site-header"';
const headerEnd = "</header>";

/**
 * A rendered page with Noir's lockup, tabs and header navigation. The tabs
 * move from the end of the page to just after the header: on wide screens
 * they are the main navigation, and the keyboard reaches it before the page's
 * content, as it reaches the header's navigation today.
 */
export function noirChrome(page: string): string {
  const current = noirTabFor(canonicalPath(page));
  const lockup = noirLockup.toString();
  const nav = noirNavMarkup(current).toString();
  let swapped = page.replace(logo, () => lockup);
  for (const old of navs) swapped = swapped.replace(old, () => nav);
  const tabBar = tabBars.find((old) => swapped.includes(old));
  const header = swapped.indexOf(headerStart);
  const afterHeader =
    header < 0 ? -1 : swapped.indexOf(headerEnd, header) + headerEnd.length;
  if (tabBar === undefined || afterHeader < headerEnd.length) return swapped;
  const withoutTabs = swapped.replace(tabBar, "");
  return `${withoutTabs.slice(0, afterHeader)}${noirTabBarMarkup(current)}${withoutTabs.slice(afterHeader)}`;
}
