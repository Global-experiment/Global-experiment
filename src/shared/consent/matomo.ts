/**
 * Matomo, self-hosted at stats.globalexperiment.org (installed 2026-12-08), used only after the visitor accepts the
 * "Data collection" banner. Nothing from Matomo is requested before that: no script, no tracking request, no cookie.
 *
 * Official consent API (developer.matomo.org/guides/tracking-consent, "if you use your own consent tool"): the
 * tracker starts with `requireConsent`, and `setConsentGiven` is pushed on every page while the stored choice is
 * Accept; no Matomo consent cookie is used (`rememberConsentGiven` isn't). Declining after accepting pushes
 * `forgetConsentGiven` and `deleteCookies` and removes Matomo's cookies at once; no page view is sent after it.
 *
 * What is sent: the page's address without its query string or anchor (`?source=` can name an admin page, a search
 * can hold free text), its title, and a referrer reduced to a public path on this site or the other site's origin.
 * Admin pages are never tracked.
 */
export const MATOMO_ORIGIN = "https://stats.globalexperiment.org";
export const MATOMO_SITE_ID = "1";

type MatomoCommand = [string, ...unknown[]];
type MatomoQueue = { push: (command: MatomoCommand) => unknown };

declare global {
  interface Window {
    /** Matomo's command queue: an array until matomo.js loads, then the tracker's own object with `push`. */
    _paq?: MatomoQueue;
  }
}

/** Admin pages are never tracked, wherever the tracker might be asked. */
export function isTrackedPath(pathname: string): boolean {
  return pathname !== "/admin" && !pathname.startsWith("/admin/");
}

/** The address Matomo records: the path only, no query string, no anchor. */
export function trackedUrl(origin: string, pathname: string): string {
  return `${origin}${pathname}`;
}

/**
 * The referrer Matomo records: on this site, the public path (an admin page becomes the home page); elsewhere, only
 * the other site's origin. Never empty: an empty referrer would make the tracker fall back to document.referrer.
 */
export function trackedReferrer(referrer: string, origin: string): string | null {
  if (!referrer) return null;
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }
  if (url.origin !== origin) return `${url.origin}/`;
  return trackedUrl(origin, isTrackedPath(url.pathname) ? url.pathname : "/");
}

let loaded = false;

function queue(): MatomoQueue {
  if (!window._paq) window._paq = [] as MatomoCommand[];
  return window._paq;
}

/** After Accept (or on a page load with Accept stored): load the tracker once, then allow tracking for this page. */
export function allowTracking(): void {
  const paq = queue();
  if (!loaded) {
    paq.push(["requireConsent"]);
    paq.push(["setTrackerUrl", `${MATOMO_ORIGIN}/matomo.php`]);
    paq.push(["setSiteId", MATOMO_SITE_ID]);
    const script = document.createElement("script");
    script.async = true;
    script.src = `${MATOMO_ORIGIN}/matomo.js`;
    script.dataset.matomo = "";
    document.head.append(script);
    loaded = true;
  }
  paq.push(["setConsentGiven"]);
}

/** One page view (the first load and every client-side navigation). */
export function trackPageView({ url, title, referrer }: { url: string; title: string; referrer: string | null }): void {
  const paq = queue();
  if (referrer) paq.push(["setReferrerUrl", referrer]);
  paq.push(["setCustomUrl", url]);
  paq.push(["setDocumentTitle", title]);
  paq.push(["trackPageView"]);
}

/** Matomo's first-party cookies (matomo.org/faq/general/faq_146): _pk_id, _pk_ses, _pk_ref… and mtm_ consent ones. */
const MATOMO_COOKIE = /^(_pk_|mtm_)/;

function removeMatomoCookies(): void {
  const names = document.cookie
    .split(";")
    .map((pair) => pair.split("=")[0]?.trim() ?? "")
    .filter((name) => MATOMO_COOKIE.test(name));
  const host = window.location.hostname;
  for (const name of names) {
    for (const domain of ["", `; domain=${host}`, `; domain=.${host}`]) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}; SameSite=Lax`;
    }
  }
}

/** Decline (also after an earlier Accept): stop tracking at once and remove Matomo's cookies. */
export function stopTracking(): void {
  if (loaded) {
    const paq = queue();
    paq.push(["forgetConsentGiven"]);
    paq.push(["deleteCookies"]);
  }
  removeMatomoCookies();
}
