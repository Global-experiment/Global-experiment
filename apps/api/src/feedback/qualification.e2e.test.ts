import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditEvents } from "../audit/audit.schema.js";
import { signedInAdmin, signedInAs, type SignedInAdmin } from "../testing/admin-session.js";
import { qualificationApp, submit, validReply } from "../testing/qualification-app.js";
import { createTestApp, type TestApp } from "../testing/test-app.js";
import { submissionExpertiseSuggestions, submissionQualifications } from "./feedback.schema.js";
import { FakeQualificationProvider, type FakeAnswer } from "./qualification/fake.provider.js";
import { ProviderFailure, QUALIFICATION_PROVIDER } from "./qualification/provider.js";
import { QualificationService } from "./qualification/qualification.service.js";

/**
 * The AI qualification of feedbacks and issues (ADR 025), against a fake provider only: no test calls Anthropic.
 * The clock is the test's, so retries, waits and the daily cap are checked without waiting. The advice (pending
 * the client) has its own tests: qualification-advice.e2e.test.ts.
 */
describe("AI qualification", () => {
  let s: Awaited<ReturnType<typeof qualificationApp>>;

  beforeAll(async () => {
    s = await qualificationApp();
  });
  afterAll(async () => {
    await s.t.close();
  });
  beforeEach(async () => {
    await s.reset();
  });

  it("qualifies a new submission in the background and stores the suggestions, never the AI note", async () => {
    const { id, qualification } = await s.sent();
    expect(qualification).toMatchObject({ status: "done", run: 1, attempts: 1, lastError: null, promptVersion: "v1", model: "claude-haiku-5-5" });
    const record = await s.get(id);
    expect(record).toMatchObject({
      translation: null,
      aiSignificanceScore: 6.5,
      aiComment: "A clear, genuine submission of the right kind; worth a look by the team.",
      // The client removed the AI note: the column stays, unused.
      aiNote: null,
      botScore: null,
      // The admin's own fields are untouched.
      type: null,
      status: null,
      significanceScore: null,
      expertise: [],
    });
    // 6.5 rounds to level 7. No type suggestion: the AI's view of the type is in its comment.
    expect(record.qualification).toMatchObject({ significanceLevel: "Strong" });
    expect(record.qualification).not.toHaveProperty("suggestedType");
    expect(record.qualification.expertise.map((item: { name: string }) => item.name)).toEqual(["Accessibility", "Content design"]);
    // One request: every field shares the default model.
    expect(s.fake.requests).toHaveLength(1);
    expect(s.fake.requests[0]).toMatchObject({ model: "claude-haiku-5-5", fields: ["translation", "significance", "comment", "advice", "expertise"] });
  });

  it("records the run in History as AI qualification, never as a person", async () => {
    const { id } = await s.sent();
    const [run] = await s.feed(id);
    expect(run).toMatchObject({ action: "updated", actor: { type: "automation", label: "AI qualification" } });
    expect(run!.meta.note).toBe("Suggestions only: an admin decides. Model claude-haiku-5-5, prompts v1.");
    expect(run!.changes.map((change) => change.field)).toEqual(["aiSignificanceScore", "aiComment", "advice", "suggestedExpertise"]);
  });

  it("gives the comment the kind's types, for its opinion on the type", async () => {
    await s.sent({ kind: "issue", types: ["functional_bug"] });
    const [sent] = s.fake.requests;
    expect(sent!.system).toContain("## Issue types (key: label — description)\n- functional_bug: Functional bug");
    expect(sent!.system).toContain("which type from the list below fits it best");
    expect(sent!.system).not.toContain("- feature_request: Feature request");
  });

  it("suggests as many expertise as the AI finds, in its order", async () => {
    const entries = ["E5", "E1", "E3", "E2"].map((code) => ({ code, reason: `Needed (${code}).` }));
    const { id } = await s.sent({}, [{ reply: { ...validReply(), expertise: { entries } } }]);
    const suggested = (await s.get(id)).qualification.expertise as { name: string; reason: string }[];
    // E1… follow the names' order: Accessibility, Content design, Front-end development, Localisation, Visual design.
    expect(suggested.map((item) => item.name)).toEqual(["Visual design", "Accessibility", "Front-end development", "Content design"]);
    expect(suggested[0]!.reason).toBe("Needed (E5).");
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
    const [sent] = s.fake.requests;
    expect(sent!.user).toContain("Write to [email removed] or call [phone removed]. Seen on 2026-12-02.");
    expect(sent!.user).not.toMatch(/jane|example\.org|123 45 67|newsletter|year=/);
    expect(sent!.user).toContain("Sent as: Issue\nVisitor's picks: Functional bug\nSource page: /treasury\nLocale: de-CH");
    // The stored text is the visitor's, unchanged; the expertise is sent coded (no ids leave).
    expect((await s.get(id)).body).toContain("jane.doe@example.org");
    expect(sent!.system).toContain("- E1: Technology › Interfaces › Accessibility");
    expect(sent!.system).not.toContain(s.expertise[0]!.id);
  });

  it("refuses an invalid reply, stores nothing of it, and tries again after 1 minute", async () => {
    const { id, qualification } = await s.sent({}, [{ text: "not JSON at all" }]);
    expect(qualification).toMatchObject({ status: "queued", attempts: 1, lastError: "invalid_reply" });
    const record = await s.get(id);
    expect([record.aiComment, record.aiSignificanceScore, record.qualification.expertise]).toEqual([null, null, []]);
    // Not due yet.
    await s.service.drain();
    expect((await s.get(id)).qualification.attempts).toBe(1);
    s.time.advance(60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "done", attempts: 2, lastError: null });
  });

  it("keeps a comment of up to 3,000 characters, in the database too", async () => {
    const { id } = await s.sent({}, [{ reply: { ...validReply(), comment: { text: "x".repeat(3000) } } }]);
    expect((await s.get(id)).aiComment).toHaveLength(3000);
  });

  it("stores a translation that names its language, and refuses one that doesn't", async () => {
    const german = { result: "translated", text: "Translated from German: The filters forget the year." } as const;
    const { id } = await s.sent({ message: "Die Filter vergessen das Jahr.", locale: "de-CH" }, [{ reply: { ...validReply(), translation: german } }]);
    expect((await s.get(id)).translation).toBe("Translated from German: The filters forget the year.");
    await s.reset();
    const bare = { result: "translated", text: "The filters forget the year." } as const;
    const { qualification } = await s.sent({ message: "Die Filter vergessen das Jahr." }, [{ reply: { ...validReply(), translation: bare } }]);
    expect(qualification).toMatchObject({ status: "queued", lastError: "invalid_reply" });
  });

  it("never changes what the visitor sent or what an admin set", async () => {
    const { id } = await s.sent({ kind: "issue", types: ["functional_bug", "crash"], message: "The menu crashes.", sourcePage: "/treasury", locale: "fr-CH" });
    const own = { typeKey: "crash", statusKey: "roadmap_item", significanceScore: 3.2, decisionComment: "Seen.", expertiseIds: [s.expertise[4]!.id] };
    await s.owner.patch(`/api/admin/feedback/${id}`, own).expect(200);
    const before = await s.get(id);
    // A new run that disagrees on everything: another kind, a high score, other expertise.
    const entries = ["E1", "E2", "E3"].map((code) => ({ code, reason: "Needed." }));
    const disagreeing = { ...validReply(), significance: { score: 9.9 }, advice: { advice: "feedback", discardReason: null }, expertise: { entries } } as const;
    s.fake.answer({ reply: disagreeing });
    await s.owner.post(`/api/admin/feedback/${id}/qualification/run`).expect(200);
    await s.settled(id);
    const after = await s.get(id);
    expect(after.qualification).toMatchObject({ status: "done", run: 2, advice: "feedback" });
    const kept = (record: Record<string, unknown>) => {
      const {
        kind,
        submittedKind,
        body,
        pickedTypes,
        sourcePage,
        locale,
        submittedAt,
        type,
        status,
        significanceScore,
        decisionComment,
        expertise,
        updatedAt,
      } = record;
      return {
        kind,
        submittedKind,
        body,
        pickedTypes,
        sourcePage,
        locale,
        submittedAt,
        type,
        status,
        significanceScore,
        decisionComment,
        expertise,
        updatedAt,
      };
    };
    expect(kept(after)).toEqual(kept(before));
    expect(after.aiSignificanceScore).toBe(9.9);
  });

  it("refuses a reply outside the limits: a score over 10, a comment over 3,000 characters, an expertise not sent", async () => {
    for (const change of [
      { significance: { score: 10.5 } },
      { comment: { text: "x".repeat(3001) } },
      { expertise: { entries: [{ code: "E99", reason: "Not in the list." }] } },
    ]) {
      await s.reset();
      const { qualification } = await s.sent({}, [{ text: JSON.stringify({ ...validReply(), ...change }) }]);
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
    release({ reply: validReply() });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await s.get(id)).qualification).toMatchObject({ status: "queued", attempts: 1 });
    expect((await s.get(id)).aiComment).toBeNull();
    s.time.advance(60_000);
    await s.service.drain();
    expect((await s.get(id)).qualification).toMatchObject({ status: "done", attempts: 2 });
  });

  describe("accepting suggestions", () => {
    it("accepts the score and an expertise, each as the admin's own edit in History", async () => {
      const { id } = await s.sent();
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
      ]);
    });

    it("only adds expertise: the admin's own stay as they are, in their order", async () => {
      const { id } = await s.sent();
      const own = [s.expertise[4]!.id, s.expertise[2]!.id];
      await s.owner.patch(`/api/admin/feedback/${id}`, { expertiseIds: own }).expect(200);
      const suggested = (await s.get(id)).qualification.expertise as { id: string }[];
      const after = (
        await s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "expertise", expertiseId: suggested[1]!.id }).expect(200)
      ).body;
      expect(after.expertise.map((item: { id: string }) => item.id)).toEqual([...own, suggested[1]!.id]);
      // An expertise the admin already has isn't added twice.
      await s.owner.patch(`/api/admin/feedback/${id}`, { expertiseIds: [...own, suggested[0]!.id] }).expect(200);
      await s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "expertise", expertiseId: suggested[0]!.id }).expect(400);
    });

    it("refuses a type, what isn't suggested, and an unknown suggestion", async () => {
      const { id } = await s.sent();
      const accept = (body: object) => s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, body);
      await accept({ suggestion: "type" }).expect(400);
      await accept({ suggestion: "expertise", expertiseId: s.expertise[1]!.id }).expect(400);
      await accept({ suggestion: "significance", expertiseId: s.expertise[0]!.id }).expect(400);
      await accept({ suggestion: "everything" }).expect(400);
    });

    it("needs feedback.update to accept", async () => {
      const { id } = await s.sent();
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
      expect(await s.settled(id)).toMatchObject({ status: "done", run: 2, attempts: 1 });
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
    const s = await qualificationApp({ AI_QUALIFICATION_DAILY_CAP: "2" });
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
    const s = await qualificationApp({ AI_QUALIFICATION_MODEL_TRANSLATION: "claude-sonnet-5-5" });
    try {
      const { qualification } = await s.sent();
      expect(s.fake.requests.map((sent) => [sent.model, sent.fields])).toEqual([
        ["claude-sonnet-5-5", ["translation"]],
        ["claude-haiku-5-5", ["significance", "comment", "advice", "expertise"]],
      ]);
      expect(qualification.model).toBe("translation: claude-sonnet-5-5; significance, comment, advice, expertise: claude-haiku-5-5");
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
    expect(item.qualification).toMatchObject({ status: "off", run: null, advice: null, expertise: [] });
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
