import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN } from "./admin-credentials";
import { answerConsent } from "./consentAnswered";

/**
 * Feedbacks and issues, part 2 (OPS-20, OPS-21, OPS-84, OPS-145), through the real stack: the list
 * (Feedbacks and issues.pdf p8), the record (p9 Issue, p10 Feedback), "New submission" and the history
 * events' ⋮ menu opening the website's forms, and the unsaved-changes modal. Each run sends its own two
 * submissions through the public intake (the API's test token, TURNSTILE_FIXTURE), with a text of its own:
 * the test database keeps them (archive only).
 */
test.skip(!process.env.E2E_ADMIN_ENABLED, "TEST_DATABASE_URL isn't configured, so the admin stack isn't running.");
test.describe.configure({ mode: "serial" });

const SHOTS = "test-results/figma";
mkdirSync(SHOTS, { recursive: true });
const FRAME = { width: 1440, height: 920 };
const TABLET = { width: 1024, height: 768 };
/** Sessions the other admin suites saved (same owner, same API): logins are rate-limited. */
const SAVED_SESSIONS = ["admin-treasury", "admin-figma", "admin-table", "admin-directory-v2", "admin"].map((name) => `test-results/.auth/${name}.json`);
const RUN = Date.now().toString(36);
const FEEDBACK_TEXT = `Add a shortcut to search (${RUN}).`;
const ISSUE_TEXT = `Language menu fails to open (${RUN}).`;

let page: Page;
const rows = () => page.locator("tbody tr");

async function axe() {
  const violations = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map(
    (violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
  );
  expect(violations).toEqual([]);
}

/** Dark (the default) and light, each checked with axe and captured. */
async function bothThemes(name: string) {
  await axe();
  await page.screenshot({ path: join(SHOTS, `${name}-dark.png`) });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await axe();
  await page.screenshot({ path: join(SHOTS, `${name}-light.png`) });
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
}

/** The record panel only (the right 400px), dark then light. */
async function panelShots(name: string) {
  const width = page.viewportSize()?.width ?? FRAME.width;
  const clip = { x: width - 400, y: 0, width: 400, height: 300 };
  await page.screenshot({ path: join(SHOTS, `${name}-dark.png`), clip });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await page.screenshot({ path: join(SHOTS, `${name}-light.png`), clip });
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
}

/** What a visitor sends from the website's form (the API's test token stands in for the bot check). */
async function send(kind: "feedback" | "issue", message: string, types: string[]) {
  const origin = new URL(page.url()).origin;
  const response = await page.request.post("/api/feedback/submissions", {
    data: { kind, message, types, sourcePage: "/treasury", locale: "en-GB", token: "fixture-pass" },
    headers: { origin },
  });
  expect(response.status(), await response.text()).toBe(201);
}

async function openSubmission(text: string) {
  await page.goto(`/admin/feedback?q=${encodeURIComponent(text)}`);
  await expect(rows()).toHaveCount(1);
  await rows().first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin\/feedback\/[0-9a-f-]{36}$/);
  await expect(page.locator('[data-property="Submission text"]')).toContainText(text);
  await expect(page.locator("[data-record-panel] [data-counter=views]")).not.toContainText("–");
}

test.beforeAll(async ({ browser }, testInfo) => {
  // The first visits compile their routes in `next dev`.
  test.setTimeout(180_000);
  for (const state of [...SAVED_SESSIONS.filter((path) => existsSync(path)), undefined]) {
    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, viewport: FRAME, storageState: state });
    // The public forms it opens: a visitor who has answered the data-collection banner.
    await answerConsent(context);
    page = await context.newPage();
    await page.goto("/admin/people");
    const signIn = page.getByRole("heading", { name: /^Sign in/ });
    await expect(signIn.or(rows().first())).toBeVisible({ timeout: 30_000 });
    if (!(await signIn.isVisible())) break;
    if (state) {
      await context.close();
      continue;
    }
    await page.getByLabel("Email address").fill(E2E_ADMIN.email);
    await page.getByLabel("Password", { exact: true }).fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(rows().first()).toBeVisible({ timeout: 30_000 });
    break;
  }
  await send("feedback", FEEDBACK_TEXT, ["enhancement", "content_suggestion"]);
  await send("issue", ISSUE_TEXT, ["functional_bug"]);
});

test.afterAll(async () => {
  await page.context().close();
});

test("the menu lists Feedbacks and issues after Home, with the lightbulb, and highlights it on its pages", async () => {
  await page.goto("/admin/feedback");
  const nav = page.getByRole("navigation", { name: "Admin" });
  await expect(nav.getByRole("link").nth(1)).toHaveText("Feedbacks and issues");
  const row = nav.getByRole("link", { name: "Feedbacks and issues" });
  await expect(row).toHaveAttribute("aria-current", "page");
  // The selected row shows the lightbulb's filled form (OPS-165); the others stay outlined.
  await expect(row.locator("svg[data-icon]")).toHaveAttribute("data-icon", "lightbulb_filled");
  await expect(nav.getByRole("link", { name: "Home" }).locator("svg[data-icon]")).toHaveAttribute("data-icon", "home");
});

test("the list (p8): title, New submission, the tabs, search, sort and filters, the columns", async () => {
  await page.goto("/admin/feedback");
  await expect(page.getByRole("heading", { name: "Feedbacks and issues", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/Feedbacks and issues/);
  await expect(page.getByRole("button", { name: "New submission" })).toBeVisible();
  const views = page.getByRole("group", { name: "Views" });
  await expect(views.getByRole("button", { name: "All submissions" })).toHaveAttribute("aria-pressed", "true");
  await expect(views.getByRole("button", { name: "Feedback", exact: true })).toBeVisible();
  await expect(views.getByRole("button", { name: "Issues" })).toBeVisible();
  // Newest first (p8: "Submitted at ↓").
  await expect(page.getByRole("button", { name: /Last submitted at first/ })).toBeVisible();
  // allInnerTexts doesn't wait: on a first compile the table may not be drawn yet.
  await expect(page.locator("thead th").first()).toBeVisible();
  const headers = await page.locator("thead th").allInnerTexts();
  // No Bot score: the client removed it (the record says "Passed bot check").
  expect(headers.map((header) => header.trim()).slice(0, 5)).toEqual(["Submission text", "Translation", "AI significance score", "AI comment", "Status"]);
  // Both of this run's submissions, the issue (sent last) first.
  await page.getByRole("searchbox", { name: "Search submissions" }).fill(RUN);
  await expect(rows()).toHaveCount(2);
  await expect(rows().nth(0)).toContainText(ISSUE_TEXT);
  await expect(rows().nth(1)).toContainText(FEEDBACK_TEXT);
  await expect(rows().nth(0)).toContainText("New");
  // The type column holds the visitor's picks (OPS-20/21), one per line.
  await expect(rows().nth(0).locator("td").filter({ hasText: "Functional bug" })).toHaveCount(1);
  await expect(rows().nth(1).locator("td").filter({ hasText: "Enhancement" })).toContainText("Content suggestion");
  await bothThemes("feedback-p08-list-1440");

  // The tabs are the kind.
  await views.getByRole("button", { name: "Issues" }).click();
  await expect(page).toHaveURL(/filter=kind%3Ais%3Aissue/);
  await page.getByRole("searchbox", { name: "Search submissions" }).fill(RUN);
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText(ISSUE_TEXT);
  await views.getByRole("button", { name: "Feedback", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search submissions" }).fill(RUN);
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText(FEEDBACK_TEXT);

  // Status "is empty" = new, through the filter popover.
  await page.goto(`/admin/feedback?q=${RUN}&filter=status%3Ais_empty`);
  await expect(rows()).toHaveCount(2);
  await page.setViewportSize(TABLET);
  await expect(rows().first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  await page.screenshot({ path: join(SHOTS, "feedback-p08-list-1024-dark.png") });
  await page.setViewportSize(FRAME);
});

test("New submission (OPS-84) opens the website's forms with this list as their page", async () => {
  await page.goto("/admin/feedback");
  await page.getByRole("button", { name: "New submission" }).click();
  const menu = page.getByRole("dialog", { name: "New submission" });
  await expect(menu.getByRole("link")).toHaveText(["Send feedback", "Report issue"]);
  await expect(menu.getByRole("link", { name: "Send feedback" })).toHaveAttribute("href", "/feedback?source=%2Fadmin%2Ffeedback");
  await expect(menu.getByRole("link", { name: "Report issue" })).toHaveAttribute("href", "/issue?source=%2Fadmin%2Ffeedback");
  await axe();
  await menu.getByRole("link", { name: "Report issue" }).click();
  await expect(page).toHaveURL(/\/issue\?source=%2Fadmin%2Ffeedback$/);
  await expect(page.getByRole("heading", { name: "Report an issue" })).toBeVisible();
});

test("the record (p9 Issue): what was sent, the qualification, where it came from; one Submit changes, one History event", async () => {
  await openSubmission(ISSUE_TEXT);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Issue");
  const field = (label: string) => page.locator(`[data-property="${label}"]`);
  // One type property (OPS-20/21): the visitor's pick is the Issue type; no "Sent as".
  await expect(field("Sent as")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Issue type" }).getByRole("button", { pressed: true })).toHaveText(["Functional bug"]);
  const created = page.locator("[data-history-scroll] [data-history-item=created]");
  await expect(created.locator("[data-change=kind]")).toContainText("Issue");
  await expect(created.locator("[data-change=type]")).toContainText("Functional bug");
  await expect(field("Translation")).toContainText("—");
  // Posted by a visitor (OPS-84): History names no one and draws no avatar.
  const posted = page.locator("[data-history-scroll] [data-history-item=created]");
  await expect(posted.locator("[data-anonymous-post]")).toHaveText("An anonymous issue was posted");
  await expect(posted).not.toContainText("Public form");
  await expect(posted.locator("[data-avatar-initial], img")).toHaveCount(0);
  await expect(field("Source page").getByRole("link")).toHaveAttribute("href", "/treasury");
  await expect(field("Locale")).toContainText("en-GB");
  await expect(field("Feedback issue ID")).toContainText(/^\s*Feedback issue ID\s*\d+\s*$/);
  // The Issue type pills are the issue types only.
  const issueType = page.getByRole("group", { name: "Issue type" });
  await expect(issueType.getByRole("button", { name: "Visual bug" })).toBeVisible();
  await expect(issueType.getByRole("button", { name: "Enhancement" })).toHaveCount(0);
  await bothThemes("feedback-p09-issue-1440");

  await issueType.getByRole("button", { name: "Visual bug" }).click();
  await page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Roadmap item" }).click();
  const score = page.getByLabel("Significance score", { exact: true });
  await score.fill("8.25");
  await score.blur();
  await expect(field("Significance score").getByRole("alert")).toHaveText("Use a number from 0 to 10, with at most one decimal (like 8.2).");
  await score.fill("8.2");
  await expect(field("Significance score").getByRole("alert")).toHaveCount(0);
  await page.getByLabel("Decision comment").fill("Reproducible: route to the roadmap.");
  await pickExpertise("UX research");
  await page.getByRole("button", { name: "Submit changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Issue updated" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/feedback(\?|$)/);

  await openSubmission(ISSUE_TEXT);
  // Several types: the visitor's and the admin's.
  await expect(page.getByRole("group", { name: "Issue type" }).getByRole("button", { pressed: true })).toHaveText(["Functional bug", "Visual bug"]);
  await expect(page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Roadmap item" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Significance score", { exact: true })).toHaveValue("8.2");
  // The admin's one event; the AI qualification's run (ADR 025) is the other edit.
  const updated = page.locator("[data-history-scroll] [data-history-item=updated]").filter({ hasNotText: "AI qualification" });
  await expect(updated).toHaveCount(1);
  await expect(updated).toContainText("Decision comment");
  await expect(updated.locator("[data-change=type]")).toContainText("Visual bug");
  // The score keeps its decimal in the History too.
  await expect(updated.getByText("8.2", { exact: true })).toBeVisible();
  await expect(page.locator("[data-record-panel] [data-counter=edits]")).toContainText("2");
});

async function pickExpertise(name: string) {
  const picker = page.locator('[data-relation-picker="expertise"]');
  await picker.locator("input[role=combobox]").fill(name);
  await picker.locator('ul[aria-label$="results"]').getByRole("button", { name, exact: false }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-property="Expertise"]')).toContainText(name);
}

test("a new kind (p10 Feedback): its own type list; Discard puts the issue back", async () => {
  await openSubmission(ISSUE_TEXT);
  await page.getByRole("group", { name: "Type", exact: true }).getByRole("button", { name: "Feedback" }).click();
  await expect(page.getByRole("group", { name: "Issue type" })).toHaveCount(0);
  const feedbackType = page.getByRole("group", { name: "Feedback type" });
  await expect(feedbackType.getByRole("button", { name: "Enhancement" })).toBeVisible();
  await expect(feedbackType.getByRole("button", { pressed: true })).toHaveCount(0);
  await page.getByRole("button", { name: "More options" }).click();
  await page.locator("[data-record-panel]").getByRole("button", { name: "Discard changes" }).click();
  // Several types: the visitor's and the admin's.
  await expect(page.getByRole("group", { name: "Issue type" }).getByRole("button", { pressed: true })).toHaveText(["Functional bug", "Visual bug"]);

  await openSubmission(FEEDBACK_TEXT);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feedback");
  await expect(page.getByRole("group", { name: "Feedback type" }).getByRole("button", { pressed: true })).toHaveText(["Enhancement", "Content suggestion"]);
  await bothThemes("feedback-p10-feedback-1440");
});

test("archive and restore (ADR 017): the Archived view, never deleted", async () => {
  await openSubmission(FEEDBACK_TEXT);
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Feedback archived" })).toBeVisible();
  await expect(page.locator("header").getByText("Archived", { exact: true })).toBeVisible();
  await page.goto(`/admin/feedback?q=${encodeURIComponent(FEEDBACK_TEXT)}`);
  await expect(page.getByText("No submissions match this search or these filters.")).toBeVisible();
  await expect(rows()).toHaveCount(0);
  await page.goto(`/admin/feedback?view=archived&q=${encodeURIComponent(FEEDBACK_TEXT)}`);
  await expect(rows()).toHaveCount(1);
  await rows().first().getByRole("link").first().click();
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Feedback restored" })).toBeVisible();
  await page.goto(`/admin/feedback?q=${encodeURIComponent(FEEDBACK_TEXT)}`);
  await expect(rows()).toHaveCount(1);
});

test("Discard changes shows only while there are unsaved changes: not after Archive or Restore, yes after an edit", async () => {
  await openSubmission(FEEDBACK_TEXT);
  const panel = page.locator("[data-record-panel]");
  const discard = panel.getByRole("button", { name: "Discard changes" });
  await panel.getByRole("button", { name: "More options" }).click();
  await expect(discard).toHaveCount(0);
  await panel.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Feedback archived" })).toBeVisible();
  await expect(panel.locator("[data-counter=edits]")).not.toContainText("–");
  await panelShots("feedback-after-archive-panel-1440");
  await expect(discard).toHaveCount(0);
  await panel.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Feedback restored" })).toBeVisible();
  await expect(discard).toHaveCount(0);
  await expect(page.locator("header").getByText("Archived", { exact: true })).toHaveCount(0);

  // An edit brings it back; discarding the edit hides it again.
  await page.getByRole("group", { name: "Feedback type" }).getByRole("button", { name: "Praise" }).click();
  await expect(discard).toBeEnabled();
  await panelShots("feedback-unsaved-change-panel-1440");
  await discard.click();
  await expect(discard).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Submit changes" })).toBeDisabled();
});

test("a record's history events have the ⋮ menu too (OPS-84): Report issue and Send feedback, about that event", async () => {
  await openSubmission(ISSUE_TEXT);
  const event = page.locator("[data-history-scroll] [data-history-item]").first();
  await event.getByRole("button", { name: /Actions for this event/ }).click();
  const menu = page.getByRole("dialog", { name: "Event options" });
  await expect(menu.getByRole("link")).toHaveText(["Report issue", "Send feedback"]);
  await expect(menu.getByRole("link", { name: "Report issue" })).toHaveAttribute("href", /^\/issue\?source=%2Fadmin%2Fhistory%3Fevent%3D[^&]+$/);
  await axe();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("the unsaved-changes modal (OPS-145) on a submission: ✕ stays, then Submit changes from the modal", async () => {
  await openSubmission(FEEDBACK_TEXT);
  await page.getByLabel("Decision comment").fill("Useful: keep for the roadmap review.");
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "History" }).click();
  const modal = page.getByRole("dialog", { name: "Leave without submitting?" });
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("button")).toHaveText(["", "Discard changes", "Submit changes"]);
  await expect(modal.locator("svg[data-icon]")).toHaveCount(3);
  await expect(modal.getByRole("button", { name: "Discard changes" }).locator("svg")).toHaveAttribute("data-icon", "release_alert");
  await axe();
  await page.screenshot({ path: join(SHOTS, "feedback-unsaved-modal-1440-dark.png") });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await axe();
  await page.screenshot({ path: join(SHOTS, "feedback-unsaved-modal-1440-light.png") });
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  await modal.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/\/admin\/feedback\/[0-9a-f-]{36}$/);

  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "History" }).click();
  await modal.getByRole("button", { name: "Submit changes" }).click();
  await expect(page).toHaveURL(/\/admin\/history/);
  await expect(page.getByRole("status").filter({ hasText: "Feedback updated" })).toBeVisible();
  // The History page names the submission by its number and kind, linked to it.
  await page.goto("/admin/history?entity=submission");
  const subject = page.locator("[data-history-subject]").first();
  await expect(subject).toHaveText(/^#\d+ · Feedback$/);
  await expect(subject).toHaveAttribute("href", /^\/admin\/feedback\/[0-9a-f-]{36}$/);
  // A visitor's submission is posted anonymously on the History page too (OPS-84), still linked to its record.
  const posted = page.locator("[data-history-item=created] [data-anonymous-post]").first();
  await expect(posted).toHaveText(/^An anonymous (feedback|issue) was posted: #\d+ · (Feedback|Issue)$/);
  await expect(page.locator("[data-history-item=created]").first()).not.toContainText("Public form");
});

test("the AI qualification (ADR 025): suggestions next to the fields, Accept as the admin's edit, Re-run", async () => {
  // The API's fake provider (AI_QUALIFICATION_FIXTURE) answers: 6.5, a comment, "keep", two expertise.
  const text = `Remember the year in the Treasury filters (${RUN}).`;
  await send("feedback", text, ["ux_friction"]);
  await openSubmission(text);
  const field = (label: string) => page.locator(`[data-property="${label}"]`);
  await expect(page.locator("[data-qualification-status]")).toHaveAttribute("data-qualification-status", "done", { timeout: 15_000 });
  await expect(field("AI qualification")).toContainText("claude-haiku-5-5 · prompts v1");
  await expect(field("Bot check")).toContainText("Passed bot check");
  await expect(field("AI significance score")).toContainText("6.5 · Strong");
  // The AI's view of the kind and type is in its comment: no type suggestion, no AI note (client, 2026-12-02).
  await expect(field("AI comment")).toContainText("A clear, genuine submission of the right kind");
  await expect(field("Feedback type").locator("[data-suggestion]")).toHaveCount(0);
  await expect(field("AI note")).toHaveCount(0);
  // The routing suggestion is shown only (client, 2026-12-03); the visitor's pick stays the Feedback type.
  await expect(field("AI routing suggestion")).toContainText("AI suggests Keep");
  await expect(field("AI routing suggestion").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Feedback type" }).getByRole("button", { pressed: true })).toHaveText(["UX friction"]);
  const acceptScore = page.getByRole("button", { name: /^Accept the AI significance score/ });
  await expect(acceptScore).toBeVisible();
  await expect(field("Expertise").locator("[data-suggestion]")).toHaveCount(2);
  await bothThemes("feedback-ai-qualification-1440");
  await page.setViewportSize(TABLET);
  await bothThemes("feedback-ai-qualification-1024");
  await page.setViewportSize(FRAME);

  // Not over unsaved changes.
  await page.getByLabel("Decision comment").fill("Draft.");
  await expect(acceptScore).toBeDisabled();
  await expect(field("AI qualification")).toContainText("Submit or discard your changes to accept a suggestion.");
  await page.getByRole("button", { name: "More options" }).click();
  await page.locator("[data-record-panel]").getByRole("button", { name: "Discard changes" }).click();

  // From the keyboard.
  await acceptScore.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Feedback updated" })).toBeVisible();
  await expect(page.getByLabel("Significance score", { exact: true })).toHaveValue("6.5");
  await expect(field("Significance score")).toContainText("Accepted");
  const addExpertise = field("Expertise")
    .getByRole("button", { name: /^Add the suggested expertise: / })
    .first();
  const expertiseName = ((await addExpertise.getAttribute("aria-label")) ?? "").replace("Add the suggested expertise: ", "");
  await addExpertise.click();
  await expect(field("Expertise").locator("[data-suggestion]").first()).toContainText("Accepted");
  await expect(page.locator('[data-relation-picker="expertise"]')).toContainText(expertiseName);

  // History: the run by "AI qualification", each acceptance by the admin, with its note.
  const history = page.locator("[data-history-scroll]");
  const run = history.locator("[data-history-item=updated]").filter({ hasText: "Suggestions only: an admin decides." });
  await expect(run).toHaveCount(1);
  await expect(run.locator("span.font-bold").first()).toHaveText("AI qualification");
  await expect(history).toContainText("Accepted the AI significance score.");
  await expect(history).toContainText("Accepted an expertise suggested by the AI qualification.");

  await page.getByRole("button", { name: "Re-run qualification" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Qualification queued" })).toBeVisible();
  await expect(page.locator("[data-qualification-status]")).toHaveAttribute("data-qualification-status", "done", { timeout: 15_000 });
  await axe();
});

test("the list tracks the AI's routing suggestions: an optional column and a filter (read-only)", async () => {
  // This run's submissions were all qualified by the fake provider, which suggests keeping them.
  await page.goto(`/admin/feedback?q=${RUN}&filter=routing%3Ais%3Akeep`);
  await expect(rows().first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "AI routing suggestion", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("dialog", { name: "Columns" }).getByRole("button", { name: "AI routing suggestion" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("columnheader", { name: "AI routing suggestion", exact: true })).toBeVisible();
  await expect(rows().first()).toContainText("Keep");
  await bothThemes("feedback-routing-list-1440");
  await page.goto(`/admin/feedback?q=${RUN}&filter=routing%3Ais%3Adiscard`);
  await expect(page.getByText("No submissions match this search or these filters.")).toBeVisible();
  // Back to the default columns for the suites after this one.
  await page.getByRole("button", { name: "Columns" }).click();
  await page.getByRole("dialog", { name: "Columns" }).getByRole("button", { name: "AI routing suggestion" }).click();
  await page.keyboard.press("Escape");
});

test("the admin's New submission and History event menus open the forms with a full page load, and they send (OPS-167)", async () => {
  // Only the script's content is stubbed: the page's real policy still decides whether the browser may load it.
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `window.turnstile = { render(c, o) { this.o = o; return "w"; }, reset() {}, remove() {}, execute() { setTimeout(() => this.o.callback("fixture-pass"), 0); } };`,
    }),
  );
  // The send is answered here: these tests check that it happens, with the visitor's types and a bot check token;
  // the intake's own tests send for real (and the API allows 10 sends per 15 minutes from one address).
  await page.route("**/api/feedback/submissions", (route) => route.fulfill({ status: 201, contentType: "application/json", body: '{"received":true}' }));
  const blocked: string[] = [];
  page.on("console", (message) => /Content Security Policy|Refused to load/i.test(message.text()) && blocked.push(message.text()));
  const sendFromForm = async (kind: "feedback" | "issue", label: string, typeLabel: string, typeKey: string) => {
    expect(await page.evaluate(() => new URL((performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).name).pathname)).toBe(`/${kind}`);
    // Not qualified yet: the form asks for the type itself.
    const picker = page.getByRole("dialog", { name: kind === "issue" ? "Issue type" : "Feedback type" });
    await picker.getByText(typeLabel, { exact: true }).click();
    await picker.getByRole("button", { name: kind === "issue" ? "Report issue" : "Send feedback" }).click();
    await expect(page.locator("main")).toHaveAttribute("data-report-types", typeLabel);
    await page.getByLabel(label).fill(`From the admin (OPS-167, ${RUN}).`);
    const sent = page.waitForRequest((request) => request.url().endsWith("/api/feedback/submissions") && request.method() === "POST");
    const answer = page.waitForResponse((response) => response.url().endsWith("/api/feedback/submissions"));
    await page
      .locator("main")
      .getByRole("button", { name: kind === "issue" ? "Report issue" : "Send feedback" })
      .click();
    expect((await sent).postDataJSON()).toMatchObject({ kind, types: [typeKey], token: "fixture-pass" });
    expect((await answer).status()).toBe(201);
  };

  await page.goto("/admin/feedback");
  await page.getByRole("button", { name: "New submission" }).click();
  await page.getByRole("dialog", { name: "New submission" }).getByRole("link", { name: "Send feedback" }).click();
  await expect(page).toHaveURL(/\/feedback\?source=%2Fadmin%2Ffeedback$/);
  await sendFromForm("feedback", "Your feedback", "Praise", "praise");

  await openSubmission(FEEDBACK_TEXT);
  await page
    .locator("[data-history-scroll] [data-history-item]")
    .first()
    .getByRole("button", { name: /Actions for this event/ })
    .click();
  await page.getByRole("dialog", { name: "Event options" }).getByRole("link", { name: "Report issue" }).click();
  await expect(page).toHaveURL(/\/issue\?source=%2Fadmin%2Fhistory%3Fevent%3D/);
  await sendFromForm("issue", "Your issue report", "Crash", "crash");
  expect(blocked).toEqual([]);
  await page.unroute("https://challenges.cloudflare.com/**");
  await page.unroute("**/api/feedback/submissions");
});

test('"+1" opens the overflow views, so the Archived view is reachable: archive, find it there, restore it', async () => {
  const text = `Archived view check (${RUN}).`;
  await send("issue", text, ["broken_link"]);
  await openSubmission(text);
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Issue archived" })).toBeVisible();

  const more = page.getByRole("button", { name: "1 more views" });
  const archivedOption = page.getByRole("dialog", { name: "More views" }).getByRole("button", { name: "Archived" });
  for (const viewport of [FRAME, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/admin/feedback?q=${encodeURIComponent(text)}`);
    await expect(page.getByText("No submissions match this search or these filters.")).toBeVisible();

    // The keyboard: Enter opens, Escape closes and gives focus back to "+1".
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(archivedOption).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(archivedOption).toBeHidden();
    await expect(more).toBeFocused();

    await more.click();
    // Visible and on top: nothing covers the option (the strip used to cut the panel off).
    await expect(archivedOption).toBeVisible();
    expect(
      await archivedOption.evaluate((button) => {
        const box = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }),
    ).toBe(true);
    await bothThemes(`feedback-more-views-${viewport.width}`);
    await archivedOption.click();
    // A view starts without the search: look for this run's record inside it.
    await expect(page).toHaveURL(/view=archived/);
    await page.getByRole("searchbox", { name: "Search submissions" }).fill(text);
    await expect(rows()).toHaveCount(1);
    await expect(rows().first()).toContainText(text);
  }

  await page.setViewportSize(FRAME);
  await rows().first().getByRole("link").first().click();
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Issue restored" })).toBeVisible();
  await page.goto(`/admin/feedback?q=${encodeURIComponent(text)}`);
  await expect(page.getByRole("group", { name: "Views" }).getByRole("button", { name: "All submissions" })).toHaveAttribute("aria-pressed", "true");
  await expect(rows()).toHaveCount(1);
  await expect(rows().first()).toContainText(text);
});
