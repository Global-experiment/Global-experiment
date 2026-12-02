import { and, eq, inArray } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditEvents } from "../audit/audit.schema.js";
import { CLOCK } from "../common/clock/clock.js";
import { expertiseDomains, expertiseFields, expertiseItems } from "../expertise/expertise.schema.js";
import { signedInAdmin, signedInAs, type SignedInAdmin } from "../testing/admin-session.js";
import { createTestApp, TEST_ORIGIN, type TestApp } from "../testing/test-app.js";
import { submissionExpertiseSuggestions, submissionQualifications } from "./feedback.schema.js";
import { FakeQualificationProvider, type FakeAnswer } from "./qualification/fake.provider.js";
import { ProviderFailure, QUALIFICATION_PROVIDER } from "./qualification/provider.js";
import { QualificationService } from "./qualification/qualification.service.js";
import type { QualificationReply } from "./qualification/reply.js";
import { FIXTURE_PASS_TOKEN } from "./turnstile.service.js";

/**
 * The AI qualification of feedbacks and issues (ADR 025), against a fake provider only: no test calls Anthropic.
 * The clock is the test's, so retries, waits and the daily cap are checked without waiting.
 */

let ipCounter = 0;
const submit = (t: TestApp, overrides: object = {}) =>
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

type Qualification = { status: string; attempts: number; lastError: string | null; run: number | null; [key: string]: unknown };

async function setup(env: NodeJS.ProcessEnv = {}) {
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
      ["Accessibility", "Front-end development", "Visual design"].map((name, index) => ({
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
  return { t, fake, time, owner, expertise, service, latest, get, settled, sent, feed };
}

describe("AI qualification", () => {
  let s: Awaited<ReturnType<typeof setup>>;

  beforeAll(async () => {
    s = await setup();
  });
  afterAll(async () => {
    await s.t.close();
  });
  // Each test starts with nothing due: rows an earlier test left queued would take this test's scripted answers.
  beforeEach(async () => {
    s.fake.reset();
    await s.t.db
      .update(submissionQualifications)
      .set({ status: "failed" })
      .where(inArray(submissionQualifications.status, ["queued", "running"]));
  });

  it("qualifies a new submission in the background and stores every suggestion", async () => {
    const { id, qualification } = await s.sent();
    expect(qualification).toMatchObject({ status: "done", run: 1, attempts: 1, lastError: null, promptVersion: "v1", model: "claude-haiku-5-5" });
    const record = await s.get(id);
    expect(record).toMatchObject({
      translation: null,
      aiSignificanceScore: 6.5,
      aiComment: "A clear, genuine submission; worth a look by the team.",
      botScore: null,
      // The admin's own fields are untouched.
      type: null,
      status: null,
      significanceScore: null,
      expertise: [],
    });
    expect(record.aiNote).toContain("Type: The text describes this kind of submission.");
    expect(record.qualification).toMatchObject({
      suggestedType: { key: "feature_request", label: "Feature request", kind: "feedback" },
      advice: "keep",
      discardReason: null,
      // 6.5 rounds to level 7.
      significanceLevel: "Strong",
    });
    expect(record.qualification.expertise.map((item: { name: string }) => item.name)).toEqual(["Accessibility", "Front-end development"]);
    // One request: every field shares the default model.
    expect(s.fake.requests).toHaveLength(1);
    expect(s.fake.requests[0]).toMatchObject({ model: "claude-haiku-5-5", fields: ["translation", "type", "significance", "comment", "expertise"] });
  });

  it("records the run in History as AI qualification, never as a person", async () => {
    const { id } = await s.sent();
    const [run] = await s.feed(id);
    expect(run).toMatchObject({ action: "updated", actor: { type: "automation", label: "AI qualification" } });
    expect(run!.meta.note).toBe("Suggestions only: an admin decides. Model claude-haiku-5-5, prompts v1.");
    expect(run!.changes.map((change) => change.field)).toEqual(["suggestedType", "aiSignificanceScore", "aiComment", "advice", "suggestedExpertise", "aiNote"]);
  });

  it("never makes the visitor wait for the model", async () => {
    let release!: (answer: FakeAnswer) => void;
    s.fake.answer({ held: new Promise<FakeAnswer>((resolve) => (release = resolve)) });
    await submit(s.t).expect(201);
    const { id } = await s.latest();
    await s.settled(id, ["running"]);
    release({ reply: {} });
    // An empty reply is invalid: nothing of it is stored, and it is tried again later.
    expect(await s.settled(id)).toMatchObject({ status: "queued", lastError: "invalid_reply" });
    expect((await s.get(id)).aiComment).toBeNull();
  });

  it("sends only the text, kind, picks, page path and locale, without emails or phone numbers", async () => {
    const { id } = await s.sent({
      kind: "issue",
      types: ["functional_bug"],
      message: "The menu is broken. Write to jane.doe@example.org or call +41 79 123 45 67. Seen on 2026-12-02.",
      sourcePage: "/treasury?year=2026&ref=newsletter",
      locale: "de-CH",
    });
    const [sentRequest] = s.fake.requests;
    expect(sentRequest!.user).toContain("Write to [email removed] or call [phone removed]. Seen on 2026-12-02.");
    expect(sentRequest!.user).not.toMatch(/jane|example\.org|123 45 67|newsletter|year=/);
    expect(sentRequest!.user).toContain("Sent as: Issue\nVisitor's picks: Functional bug\nSource page: /treasury\nLocale: de-CH");
    // The stored text is the visitor's, unchanged.
    const record = await s.get(id);
    expect(record.body).toContain("jane.doe@example.org");
    expect(record.aiNote).toContain("Contact details were removed from the text before it was sent.");
    // The types offered are the issue's, the expertise is coded (no ids leave).
    expect(sentRequest!.system).toContain("## Issue types (key: label — description)\n- functional_bug: Functional bug");
    expect(sentRequest!.system).not.toContain("- feature_request: Feature request");
    expect(sentRequest!.system).toContain("- E1: Technology › Interfaces › Accessibility");
    expect(sentRequest!.system).not.toContain(s.expertise[0]!.id);
  });

  it("refuses an invalid reply, stores nothing of it, and tries again after 1 minute", async () => {
    const { id, qualification } = await s.sent({}, [{ text: "not JSON at all" }]);
    expect(qualification).toMatchObject({ status: "queued", attempts: 1, lastError: "invalid_reply" });
    const record = await s.get(id);
    expect([record.aiComment, record.aiSignificanceScore, record.qualification.suggestedType]).toEqual([null, null, null]);
    // Not due yet.
    await s.service.drain();
    expect((await s.get(id)).qualification.attempts).toBe(1);
    s.time.advance(60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "done", attempts: 2, lastError: null });
  });

  it("refuses a reply outside the limits: a score over 10, a comment over 500, a type of the other kind", async () => {
    for (const reply of [
      { significance: { score: 10.5, reason: "Too high." } },
      { comment: { text: "x".repeat(501), advice: "keep", discardReason: null, reason: "Too long." } },
      { type: { key: "crash", reason: "An issue type on a feedback." } },
    ]) {
      s.fake.reset();
      const { qualification } = await s.sent({}, [{ text: JSON.stringify({ ...defaultLike(), ...reply }) }]);
      expect(qualification).toMatchObject({ status: "queued", lastError: "invalid_reply" });
    }
  });

  it("gives up after the last attempt, with the error's code", async () => {
    const timeout = { failure: new ProviderFailure("timeout") };
    const { id } = await s.sent({}, [timeout, timeout, timeout]);
    s.time.advance(60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "queued", attempts: 2, lastError: "timeout" });
    s.time.advance(5 * 60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "failed", attempts: 3, lastError: "timeout" });
  });

  it("fails at once when the provider refuses or rejects the request", async () => {
    const { qualification } = await s.sent({}, [{ failure: new ProviderFailure("refused") }]);
    expect(qualification).toMatchObject({ status: "failed", attempts: 1, lastError: "refused" });
  });

  it("queues again a run a restart cut off, and ignores the cut-off worker's late reply", async () => {
    let release!: (answer: FakeAnswer) => void;
    s.fake.answer({ held: new Promise<FakeAnswer>((resolve) => (release = resolve)) });
    await submit(s.t).expect(201);
    const { id } = await s.latest();
    await s.settled(id, ["running"]);
    // Ten minutes later, the worker is presumed gone (a restart): the next run queues the row again.
    s.time.advance(11 * 60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "queued", attempts: 1, lastError: "interrupted" });
    // The old worker's reply comes after all: the row moved on, so nothing is stored.
    release({ reply: defaultLike() });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await s.get(id)).qualification).toMatchObject({ status: "queued", attempts: 1 });
    expect((await s.get(id)).aiComment).toBeNull();
    s.time.advance(60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "done", attempts: 2 });
  });

  describe("accepting suggestions", () => {
    let id: string;

    beforeAll(async () => {
      ({ id } = await s.sent());
    });

    it("accepts the type, the score and an expertise, each as the admin's own edit in History", async () => {
      const typed = (await s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "type" }).expect(200)).body;
      expect(typed.type).toEqual({ key: "feature_request", label: "Feature request" });
      const scored = (await s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "significance" }).expect(200)).body;
      expect(scored.significanceScore).toBe(6.5);
      const [suggested] = scored.qualification.expertise;
      const linked = (await s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "expertise", expertiseId: suggested.id }).expect(200))
        .body;
      expect(linked.expertise.map((item: { id: string }) => item.id)).toEqual([suggested.id]);

      const events = (await s.feed(id)).filter((event) => event.actor.type === "admin");
      expect(events.map((event) => [event.changes.map((change) => change.field), event.meta.note])).toEqual([
        [["expertise"], "Accepted an expertise suggested by the AI qualification."],
        [["significanceScore"], "Accepted the AI significance score."],
        [["type"], "Accepted the AI qualification's suggested type."],
      ]);
    });

    it("refuses what isn't suggested, already linked, or a 'keep' advice", async () => {
      const record = await s.get(id);
      const accept = (body: object) => s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, body);
      await accept({ suggestion: "expertise", expertiseId: record.qualification.expertise[0].id }).expect(400);
      await accept({ suggestion: "expertise", expertiseId: s.expertise[2]!.id }).expect(400);
      await accept({ suggestion: "advice" }).expect(400);
      await accept({ suggestion: "type", expertiseId: s.expertise[0]!.id }).expect(400);
      await accept({ suggestion: "everything" }).expect(400);
    });

    it("applies the advice: a discard sets Discarded, a reclassification changes the kind", async () => {
      const discard = { comment: { text: null, advice: "discard", discardReason: "spam", reason: "Advertising." } } as const;
      const spam = await s.sent({ message: "Buy cheap watches at www.example.com" }, [{ reply: { ...defaultLike(), ...discard } }]);
      expect((await s.get(spam.id)).qualification).toMatchObject({ advice: "discard", discardReason: "spam" });
      const discarded = (await s.owner.post(`/api/admin/feedback/${spam.id}/qualification/accept`, { suggestion: "advice" }).expect(200)).body;
      expect(discarded.status).toEqual({ key: "discarded", label: "Discarded" });

      const toIssue = { comment: { text: "Reports a fault.", advice: "issue", discardReason: null, reason: "Describes a fault." } } as const;
      const fault = await s.sent({ message: "The donate button does nothing." }, [{ reply: { ...defaultLike(), ...toIssue } }]);
      const moved = (await s.owner.post(`/api/admin/feedback/${fault.id}/qualification/accept`, { suggestion: "advice" }).expect(200)).body;
      expect(moved.kind).toBe("issue");
      // The suggested feedback type no longer fits the new kind.
      await s.owner.post(`/api/admin/feedback/${fault.id}/qualification/accept`, { suggestion: "type" }).expect(400);
    });

    it("needs feedback.update to accept", async () => {
      const reader = await signedInAs(s.t, "communication");
      await reader.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "significance" }).expect(403);
    });
  });

  describe("running again", () => {
    it("needs feedback.qualify, adds a new run and keeps the earlier one's suggestions", async () => {
      const { id } = await s.sent();
      const reader = await signedInAs(s.t, "communication");
      await reader.post(`/api/admin/feedback/${id}/qualification/run`).expect(403);
      const outsider = await signedInAs(s.t, "treasury");
      await outsider.post(`/api/admin/feedback/${id}/qualification/run`).expect(403);

      const moderator: SignedInAdmin = await signedInAs(s.t, "moderation");
      const queued = (await moderator.post(`/api/admin/feedback/${id}/qualification/run`).expect(200)).body;
      expect(queued.qualification).toMatchObject({ run: 2, attempts: 0 });
      const done = await s.settled(id);
      expect(done).toMatchObject({ status: "done", run: 2, attempts: 1 });
      const kept = await s.t.db.select().from(submissionExpertiseSuggestions).where(eq(submissionExpertiseSuggestions.submissionId, id));
      expect(kept.map((row) => row.run).sort()).toEqual([1, 1, 2, 2]);
    });

    it("refuses a second run while one is queued", async () => {
      const { id } = await s.sent({}, [{ failure: new ProviderFailure("rate_limited") }]);
      await s.owner.post(`/api/admin/feedback/${id}/qualification/run`).expect(409);
    });
  });
});

describe("AI qualification limits", () => {
  it("stops at the daily cap and carries on the next day", async () => {
    const s = await setup({ AI_QUALIFICATION_DAILY_CAP: "2" });
    try {
      const first = await s.sent();
      const second = await s.sent();
      await submit(s.t).expect(201);
      const third = (await s.latest()).id as string;
      await s.service.drain();
      expect([first.qualification.status, second.qualification.status]).toEqual(["done", "done"]);
      expect((await s.get(third)).qualification).toMatchObject({ status: "queued", attempts: 0 });
      expect(s.fake.requests).toHaveLength(2);
      s.time.set("2026-12-03T00:00:30Z");
      await s.service.drain();
      expect((await s.get(third)).qualification.status).toBe("done");
    } finally {
      await s.t.close();
    }
  });

  it("asks a field with a model of its own in a request of its own", async () => {
    const s = await setup({ AI_QUALIFICATION_MODEL_TRANSLATION: "claude-sonnet-5-5" });
    try {
      const { qualification } = await s.sent();
      expect(s.fake.requests.map((sent) => [sent.model, sent.fields])).toEqual([
        ["claude-sonnet-5-5", ["translation"]],
        ["claude-haiku-5-5", ["type", "significance", "comment", "expertise"]],
      ]);
      expect(qualification.model).toBe("translation: claude-sonnet-5-5; type, significance, comment, expertise: claude-haiku-5-5");
    } finally {
      await s.t.close();
    }
  });
});

describe("AI qualification turned off (the default)", () => {
  let t: TestApp;
  let owner: SignedInAdmin;
  const fake = new FakeQualificationProvider();

  beforeAll(async () => {
    t = await createTestApp({ TRUST_PROXY_HOPS: "1", TURNSTILE_FIXTURE: "1" }, [{ provide: QUALIFICATION_PROVIDER, useValue: fake }]);
    owner = await signedInAdmin(t);
  });
  afterAll(async () => {
    await t.close();
  });

  it("queues nothing, sends nothing, and says so on the record", async () => {
    await submit(t).expect(201);
    const [item] = (await owner.get("/api/admin/feedback?pageSize=1").expect(200)).body.items;
    expect(item.qualification).toMatchObject({ status: "off", run: null, suggestedType: null, expertise: [] });
    expect(await t.db.select().from(submissionQualifications)).toEqual([]);
    expect((await t.app.get(QualificationService).drain()).processed).toBe(0);
    expect(fake.requests).toEqual([]);
    const conflict = await owner.post(`/api/admin/feedback/${item.id}/qualification/run`).expect(409);
    expect(conflict.body.error.message).toBe("AI qualification is turned off.");
    const runs = await t.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.entityId, item.id), eq(auditEvents.actorLabel, "AI qualification")));
    expect(runs).toEqual([]);
  });
});

/** A valid reply for a feedback, for tests that replace one field of it. */
function defaultLike(): Required<QualificationReply> {
  return {
    translation: { result: "already_english", text: null },
    type: { key: "feature_request", reason: "Asks for something new." },
    significance: { score: 5, reason: "Moderate." },
    comment: { text: "Fine.", advice: "keep", discardReason: null, reason: "Genuine." },
    expertise: { entries: [] },
  };
}
