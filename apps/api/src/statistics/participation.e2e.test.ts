import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOCK } from "../common/clock/clock.js";
import { submissions, type SubmissionKind } from "../feedback/feedback.schema.js";
import { createTestApp, type TestApp } from "../testing/test-app.js";
import { STATISTICS_SCOPE } from "./statistics.config.js";

const ok = (value: number) => ({ status: "ok", value, unit: "count" });
const SUPPRESSED = { status: "suppressed", value: null, unit: "count", reason: "below_threshold" };

interface Sent {
  submittedKind: SubmissionKind;
  /** Now, after an admin's reclassification. */
  kind?: SubmissionKind;
  at: string;
  archived?: boolean;
}

async function seed(t: TestApp, rows: Sent[]) {
  await t.db.insert(submissions).values(
    rows.map((row) => ({
      kind: row.kind ?? row.submittedKind,
      submittedKind: row.submittedKind,
      body: "Made-up test submission.",
      submittedAt: new Date(row.at),
      archivedAt: row.archived ? new Date(row.at) : null,
    })),
  );
}

describe("public Statistics: feedbacks and issues submitted", () => {
  let t: TestApp;
  let now = new Date("2026-12-14T09:00:00Z"); // Monday 14 December, 10:00 in Zurich
  const get = (path: string) => request(t.app.getHttpServer()).get(path).expect(200);

  beforeAll(async () => {
    t = await createTestApp({}, [{ provide: CLOCK, useValue: () => now }]);
    await seed(t, [
      { submittedKind: "feedback", at: "2026-12-01T10:00:00Z" },
      // Archived (how a record is removed): never counted, in any total, sheet or best period.
      { submittedKind: "feedback", at: "2026-12-02T10:00:00Z", archived: true },
      { submittedKind: "issue", at: "2026-12-02T11:00:00Z", archived: true },
      { submittedKind: "feedback", at: "2026-12-03T10:00:00Z" },
      // Sent as a feedback, then reclassified as an issue by an admin: still a feedback submitted.
      { submittedKind: "feedback", kind: "issue", at: "2026-12-08T10:00:00Z" },
      // 23:30 UTC in winter is 00:30 the next day in Zurich.
      { submittedKind: "feedback", at: "2026-12-13T23:30:00Z" },
      { submittedKind: "issue", at: "2026-12-07T23:30:00Z" },
      { submittedKind: "issue", at: "2026-12-07T22:30:00Z" },
    ]);
  });
  afterAll(async () => {
    await t.close();
  });

  it("counts by the kind the visitor sent, reclassified submissions included", async () => {
    const res = await get("/api/statistics?period=month");
    expect(res.body.participation).toMatchObject({ feedbacks: ok(4), issues: ok(2) });
  });

  it("leaves archived submissions out of the totals, the detail sheets and the best period", async () => {
    // 2 December holds only archived submissions.
    const day = await get("/api/statistics/feedbacks/detail?period=custom&from=2026-12-02&to=2026-12-02");
    expect(day.body.current).toMatchObject(ok(0));
    expect((await get("/api/statistics/issues/detail?period=custom&from=2026-12-02&to=2026-12-02")).body.current).toMatchObject(ok(0));
    // The best single day for issues is still 8 December (1), not 2 December.
    expect((await get("/api/statistics/issues/detail?period=today")).body.top).toEqual({ from: "2026-12-08", to: "2026-12-08", ...ok(1) });
    // The week of 1 December: 1 and 3 December, without the archived 2 December.
    expect((await get("/api/statistics/feedbacks/detail?period=week")).body.top).toMatchObject({ from: "2026-12-01", to: "2026-12-06", ...ok(2) });
  });

  it("counts on Zurich's calendar days", async () => {
    expect((await get("/api/statistics?period=today")).body.participation).toMatchObject({ feedbacks: ok(1), issues: ok(0) });
    const day = async (date: string) => (await get(`/api/statistics/issues/detail?period=custom&from=${date}&to=${date}`)).body.current.value;
    expect(await day("2026-12-07")).toBe(1);
    expect(await day("2026-12-08")).toBe(1);
  });

  it("shows a measured 0 for an empty period", async () => {
    expect((await get("/api/statistics?period=week")).body.participation.issues).toEqual(ok(0));
  });

  it("answers the detail sheet: the period, the one before, the change on the same days, and the best week", async () => {
    const res = await get("/api/statistics/feedbacks/detail?period=week");
    expect(res.body).toEqual({
      stat: "feedbacks",
      period: { kind: "week", from: "2026-12-14", to: "2026-12-14", timezone: "Europe/Zurich" },
      location: null,
      threshold: 10,
      // Monday 7 December had none: no change % against 0.
      current: { from: "2026-12-14", to: "2026-12-14", ...ok(1), changePercent: null },
      previous: { from: "2026-12-07", to: "2026-12-13", ...ok(1) },
      top: { from: "2026-12-01", to: "2026-12-06", ...ok(2) },
    });
  });

  it("gives the change % against the same number of days before a custom period, counting from the first day", async () => {
    const res = await get("/api/statistics/feedbacks/detail?period=custom&from=2026-12-02&to=2026-12-08");
    expect(res.body.current).toMatchObject({ ...ok(2), changePercent: 100 });
    expect(res.body.previous).toMatchObject({ from: "2026-11-25", to: "2026-12-01", ...ok(1) });
  });

  it("is no data for a previous period before the first day, and names the most recent best day on a tie", async () => {
    const month = await get("/api/statistics/issues/detail?period=month");
    expect(month.body.current).toMatchObject({ ...ok(2), changePercent: null });
    expect(month.body.previous).toEqual({ from: "2026-11-01", to: "2026-11-30", status: "no_data", value: null, unit: "count" });
    expect((await get("/api/statistics/issues/detail?period=today")).body.top).toEqual({ from: "2026-12-08", to: "2026-12-08", ...ok(1) });
  });

  it("has no previous or top for all time, which starts on the submissions' first day", async () => {
    const res = await get("/api/statistics/feedbacks/detail?period=all");
    expect(res.body).toMatchObject({ period: { from: "2026-12-01" }, current: { ...ok(4), changePercent: null }, previous: null, top: null });
  });

  it("is no data for a location: a submission doesn't record where it was sent from", async () => {
    const notByLocation = { status: "no_data", value: null, unit: "count", reason: "not_by_location" };
    expect((await get("/api/statistics?countries=CH")).body.participation).toMatchObject({ feedbacks: notByLocation, issues: notByLocation });
    const detail = await get("/api/statistics/feedbacks/detail?period=week&regions=europe");
    expect(detail.body).toMatchObject({ current: { ...notByLocation, changePercent: null }, previous: notByLocation, top: null });
  });

  it("counts on Zurich's days in summer time too", async () => {
    // 23:30 UTC in summer is 01:30 the next day in Zurich; 21:30 UTC is 23:30 the same day.
    await seed(t, [
      { submittedKind: "issue", at: "2027-07-09T23:30:00Z" },
      { submittedKind: "issue", at: "2027-07-09T21:30:00Z" },
    ]);
    now = new Date("2027-07-15T09:00:00Z");
    const day = async (date: string) => (await get(`/api/statistics/issues/detail?period=custom&from=${date}&to=${date}`)).body.current.value;
    expect(await day("2027-07-09")).toBe(1);
    expect(await day("2027-07-10")).toBe(1);
    now = new Date("2026-12-14T09:00:00Z");
  });
});

describe("public Statistics: feedbacks and issues when the rule covers totals too", () => {
  let t: TestApp;
  const get = (path: string) => request(t.app.getHttpServer()).get(path).expect(200);

  beforeAll(async () => {
    t = await createTestApp({}, [
      { provide: CLOCK, useValue: () => new Date("2026-12-14T09:00:00Z") },
      { provide: STATISTICS_SCOPE, useValue: "all" },
    ]);
    await seed(t, [
      { submittedKind: "feedback", at: "2026-12-03T10:00:00Z" },
      { submittedKind: "feedback", at: "2026-12-04T10:00:00Z" },
      { submittedKind: "feedback", at: "2026-12-10T10:00:00Z" },
    ]);
  });
  afterAll(async () => {
    await t.close();
  });

  it("withholds a count from 1 to 9, and still shows 0", async () => {
    expect((await get("/api/statistics?period=month")).body.participation).toMatchObject({ feedbacks: SUPPRESSED, issues: ok(0) });
  });

  it("withholds the small previous period and the best period too", async () => {
    const res = await get("/api/statistics/feedbacks/detail?period=week");
    expect(res.body.current).toEqual({ from: "2026-12-14", to: "2026-12-14", ...ok(0), changePercent: null });
    expect(res.body.previous).toMatchObject(SUPPRESSED);
    expect(res.body.top).toEqual({ from: "2026-12-01", to: "2026-12-06", ...SUPPRESSED });
  });
});
