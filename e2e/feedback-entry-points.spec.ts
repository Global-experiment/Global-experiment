import { expect, test, type Page } from "@playwright/test";
import { CONSENT_ANSWERED } from "./consentAnswered";

// A visitor who has answered the data-collection banner (consent-banner.spec.ts covers the banner itself).
test.use({ storageState: CONSENT_ANSWERED });

/**
 * OPS-167: the forms are reached from other pages, and sending must work from there. The browser keeps the
 * content security policy of the document it first loaded, and only /feedback and /issue allow Cloudflare's bot
 * check script (ADR 023), so the forms open with a full page load. The policy here is the real one: only the
 * script's content is stubbed (the browser never reaches Cloudflare), and the browser checks the policy before it
 * asks for the script, so a blocked load fails here exactly as in production. The send itself is answered in the
 * browser: the request must happen, with the types and a token. Made-up text only.
 */
test.skip(!process.env.E2E_ADMIN_ENABLED, "TEST_DATABASE_URL isn't configured, so the API isn't running.");

/** A stand-in for Cloudflare's script: renders nothing, passes on execute with the API's test token. */
const TURNSTILE_STUB = `
window.turnstile = {
  render(container, options) { this.options = options; return "e2e-widget"; },
  reset() {},
  remove() {},
  execute() { const options = this.options; setTimeout(() => options.callback("fixture-pass"), 0); },
};`;

/** Blocked scripts, as the browser reports them. */
function watchPolicy(page: Page): string[] {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to load/i.test(message.text())) blocked.push(message.text().slice(0, 200));
  });
  return blocked;
}

/** The type sheet over the starting page → the form, then Send; checks the full page load, the types and the text. */
async function sendFrom(page: Page, open: () => Promise<void>, kind: "feedback" | "issue", type: { label: string; key: string }) {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: TURNSTILE_STUB }),
  );
  // The send is answered here: these tests check that it happens, with the visitor's types and a bot check token;
  // the intake's own tests send for real (and the API allows 10 sends per 15 minutes from one address).
  await page.route("**/api/feedback/submissions", (route) => route.fulfill({ status: 201, contentType: "application/json", body: '{"received":true}' }));
  const blocked = watchPolicy(page);
  await open();
  const picker = page.getByRole("dialog", { name: kind === "issue" ? "Issue type" : "Feedback type" });
  await picker.getByText(type.label, { exact: true }).click();
  await picker.getByRole("button", { name: kind === "issue" ? "Report issue" : "Send feedback" }).click();
  await expect(page).toHaveURL(new RegExp(`/${kind}\\?.*qualified=1`));
  // A full page load: the document itself is the form's, so its policy is the form's.
  expect(await page.evaluate(() => new URL((performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).name).pathname)).toBe(`/${kind}`);
  await expect(page.locator("main")).toHaveAttribute("data-report-types", type.label);

  // Straight to Send, as a visitor does (no reload: that was the workaround).
  const text = `Sent from another page (OPS-167, ${Date.now().toString(36)}).`;
  await page.getByLabel(kind === "issue" ? "Your issue report" : "Your feedback").fill(text);

  const sent = page.waitForRequest((request) => request.url().endsWith("/api/feedback/submissions") && request.method() === "POST");
  const answer = page.waitForResponse((response) => response.url().endsWith("/api/feedback/submissions"));
  await page
    .locator("main")
    .getByRole("button", { name: kind === "issue" ? "Report issue" : "Send feedback" })
    .click();
  expect((await sent).postDataJSON()).toMatchObject({ kind, message: text, types: [type.key], token: "fixture-pass" });
  expect((await answer).status()).toBe(201);
  expect(blocked).toEqual([]);
}

test.describe("the forms open with a full page load from every page, and send (OPS-167)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 900 });
  });

  test("from an article's Report issue", async ({ page }) => {
    await sendFrom(
      page,
      async () => {
        await page.goto("/documentation/introduction");
        await page.getByRole("link", { name: "Report issue" }).first().click();
      },
      "issue",
      { label: "Functional bug", key: "functional_bug" },
    );
  });

  test("from Treasury's page actions, Send feedback", async ({ page }) => {
    await sendFrom(
      page,
      async () => {
        await page.goto("/treasury");
        await page.getByRole("button", { name: "Page actions" }).first().click();
        await page.getByRole("dialog", { name: "Page actions" }).getByRole("link", { name: "Send feedback" }).click();
      },
      "feedback",
      { label: "Enhancement", key: "enhancement" },
    );
  });

  test("from the home page's page actions, Report issue", async ({ page }) => {
    await sendFrom(
      page,
      async () => {
        await page.goto("/");
        await page.getByRole("button", { name: "Page actions" }).first().click();
        await page.getByRole("dialog", { name: "Page actions" }).getByRole("link", { name: "Report issue" }).click();
      },
      "issue",
      { label: "Visual bug", key: "visual_bug" },
    );
  });
});

test("the text and the chosen type survive leaving the form and opening it again from the page", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: TURNSTILE_STUB }),
  );
  const open = async () => {
    await page.goto("/documentation/version-0-1-scope");
    await page.getByRole("link", { name: "Report issue" }).first().click();
    await page.getByRole("dialog", { name: "Issue type" }).getByRole("button", { name: "Report issue" }).click();
    await expect(page).toHaveURL(/\/issue\?.*qualified=1/);
  };
  await page.goto("/documentation/version-0-1-scope");
  await page.getByRole("link", { name: "Report issue" }).first().click();
  const picker = page.getByRole("dialog", { name: "Issue type" });
  await picker.getByText("Broken link", { exact: true }).click();
  await picker.getByRole("button", { name: "Report issue" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-report-types", "Broken link");
  const text = `Kept across pages (OPS-167, ${Date.now().toString(36)}).`;
  await page.getByLabel("Your issue report").fill(text);
  // Back on the article, then the same entry point again: the sheet keeps the type, the form keeps the text.
  await open();
  await expect(page.locator("main")).toHaveAttribute("data-report-types", "Broken link");
  await expect(page.getByLabel("Your issue report")).toHaveValue(text);
});
