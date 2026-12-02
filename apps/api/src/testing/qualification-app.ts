import { eq, inArray } from "drizzle-orm";
import request from "supertest";
import { CLOCK } from "../common/clock/clock.js";
import { expertiseDomains, expertiseFields, expertiseItems } from "../expertise/expertise.schema.js";
import { submissionQualifications } from "../feedback/feedback.schema.js";
import { FakeQualificationProvider, type FakeAnswer } from "../feedback/qualification/fake.provider.js";
import { QUALIFICATION_PROVIDER } from "../feedback/qualification/provider.js";
import { QualificationService } from "../feedback/qualification/qualification.service.js";
import type { QualificationReply } from "../feedback/qualification/reply.js";
import { FIXTURE_PASS_TOKEN } from "../feedback/turnstile.service.js";
import { signedInAdmin } from "./admin-session.js";
import { createTestApp, TEST_ORIGIN, type TestApp } from "./test-app.js";

/**
 * The AI qualification's API tests (ADR 025): an app with the AI on, a fake provider (no test calls Anthropic), a
 * clock the test moves, and made-up expertise. Shared by the qualification tests and the advice's own tests.
 */

let ipCounter = 0;
export const submit = (t: TestApp, overrides: object = {}) =>
  request(t.app.getHttpServer())
    .post("/api/feedback/submissions")
    .set("x-forwarded-for", `198.51.100.${++ipCounter % 250}`)
    .set("origin", TEST_ORIGIN)
    .send({
      kind: "feedback",
      message: "The Treasury filters could remember the year.",
      types: ["enhancement"],
      sourcePage: "/treasury?year=2026",
      locale: "en-GB",
      token: FIXTURE_PASS_TOKEN,
      ...overrides,
    });

/** A clock the test moves. */
function testClock(start = "2026-12-02T10:00:00Z") {
  let now = new Date(start);
  return {
    clock: () => new Date(now),
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    set: (iso: string) => {
      now = new Date(iso);
    },
  };
}

export type Qualification = { status: string; attempts: number; lastError: string | null; run: number | null; [key: string]: unknown };

/** A valid reply for a feedback, for tests that replace one field of it. */
export function validReply(): Required<QualificationReply> {
  return {
    translation: { result: "already_english", text: null },
    significance: { score: 5 },
    comment: { text: "Fine." },
    advice: { advice: "keep", discardReason: null },
    expertise: { entries: [] },
  };
}

export async function qualificationApp(env: NodeJS.ProcessEnv = {}) {
  const fake = new FakeQualificationProvider();
  const time = testClock();
  const t = await createTestApp({ TRUST_PROXY_HOPS: "1", TURNSTILE_FIXTURE: "1", AI_QUALIFICATION_ENABLED: "1", ...env }, [
    { provide: QUALIFICATION_PROVIDER, useValue: fake },
    { provide: CLOCK, useValue: time.clock },
  ]);
  const owner = await signedInAdmin(t);
  const [domain] = await t.db.insert(expertiseDomains).values({ name: "Technology", stableId: "domain.09.technology", statusKey: "active" }).returning();
  const [field] = await t.db
    .insert(expertiseFields)
    .values({ name: "Interfaces", domainId: domain!.id, stableId: "field.09.01.interfaces", statusKey: "active" })
    .returning();
  const expertise = await t.db
    .insert(expertiseItems)
    .values(
      ["Accessibility", "Front-end development", "Visual design", "Content design", "Localisation"].map((name, index) => ({
        name,
        fieldId: field!.id,
        stableId: `09.01.item_${index + 1}`,
        statusKey: "active",
      })),
    )
    .returning({ id: expertiseItems.id, name: expertiseItems.name });
  const service = t.app.get(QualificationService);
  const latest = async () => (await owner.get("/api/admin/feedback?pageSize=1").expect(200)).body.items[0];
  const get = async (id: string) => (await owner.get(`/api/admin/feedback/${id}`).expect(200)).body;
  /**
   * Waits for the background job (in-process: it runs right after the send) to leave the submission alone. It reads
   * the row itself, so the waiting never counts against the admin API's rate limit; then returns the record's view.
   */
  const settled = async (id: string, statuses = ["done", "failed", "queued"]) => {
    for (let tries = 0; tries < 500; tries += 1) {
      const [row] = await t.db.select().from(submissionQualifications).where(eq(submissionQualifications.submissionId, id));
      if (row && statuses.includes(row.status) && !(row.status === "queued" && row.attempts === 0)) return (await get(id)).qualification as Qualification;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("The qualification didn't settle.");
  };
  /** Sends a submission and waits until its first attempt is over. */
  const sent = async (overrides: object = {}, answers: FakeAnswer[] = []) => {
    fake.answer(...answers);
    await submit(t, overrides).expect(201);
    const item = await latest();
    return { id: item.id as string, qualification: await settled(item.id) };
  };
  const feed = async (id: string) =>
    (await owner.get(`/api/admin/history/submission/${id}`).expect(200)).body.items as {
      action: string;
      actor: { type: string; label: string };
      changes: { field: string; before: unknown; after: unknown }[];
      meta: Record<string, unknown>;
    }[];
  /** Each test starts with nothing due: rows an earlier test left queued would take its scripted answers. */
  const reset = async () => {
    fake.reset();
    await t.db
      .update(submissionQualifications)
      .set({ status: "failed" })
      .where(inArray(submissionQualifications.status, ["queued", "running"]));
  };
  return { t, fake, time, owner, expertise, service, latest, get, settled, sent, feed, reset };
}
