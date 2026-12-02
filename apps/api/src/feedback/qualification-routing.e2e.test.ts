import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { qualificationApp, validReply } from "../testing/qualification-app.js";

/**
 * The AI qualification's routing suggestion (ADR 025): keep, move to feedback, move to issue, or discard (with a
 * reason). A suggestion only (client, 2026-12-03): shown on the record and in the list, never applied, so the
 * kind and type stay what the visitor chose until an admin changes them. It has its own field, column, screen
 * block and tests: removing it removes this file with it.
 */
describe("AI routing suggestion", () => {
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

  const spam = { ...validReply(), advice: { advice: "discard", discardReason: "spam" } } as const;
  const toIssue = { ...validReply(), advice: { advice: "issue", discardReason: null } } as const;

  it("is asked as a field of its own and stored with its reason, under its own name in History", async () => {
    const { id } = await s.sent({ message: "Buy cheap watches at www.example.com" }, [{ reply: spam }]);
    expect(s.fake.requests[0]!.system).toContain("## advice");
    expect(s.fake.requests[0]!.system).toContain("This is only shown to the admins; it changes nothing");
    expect((await s.get(id)).qualification).toMatchObject({ advice: "discard", discardReason: "spam" });
    const [run] = await s.feed(id);
    expect(run!.changes.find((change) => change.field === "advice")).toMatchObject({
      label: "AI routing suggestion",
      before: null,
      after: { key: "discard", label: "Discard (spam)" },
    });
  });

  it("refuses a discard without its reason, a reason without a discard, and an unknown suggestion", async () => {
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

  it("is never applied: no kind, type or status changes, and nothing to accept", async () => {
    const fault = await s.sent({ message: "The donate button does nothing.", types: ["enhancement"] }, [{ reply: toIssue }]);
    const record = await s.get(fault.id);
    expect(record.qualification.advice).toBe("issue");
    expect(record).toMatchObject({ kind: "feedback", submittedKind: "feedback", type: null, status: null });
    expect(record.pickedTypes).toEqual([{ key: "enhancement", label: "Enhancement" }]);
    await s.owner.post(`/api/admin/feedback/${fault.id}/qualification/accept`, { suggestion: "advice" }).expect(400);
    // The admin still changes the kind by hand, as before.
    expect((await s.owner.patch(`/api/admin/feedback/${fault.id}`, { kind: "issue" }).expect(200)).body.kind).toBe("issue");
  });

  it("filters the list by the AI's routing suggestion", async () => {
    const discarded = await s.sent({ message: "Visit my shop!" }, [{ reply: spam }]);
    const moved = await s.sent({ message: "The search crashes." }, [{ reply: toIssue }]);
    const ids = async (query: string) =>
      (await s.owner.get(`/api/admin/feedback?${query}&pageSize=100`).expect(200)).body.items.map((row: { id: string }) => row.id) as string[];
    expect(await ids("filter=routing:is:discard")).toContain(discarded.id);
    expect(await ids("filter=routing:is:discard")).not.toContain(moved.id);
    expect(await ids("filter=routing:is:issue")).toContain(moved.id);
    expect(await ids("filter=routing:is:issue")).not.toContain(discarded.id);
    expect(await ids("filter=routing:is_empty")).not.toContain(moved.id);
    await s.owner.get("/api/admin/feedback?filter=routing:is:delete").expect(400);
  });
});
