import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { qualificationApp, validReply } from "../testing/qualification-app.js";

/**
 * The AI qualification's advice (ADR 025): keep, make it a feedback, make it an issue, or discard (with a reason).
 * Pending the client's answer, so it has its own field, column, screen block and tests: removing it removes this
 * file with it.
 */
describe("AI qualification advice", () => {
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

  it("is asked as a field of its own and stored with its reason", async () => {
    const spam = { ...validReply(), advice: { advice: "discard", discardReason: "spam" } } as const;
    const { id } = await s.sent({ message: "Buy cheap watches at www.example.com" }, [{ reply: spam }]);
    expect(s.fake.requests[0]!.system).toContain("## advice");
    expect((await s.get(id)).qualification).toMatchObject({ advice: "discard", discardReason: "spam" });
    const [run] = await s.feed(id);
    expect(run!.changes.find((change) => change.field === "advice")).toMatchObject({ before: null, after: { key: "discard", label: "Discard (spam)" } });
  });

  it("refuses a discard without its reason, a reason without a discard, and an unknown advice", async () => {
    for (const advice of [
      { advice: "discard", discardReason: null },
      { advice: "keep", discardReason: "spam" },
      { advice: "delete", discardReason: null },
    ]) {
      await s.reset();
      const { qualification } = await s.sent({}, [{ text: JSON.stringify({ ...validReply(), advice }) }]);
      expect(qualification).toMatchObject({ status: "queued", lastError: "invalid_reply" });
    }
  });

  it("applies a discard as Discarded, and a reclassification as the new kind, each as the admin's edit", async () => {
    const discard = { ...validReply(), advice: { advice: "discard", discardReason: "spam" } } as const;
    const spam = await s.sent({ message: "Buy cheap watches at www.example.com" }, [{ reply: discard }]);
    const discarded = (await s.owner.post(`/api/admin/feedback/${spam.id}/qualification/accept`, { suggestion: "advice" }).expect(200)).body;
    expect(discarded.status).toEqual({ key: "discarded", label: "Discarded" });

    const toIssue = { ...validReply(), advice: { advice: "issue", discardReason: null } } as const;
    const fault = await s.sent({ message: "The donate button does nothing." }, [{ reply: toIssue }]);
    const moved = (await s.owner.post(`/api/admin/feedback/${fault.id}/qualification/accept`, { suggestion: "advice" }).expect(200)).body;
    expect(moved.kind).toBe("issue");
    const [edit] = (await s.feed(fault.id)).filter((event) => event.actor.type === "admin");
    expect(edit!.meta.note).toBe("Applied the AI qualification's advice.");
  });

  it("has nothing to apply when the advice is to keep it", async () => {
    const { id } = await s.sent();
    await s.owner.post(`/api/admin/feedback/${id}/qualification/accept`, { suggestion: "advice" }).expect(400);
  });
});
