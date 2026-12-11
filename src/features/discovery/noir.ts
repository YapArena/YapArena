// The Noir identity (Decision 0019), behind NOIR_UI_ENABLED. With the switch
// off, nothing here runs and every page is served exactly as before. With it
// on, the page sender marks each page data-noir and this loads noir.css after
// the page's own stylesheets; every rule in that file is scoped to
// html[data-noir], so it wins over the current look without editing it.
import { asset } from "./assets.ts";

/** Noir's ground colour, for the browser's own chrome (theme-color). */
export const NOIR_GROUND = "#050506";

const currentThemeColor = '<meta name="theme-color" content="#000000">';
// Noir sets no text in Dydema Capitals, so its pages do not fetch that font.
const headlinePreload =
  '<link rel="preload" href="/assets/landing/fonts/headline.woff2" as="font" type="font/woff2" crossorigin>';

/** A rendered page's head, as Noir serves it. */
export function noirPage(page: string): string {
  return page
    .replace(
      currentThemeColor,
      `<meta name="theme-color" content="${NOIR_GROUND}">`,
    )
    .replace(headlinePreload, "")
    .replace(
      "</head>",
      `<link rel="stylesheet" href="${asset("noir.css")}"></head>`,
    );
}
