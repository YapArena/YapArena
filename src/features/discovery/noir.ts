// The Noir identity (Decision 0019), behind NOIR_UI_ENABLED. With the switch
// off, nothing here runs and every page is served exactly as before. With it
// on, the page sender marks each page data-noir and this loads noir.css after
// the page's own stylesheets; every rule in that file is scoped to
// html[data-noir], so it wins over the current look without editing it.
import { asset } from "./assets.ts";
import { canonicalPath, noirChrome } from "./noir-chrome.ts";

/** Noir's ground colour, for the browser's own chrome (theme-color). */
export const NOIR_GROUND = "#050506";

const currentThemeColor = '<meta name="theme-color" content="#000000">';
// Noir sets no text in Dydema Capitals, so its pages do not fetch that font.
const headlinePreload =
  '<link rel="preload" href="/assets/landing/fonts/headline.woff2" as="font" type="font/woff2" crossorigin>';

// One stylesheet per part of the site, so a page loads only its own part and
// each part is built without touching another's file (Decision 0019).
// The debate room also takes the seam (founder decision 4) in its own file.
const areaStylesheets: [pages: RegExp, stylesheets: string[]][] = [
  [/^\/debates\/[^/]+$/, ["noir-room.css", "noir-seam.css"]],
  [/^\/(home|live|debates|topics(\/[^/]+)?)$/, ["noir-home.css"]],
  [/^\/(coins|account|people\/[^/]+)$/, ["noir-account.css"]],
];

/**
 * Noir's stylesheets for the page at a path, in the order they are linked:
 * the tokens and kit, the chrome, the Pit (its queue overlay and dialogs can
 * open on any page), then the page's own part. Landing, About, the legal
 * pages, errors and any page without a canonical path take noir-pages.css.
 */
export function noirStylesheets(path: string | null): string[] {
  const area = areaStylesheets.find(
    ([pages]) => path !== null && pages.test(path),
  )?.[1] ?? ["noir-pages.css"];
  return ["noir.css", "noir-chrome.css", "noir-pit.css", ...area];
}

// The error pages (web.ts) name a page to go back to as their canonical
// link, such as /debates for a bad request, but take the error page's styles.
const errorPage = '<section class="container error-page">';

/** A rendered page as Noir serves it: its head and its chrome. */
export function noirPage(page: string): string {
  const links = noirStylesheets(
    page.includes(errorPage) ? null : canonicalPath(page),
  )
    .map((name) => `<link rel="stylesheet" href="${asset(name)}">`)
    .join("");
  return noirChrome(page)
    .replace(
      currentThemeColor,
      `<meta name="theme-color" content="${NOIR_GROUND}">`,
    )
    .replace(headlinePreload, "")
    .replace("</head>", `${links}</head>`);
}
