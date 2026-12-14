import { mkdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { answerConsent } from "./consentAnswered";

/**
 * The public Statistics page (Statistics.pdf, the parts released on 18 December 2026), on the real stack: the API's
 * statistics routes read the test database (feedbacks and issues). Matomo isn't configured in the test API, so the
 * visitor figures say "No data" there; the cells' values and states are covered by the unit tests.
 */

const SHOTS = "test-results/figma";
mkdirSync(SHOTS, { recursive: true });
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
}

const tile = (page: Page, label: string) => page.getByRole("main").getByRole("button", { name: new RegExp(`${label}$`) });

test.skip(!process.env.E2E_ADMIN_ENABLED, "needs the API on the test database (TEST_DATABASE_URL)");

test("the home page links to Statistics", async ({ browser }) => {
  const context = await browser.newContext({ viewport: MOBILE });
  await answerConsent(context);
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Statistics" }).click();
  await expect(page).toHaveURL(/\/statistics$/);
  await expect(page.getByRole("heading", { level: 1, name: "Statistics" })).toBeVisible();
  await context.close();
});

test("only the six shipped figures, in three sections, with no Treasury, waitlist, footprint, map or country filter", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  await answerConsent(context);
  const page = await context.newPage();
  await page.goto("/statistics");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Website traffic", "Visitor context", "Participation"]);
  for (const label of ["Visits", "Page views", "Pages per visit", "Top country", "Issues submitted", "Feedback submitted"])
    await expect(tile(page, label)).toBeVisible();
  await expect(main.getByRole("button", { name: /submitted$|^.*(Visits|Page views|Pages per visit|Top country)$/ })).toHaveCount(6);
  for (const text of ["Treasury", "Waitlist", "Website footprint", "Unique visitors", "Filter by country"]) await expect(main.getByText(text)).toHaveCount(0);
  // No region chips (the country filter comes later); the regions appear only in the country list sheet.
  await expect(main.getByRole("button", { name: "Africa" })).toHaveCount(0);
  // Feedbacks and issues come from the test database: a count (or No data), never an error.
  await expect(tile(page, "Feedback submitted")).toHaveText(/^(\d[\d,]*|No data)Feedback submitted$/);
  await context.close();
});

test("the period chips change the URL; Reset goes back to This month", async ({ browser }) => {
  const context = await browser.newContext({ viewport: MOBILE });
  await answerConsent(context);
  const page = await context.newPage();
  await page.goto("/statistics");
  const field = page.getByRole("button", { name: "Period: This month" });
  await field.click();
  const sheet = page.getByRole("dialog", { name: "Filter date" });
  await expect(sheet.getByRole("group", { name: "Filter date" }).getByRole("button")).toHaveText([
    "This week",
    "This month",
    "Last 6 months",
    "This year",
    "All time",
  ]);
  await expect(sheet.getByRole("button", { name: "This month" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "All time" }).click();
  await sheet.getByRole("button", { name: "Apply filter" }).click();
  await expect(page).toHaveURL(/\/statistics\?period=all$/);
  await expect(page.getByRole("button", { name: "Period: All time" })).toBeVisible();

  await page.getByRole("button", { name: "Period: All time" }).click();
  await page.getByRole("dialog", { name: "Filter date" }).getByRole("button", { name: "Reset" }).click();
  await expect(page.getByRole("dialog", { name: "Filter date" }).getByRole("button", { name: "This month" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("dialog", { name: "Filter date" }).getByRole("button", { name: "Apply filter" }).click();
  await expect(page).toHaveURL(/\/statistics$/);
  await context.close();
});

test("a detail sheet and the country list open from their tiles, by keyboard too, and close with Escape", async ({ browser }) => {
  const context = await browser.newContext({ viewport: DESKTOP });
  await answerConsent(context);
  const page = await context.newPage();
  await page.goto("/statistics");

  await tile(page, "Feedback submitted").focus();
  await page.keyboard.press("Enter");
  const detail = page.getByRole("dialog", { name: "Feedbacks submitted" });
  await expect(detail).toBeVisible();
  await expect(detail.getByText("This month", { exact: true })).toBeVisible();
  await expect(detail.getByText("Last month", { exact: true })).toBeVisible();
  await expect(detail.getByText(/originally sent as feedback/)).toBeVisible();
  await expect(detail.getByRole("link", { name: "Send feedback" })).toBeVisible();
  await expect(detail.getByRole("link", { name: "Documentation" })).toHaveAttribute("href", "/documentation");
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await expect(tile(page, "Feedback submitted")).toBeFocused();

  await tile(page, "Top country").click();
  const list = page.getByRole("dialog", { name: "Visits by country this month" });
  await expect(list).toBeVisible();
  await expect(list.getByText(/masked network address/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await context.close();
});

test("About statistics is in the ⋮ menu, with the DB-IP attribution", async ({ browser }) => {
  const context = await browser.newContext({ viewport: MOBILE });
  await answerConsent(context);
  const page = await context.newPage();
  await page.goto("/statistics");
  await page.getByRole("button", { name: "Page actions" }).click();
  const menu = page.getByRole("dialog", { name: "Page actions" });
  await expect(menu.getByText("About statistics")).toBeVisible();
  await expect(menu.getByText(/Only data collected with consent is displayed/)).toBeVisible();
  await expect(menu.getByRole("link", { name: "IP Geolocation by DB-IP" })).toHaveAttribute("href", "https://db-ip.com");
  await expect(menu.getByRole("button").or(menu.getByRole("link"))).toHaveText([
    "IP Geolocation by DB-IP",
    "Share page",
    "Send feedback",
    "Report issue",
    "Documentation",
  ]);
  await context.close();
});

for (const theme of ["dark", "light"] as const) {
  for (const viewport of [DESKTOP, MOBILE]) {
    test(`statistics in ${theme} at ${viewport.width}: axe on the page and its sheets`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, colorScheme: theme });
      await answerConsent(context);
      const page = await context.newPage();
      // The site's own appearance setting, as a visitor saves it.
      await page.addInitScript((value) => localStorage.setItem("ge-theme", value), theme);
      await page.goto("/statistics");
      await expect(page.getByRole("heading", { level: 2, name: "Participation" })).toBeVisible();
      await axe(page);
      await page.screenshot({ path: join(SHOTS, `statistics-${viewport.width}-${theme}.png`), fullPage: true });

      await tile(page, "Visits").click();
      await expect(page.getByRole("dialog", { name: "Visits" })).toBeVisible();
      await axe(page);
      await page.screenshot({ path: join(SHOTS, `statistics-visits-${viewport.width}-${theme}.png`) });
      await page.keyboard.press("Escape");

      await tile(page, "Top country").click();
      await expect(page.getByRole("dialog", { name: "Visits by country this month" })).toBeVisible();
      await axe(page);
      await page.screenshot({ path: join(SHOTS, `statistics-countries-${viewport.width}-${theme}.png`) });
      await context.close();
    });
  }
}
