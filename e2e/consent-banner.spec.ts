import { mkdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";

/**
 * The data-collection banner and Matomo (Candide's spec, 2026-12-08; Home.pdf, "Home v0.2 - Consent banner" and
 * "Banner closed"). The network is stubbed: nothing reaches stats.globalexperiment.org. matomo.js is a stand-in
 * that follows Matomo's documented consent rules (developer.matomo.org/guides/tracking-consent): with requireConsent,
 * no request before setConsentGiven, none after forgetConsentGiven; a page view sends one request to matomo.php and
 * sets a _pk_id cookie, so removing Matomo's cookies can be checked. Its requests go through the site's CSP.
 */
const SHOTS = "test-results/consent";
mkdirSync(SHOTS, { recursive: true });
const MATOMO = "https://stats.globalexperiment.org";
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const banner = (page: Page) => page.getByRole("region", { name: "Data collection" });
const SIX_MONTHS_AND_A_DAY = (183 + 1) * 24 * 60 * 60 * 1000;

const FAKE_TRACKER = `(function () {
  var calls = (window.__matomoCalls = []);
  var required = false, consent = false, tracker = "", site = "", url = location.href, title = document.title, referrer = "";
  function run(command) {
    calls.push(command.slice());
    var name = command[0];
    if (name === "requireConsent") required = true;
    else if (name === "setConsentGiven") consent = true;
    else if (name === "forgetConsentGiven") consent = false;
    else if (name === "deleteCookies") document.cookie = "_pk_id.1.fake=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    else if (name === "setTrackerUrl") tracker = command[1];
    else if (name === "setSiteId") site = command[1];
    else if (name === "setCustomUrl") url = command[1];
    else if (name === "setDocumentTitle") title = command[1];
    else if (name === "setReferrerUrl") referrer = command[1];
    else if (name === "trackPageView" && (!required || consent)) {
      document.cookie = "_pk_id.1.fake=visitor; path=/";
      fetch(tracker + "?rec=1&idsite=" + site + "&url=" + encodeURIComponent(url) + "&action_name=" + encodeURIComponent(title) + "&urlref=" + encodeURIComponent(referrer), { mode: "no-cors" });
    }
  }
  var queued = window._paq || [];
  window._paq = { push: run };
  for (var i = 0; i < queued.length; i++) run(queued[i]);
})();`;

/** Every request to Matomo's host, stubbed; page views are the matomo.php ones. */
async function stubMatomo(context: BrowserContext) {
  const requests: Request[] = [];
  await context.route(`${MATOMO}/**`, async (route) => {
    requests.push(route.request());
    if (new URL(route.request().url()).pathname === "/matomo.js") await route.fulfill({ contentType: "text/javascript", body: FAKE_TRACKER });
    else await route.fulfill({ status: 204 });
  });
  return {
    all: () => requests.length,
    pageViews: () => requests.filter((request) => new URL(request.url()).pathname === "/matomo.php").map((request) => new URL(request.url()).searchParams),
  };
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
}

const matomoCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter((cookie) => /^(_pk_|mtm_)/.test(cookie.name)).map((cookie) => cookie.name);
const stored = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("ge-data-collection-consent") ?? "null") as { choice: string; decidedAt: string; version: number } | null,
  );

test("before a choice and after Decline, nothing from Matomo loads; the banner is on every public page until then", async ({ browser }) => {
  const context = await browser.newContext({ viewport: MOBILE });
  const matomo = await stubMatomo(context);
  const page = await context.newPage();
  await page.goto("/");
  await expect(banner(page)).toBeVisible();
  // It takes the sticky "Join waitlist" bar's place.
  await expect(page.locator("[data-action-bar]")).toHaveCount(0);
  await expect(banner(page).getByRole("button")).toHaveText(["Decline", "Accept"]);
  await expect(banner(page).getByRole("link", { name: "community statistics" })).toHaveAttribute("href", "/documentation/data-and-analytics");
  await page.goto("/treasury");
  await expect(banner(page)).toBeVisible();
  await page.goto("/documentation");
  await expect(banner(page)).toBeVisible();
  expect(matomo.all()).toBe(0);

  await banner(page).getByRole("button", { name: "Decline" }).click();
  await expect(banner(page)).toHaveCount(0);
  expect(await stored(page)).toMatchObject({ choice: "declined", version: 1 });
  await page.goto("/");
  await expect(page.locator("[data-action-bar]")).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await page.goto("/treasury");
  await page.waitForLoadState("networkidle");
  expect(matomo.all()).toBe(0);
  expect(await page.evaluate(() => "_paq" in window)).toBe(false);
  expect(await matomoCookies(context)).toEqual([]);
  await context.close();
});

test("Accept loads the tracker and sends a page view: the path only, then one per client-side navigation", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  const matomo = await stubMatomo(context);
  const page = await context.newPage();
  // A query string can name an admin page (?source=) or hold a search: it's never sent.
  await page.goto("/?q=private%20note&source=%2Fadmin%2Ffeedback#about");
  await expect(banner(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(matomo.all()).toBe(0);

  await banner(page).getByRole("button", { name: "Accept" }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => matomo.pageViews().length).toBe(1);
  const origin = new URL(page.url()).origin;
  const first = matomo.pageViews()[0]!;
  expect(first.get("idsite")).toBe("1");
  expect(first.get("url")).toBe(`${origin}/`);
  expect(await stored(page)).toMatchObject({ choice: "accepted", version: 1 });
  const calls = await page.evaluate(() => (window as unknown as { __matomoCalls: unknown[][] }).__matomoCalls.map((call) => call[0]));
  expect(calls.slice(0, 4)).toEqual(["requireConsent", "setTrackerUrl", "setSiteId", "setConsentGiven"]);
  expect(calls).not.toContain("rememberConsentGiven");
  expect(await matomoCookies(context)).toEqual(["_pk_id.1.fake"]);

  // A client-side navigation: one more page view, with the previous public page as referrer.
  await page.getByRole("link", { name: "Documentation" }).first().click();
  await expect(page).toHaveURL(/\/documentation$/);
  await expect.poll(() => matomo.pageViews().length).toBe(2);
  expect(matomo.pageViews()[1]!.get("url")).toBe(`${origin}/documentation`);
  expect(matomo.pageViews()[1]!.get("urlref")).toBe(`${origin}/`);
  await context.close();
});

test("the choice is remembered after a reload, and asked again 6 months later", async ({ browser }) => {
  const now = new Date("2026-12-09T08:00:00Z");
  const context = await browser.newContext({ viewport: MOBILE });
  const matomo = await stubMatomo(context);
  const page = await context.newPage();
  await page.clock.install({ time: now });
  await page.goto("/");
  await banner(page).getByRole("button", { name: "Accept" }).click();
  const saved = await stored(page);
  expect(saved).toMatchObject({ choice: "accepted", version: 1 });
  expect(Math.abs(new Date(saved!.decidedAt).getTime() - now.getTime())).toBeLessThan(60_000);
  await expect.poll(() => matomo.pageViews().length).toBe(1);
  await page.reload();
  await expect(page.locator("[data-action-bar]")).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => matomo.pageViews().length).toBe(2);
  const state = await context.storageState();
  await context.close();

  // Six months and a day later: asked again, and nothing is tracked until the visitor answers.
  const later = await browser.newContext({ viewport: MOBILE, storageState: state });
  const laterMatomo = await stubMatomo(later);
  const laterPage = await later.newPage();
  await laterPage.clock.install({ time: new Date(now.getTime() + SIX_MONTHS_AND_A_DAY) });
  await laterPage.goto("/");
  await expect(banner(laterPage)).toBeVisible();
  await laterPage.waitForLoadState("networkidle");
  expect(laterMatomo.all()).toBe(0);
  expect(await matomoCookies(later)).toEqual([]);
  await later.close();
});

test('"Change data collection consent" reopens the banner; Decline then stops tracking and removes Matomo\'s cookies', async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  const matomo = await stubMatomo(context);
  const page = await context.newPage();
  await page.goto("/");
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => matomo.pageViews().length).toBe(1);
  expect(await matomoCookies(context)).toEqual(["_pk_id.1.fake"]);

  const change = page.getByRole("button", { name: "Change data collection consent" });
  await change.click();
  // The keyboard lands on the banner, then its link, Decline, Accept.
  await expect(banner(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(banner(page).getByRole("link", { name: "community statistics" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(banner(page).getByRole("button", { name: "Decline" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(banner(page).getByRole("button", { name: "Accept" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");

  // Declined: the banner closes, focus goes back to the link, the cookies are gone, nothing more is sent.
  await expect(banner(page)).toHaveCount(0);
  await expect(change).toBeFocused();
  expect(await stored(page)).toMatchObject({ choice: "declined" });
  expect(await matomoCookies(context)).toEqual([]);
  const calls = await page.evaluate(() => (window as unknown as { __matomoCalls: unknown[][] }).__matomoCalls.map((call) => call[0]));
  expect(calls.slice(-2)).toEqual(["forgetConsentGiven", "deleteCookies"]);
  await page.getByRole("link", { name: "Treasury" }).first().click();
  await expect(page).toHaveURL(/\/treasury$/);
  await page.waitForLoadState("networkidle");
  expect(matomo.pageViews()).toHaveLength(1);
  await context.close();
});

test("admin pages never show the banner, never load Matomo, and their policy doesn't allow it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  const matomo = await stubMatomo(context);
  const page = await context.newPage();
  // Even with Accept stored.
  await page.addInitScript(() =>
    localStorage.setItem("ge-data-collection-consent", JSON.stringify({ choice: "accepted", decidedAt: new Date().toISOString(), version: 1 })),
  );
  const response = await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await expect(banner(page)).toHaveCount(0);
  expect(matomo.all()).toBe(0);
  expect(response?.headers()["content-security-policy"]).not.toContain("stats.globalexperiment.org");
  const publicPage = await page.request.get("/");
  expect(publicPage.headers()["content-security-policy"]).toMatch(/script-src [^;]*https:\/\/stats\.globalexperiment\.org/);
  await context.close();
});

for (const theme of ["dark", "light"] as const) {
  for (const viewport of [DESKTOP, MOBILE]) {
    test(`the banner in ${theme} at ${viewport.width}: axe, keyboard order, and the page behind it stays usable`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, colorScheme: theme });
      await stubMatomo(context);
      const page = await context.newPage();
      // The site's own appearance setting, as a visitor saves it.
      await page.addInitScript((value) => localStorage.setItem("ge-theme", value), theme);
      await page.goto("/");
      await expect(banner(page)).toBeVisible();
      await axe(page);
      await page.screenshot({ path: join(SHOTS, `home-banner-${viewport.width}-${theme}.png`) });
      // First in the keyboard order: the banner's link, Decline, Accept, then the page.
      await page.keyboard.press("Tab");
      await expect(banner(page).getByRole("link", { name: "community statistics" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(banner(page).getByRole("button", { name: "Decline" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(banner(page).getByRole("button", { name: "Accept" })).toBeFocused();
      // No backdrop: the page is still usable, and its last line can scroll above the banner.
      const change = page.getByRole("button", { name: "Change data collection consent" });
      await change.scrollIntoViewIfNeeded();
      const bannerTop = (await banner(page).boundingBox())!.y;
      const changeBox = (await change.boundingBox())!;
      expect(changeBox.y + changeBox.height).toBeLessThanOrEqual(bannerTop);
      await banner(page).getByRole("button", { name: "Decline" }).click();
      await expect(banner(page)).toHaveCount(0);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await axe(page);
      await page.screenshot({ path: join(SHOTS, `home-closed-${viewport.width}-${theme}.png`) });
      await context.close();
    });
  }
}
