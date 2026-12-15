import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLOCK } from "../common/clock/clock.js";
import { createTestApp, type TestApp } from "../testing/test-app.js";

const LATER = { status: "unavailable", value: null, reason: "not_yet_available" };
// No Matomo is configured in these tests: the visitor figures say their source is down.
const DOWN = { status: "unavailable", value: null, reason: "source_down" };

describe("public Statistics (HTTP)", () => {
  let t: TestApp;
  let now = new Date("2026-12-14T09:00:00Z");
  const get = (path: string) => request(t.app.getHttpServer()).get(path);

  beforeAll(async () => {
    t = await createTestApp({}, [{ provide: CLOCK, useValue: () => now }]);
  });
  afterAll(async () => {
    await t.close();
  });

  it("answers every figure of the page, each with its unit, and the reason when it isn't shown yet", async () => {
    const res = await get("/api/statistics").expect(200);
    expect(res.body).toMatchObject({
      period: { kind: "month", from: "2026-12-01", to: "2026-12-14", timezone: "Europe/Zurich" },
      location: null,
      threshold: 10,
      generatedAt: "2026-12-14T09:00:00.000Z",
      sources: { matomo: { status: "unavailable", dataThrough: null } },
      map: { status: "unavailable", reason: "source_down", countries: [], unknown: null },
      traffic: {
        visits: { ...DOWN, unit: "count" },
        pageViews: { ...DOWN, unit: "count" },
        pagesPerVisit: { ...DOWN, unit: "decimal" },
        uniqueVisitors: LATER,
        returningVisits: LATER,
      },
      context: {
        topCountry: { status: "unavailable", key: null, label: null, reason: "source_down" },
        topLanguage: { status: "unavailable", key: null, label: null, reason: "not_yet_available" },
      },
      participation: {
        waitlist: { status: "no_data", value: null, unit: "count", reason: "not_collected" },
        // Counted from the submissions from 18 December 2026: this month ends before it.
        feedbacks: { status: "no_data", value: null, unit: "count" },
        issues: { status: "no_data", value: null, unit: "count" },
      },
      treasury: {
        balance: { status: "no_data", unit: "chf", reason: "wise_not_connected" },
        expensesSum: { ...LATER, unit: "chf" },
        expenses: { ...LATER, unit: "count" },
        medianExpense: { ...LATER, unit: "chf" },
        donationsSum: { status: "no_data", reason: "stripe_sandbox" },
        donations: { status: "no_data", reason: "stripe_sandbox" },
        medianDonation: { status: "no_data", reason: "stripe_sandbox" },
        monthlyPlans: { status: "no_data", reason: "stripe_sandbox" },
      },
      footprint: { emissions: { ...LATER, unit: "kg_co2e" }, perView: { ...LATER, unit: "g_co2e" }, pageWeight: { ...LATER, unit: "mb" } },
    });
    const figures = [res.body.traffic, res.body.participation, res.body.treasury, res.body.footprint].flatMap((section) => Object.values(section));
    expect(figures).toHaveLength(19);
    expect(Object.keys(res.body.context)).toHaveLength(6);
  });

  it("takes the period, and echoes the location as upper-case codes without repeats", async () => {
    const res = await get("/api/statistics?period=week&countries=ch,de,CH&regions=europe").expect(200);
    expect(res.body.period).toMatchObject({ kind: "week", from: "2026-12-14", to: "2026-12-14" });
    expect(res.body.location).toEqual({ countries: ["CH", "DE"], regions: ["europe"] });
  });

  it("starts all time on the earliest source's first day on the overview, and on each statistic's own source in a sheet", async () => {
    expect((await get("/api/statistics?period=all").expect(200)).body.period).toMatchObject({ from: "2026-12-08", to: "2026-12-14" });
    expect((await get("/api/statistics/visits/detail?period=all").expect(200)).body.period).toMatchObject({ from: "2026-12-08" });
    expect((await get("/api/statistics/countries/list?period=all").expect(200)).body.period).toMatchObject({ from: "2026-12-08" });
    expect((await get("/api/statistics/feedbacks/detail?period=all").expect(200)).body.period).toMatchObject({ from: "2026-12-18" });
    expect((await get("/api/statistics/issues/detail?period=all").expect(200)).body.period).toMatchObject({ from: "2026-12-18" });
    expect((await get("/api/statistics/expenses/detail?period=all").expect(200)).body.period).toMatchObject({ from: "2026-12-08" });
  });

  it("uses Zurich's date, not the server's, across the summer-time changes", async () => {
    now = new Date("2027-03-27T23:30:00Z"); // 00:30 on 28 March in Zurich, the night the clocks go forward
    expect((await get("/api/statistics?period=today").expect(200)).body.period).toMatchObject({ from: "2027-03-28", to: "2027-03-28" });
    now = new Date("2027-10-30T22:30:00Z"); // 00:30 on 31 October in Zurich (summer time, UTC+2)
    expect((await get("/api/statistics?period=today").expect(200)).body.period).toMatchObject({ from: "2027-10-31" });
    now = new Date("2026-12-14T09:00:00Z");
  });

  it("refuses a malformed query with 400 and the field at fault", async () => {
    const cases: [string, string][] = [
      ["period=decade", "period"],
      ["from=2026-12-09", "from"],
      ["period=custom&from=2026-12-09", "to"],
      ["period=custom&from=2026-12-10&to=2026-12-09", "to"],
      ["period=custom&from=2026-12-09&to=2026-12-15", "to"],
      ["period=custom&from=2026-12-07&to=2026-12-09", "from"],
      ["period=custom&from=2026-02-30&to=2026-12-09", "from"],
      ["countries=CHE", "countries.0"],
      ["regions=mars", "regions.0"],
      [`countries=${Array.from({ length: 51 }, (_, index) => String.fromCharCode(65 + Math.floor(index / 26), 65 + (index % 26))).join(",")}`, "countries"],
      ["currency=CHF", ""],
    ];
    for (const [query, path] of cases) {
      const res = await get(`/api/statistics?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.error.code).toBe("validation_failed");
      expect(
        res.body.error.details.issues.map((issue: { path: string }) => issue.path),
        query,
      ).toContain(path);
    }
  });

  it("accepts a custom period within the data", async () => {
    const res = await get("/api/statistics/visits/detail?period=custom&from=2026-12-10&to=2026-12-12").expect(200);
    expect(res.body.current).toMatchObject({ from: "2026-12-10", to: "2026-12-12" });
    expect(res.body.previous).toMatchObject({ from: "2026-12-07", to: "2026-12-09" });
  });

  it("answers a detail sheet with the period and the one before it", async () => {
    const res = await get("/api/statistics/unique-visitors/detail?period=week").expect(200);
    expect(res.body).toEqual({
      stat: "unique-visitors",
      period: { kind: "week", from: "2026-12-14", to: "2026-12-14", timezone: "Europe/Zurich" },
      location: null,
      threshold: 10,
      current: { from: "2026-12-14", to: "2026-12-14", ...LATER, unit: "count", changePercent: null },
      previous: { from: "2026-12-07", to: "2026-12-13", ...LATER, unit: "count" },
      top: null,
    });
    expect((await get("/api/statistics/median-expense/detail?period=all").expect(200)).body).toMatchObject({ previous: null, top: null });
  });

  it("answers a list sheet with no rows until the list is built", async () => {
    const res = await get("/api/statistics/languages/list?period=year").expect(200);
    expect(res.body).toMatchObject({ list: "languages", period: { kind: "year", from: "2026-01-01" }, total: LATER, rows: [], other: LATER, unknown: LATER });
  });

  it("answers the visitor figures as source down when Matomo isn't configured", async () => {
    const detail = await get("/api/statistics/visits/detail?period=week").expect(200);
    expect(detail.body).toMatchObject({ current: { ...DOWN, unit: "count", changePercent: null }, previous: { ...DOWN, unit: "count" }, top: null });
    const list = await get("/api/statistics/countries/list").expect(200);
    expect(list.body).toMatchObject({ total: { ...DOWN, unit: "count" }, rows: [], other: DOWN, unknown: DOWN });
  });

  it("answers 404 for an unknown statistic or list, and for a list asked as a detail", async () => {
    for (const path of ["/api/statistics/visitors/detail", "/api/statistics/countries/detail", "/api/statistics/visits/list"]) {
      expect((await get(path)).status, path).toBe(404);
    }
  });
});

describe("public Statistics (HTTP): settings and limits", () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ STATS_MIN_GROUP: "20" });
  });
  afterAll(async () => {
    await t.close();
  });

  it("reports the threshold from the environment", async () => {
    expect((await request(t.app.getHttpServer()).get("/api/statistics").expect(200)).body.threshold).toBe(20);
  });

  it("allows 60 requests a minute from one address", async () => {
    // The test above made the minute's first request.
    const server = t.app.getHttpServer();
    const statuses: number[] = [];
    for (let index = 0; index < 60; index += 1) statuses.push((await request(server).get("/api/statistics?period=today")).status);
    expect(statuses.slice(0, 59).every((status) => status === 200)).toBe(true);
    expect(statuses[59]).toBe(429);
  });
});
