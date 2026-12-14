import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { CLOCK } from "../common/clock/clock.js";
import { createTestApp, type TestApp } from "../testing/test-app.js";
import { emptyDay, MATOMO_REPORTS, MatomoError, type MatomoDay, type MatomoReports } from "./matomo-reports.js";
import { STATISTICS_SCOPE } from "./statistics.config.js";

/** A made-up Matomo day: [country code, visits, page views]. */
function day(countries: [string, number, number][]): MatomoDay {
  return {
    ...emptyDay(),
    summary: { nb_visits: countries.reduce((sum, [, visits]) => sum + visits, 0) },
    actions: { nb_pageviews: countries.reduce((sum, [, , views]) => sum + views, 0) },
    countries: countries.map(([code, visits, views]) => ({ label: code, code, metrics: { nb_visits: visits, nb_actions: views } })),
  };
}

// Tuesday 8, Thursday 10, Monday 14 and Tuesday 15 December.
const DATA = new Map<string, MatomoDay>([
  [
    "2026-12-08",
    day([
      ["ch", 30, 60],
      ["de", 4, 4],
      ["xx", 2, 2],
    ]),
  ],
  ["2026-12-10", day([["ch", 3, 3]])],
  ["2026-12-14", day([["ch", 12, 24]])],
  [
    "2026-12-15",
    day([
      ["ch", 6, 18],
      ["us", 15, 30],
    ]),
  ],
]);

const fake: MatomoReports = {
  fetchDays: async ({ from, to }) => new Map([...DATA].filter(([date]) => date >= from && date <= to)),
};
const ok = (value: number, unit = "count") => ({ status: "ok", value, unit });
const SUPPRESSED = { status: "suppressed", value: null, reason: "below_threshold" };
const DOWN = { status: "unavailable", value: null, reason: "source_down" };

describe("public Statistics (HTTP): visits, page views, pages per visit and countries", () => {
  let t: TestApp | undefined;
  let now = new Date("2026-12-15T09:00:00Z"); // Tuesday 15 December, 10:00 in Zurich
  afterEach(async () => {
    await t?.close();
    t = undefined;
    now = new Date("2026-12-15T09:00:00Z");
  });

  const boot = async (reports: MatomoReports = fake, scope: "breakdowns" | "all" = "breakdowns") => {
    t = await createTestApp({}, [
      { provide: CLOCK, useValue: () => now },
      { provide: MATOMO_REPORTS, useValue: reports },
      { provide: STATISTICS_SCOPE, useValue: scope },
    ]);
    const app = t;
    return (path: string) => request(app.app.getHttpServer()).get(path).expect(200);
  };

  it("sums the period's days for the overview: visits, page views, pages per visit, the map and the top country", async () => {
    const get = await boot();
    const res = await get("/api/statistics?period=week");
    expect(res.body.traffic).toMatchObject({ visits: ok(33), pageViews: ok(72), pagesPerVisit: ok(2.2, "decimal") });
    expect(res.body.context.topCountry).toEqual({ status: "ok", key: "CH", label: "Switzerland" });
    expect(res.body.map).toEqual({
      status: "ok",
      countries: [
        { code: "CH", region: "europe", visits: 18 },
        { code: "US", region: "americas", visits: 15 },
      ],
      unknown: 0,
    });
  });

  it("answers the visits sheet: the period, the one before, the change on the same days, and the best week", async () => {
    const get = await boot();
    const res = await get("/api/statistics/visits/detail?period=week");
    expect(res.body).toMatchObject({
      stat: "visits",
      period: { from: "2026-12-14", to: "2026-12-15" },
      // Monday–Tuesday of last week had 36.
      current: { from: "2026-12-14", to: "2026-12-15", ...ok(33), changePercent: -8.3 },
      previous: { from: "2026-12-07", to: "2026-12-13", ...ok(39) },
      // The week Matomo started, from its first day.
      top: { from: "2026-12-08", to: "2026-12-13", ...ok(39) },
    });
  });

  it("answers pages per visit per day, with its change and best day, and no data without visits", async () => {
    const get = await boot();
    const today = await get("/api/statistics/pages-per-visit/detail?period=today");
    expect(today.body).toMatchObject({
      current: { ...ok(2.3, "decimal"), changePercent: 15 },
      previous: { from: "2026-12-14", ...ok(2, "decimal") },
      top: { from: "2026-12-15", to: "2026-12-15", ...ok(2.3, "decimal") },
    });
    const empty = await get("/api/statistics/pages-per-visit/detail?period=custom&from=2026-12-11&to=2026-12-12");
    expect(empty.body.current).toMatchObject({ status: "no_data", value: null, unit: "decimal", changePercent: null });
  });

  it("is no data for a period before Matomo's first day", async () => {
    const get = await boot();
    const month = await get("/api/statistics/page-views/detail?period=month");
    expect(month.body.previous).toEqual({ from: "2026-11-01", to: "2026-11-30", status: "no_data", value: null, unit: "count" });
    expect(month.body.current).toMatchObject({ changePercent: null });
  });

  it("lists the regions with their shares, and the countries of a selected region", async () => {
    const get = await boot();
    const world = await get("/api/statistics/countries/list?period=week");
    expect(world.body).toMatchObject({ total: ok(33), other: ok(0), unknown: ok(0) });
    expect(world.body.rows.slice(0, 2)).toEqual([
      { key: "europe", label: "Europe", value: 18, share: 0.545 },
      { key: "americas", label: "Americas", value: 15, share: 0.455 },
    ]);
    // The month: CH 51 and DE 4 in Europe. DE alone would be "Europe − CH", so CH joins Other too.
    const europe = await get("/api/statistics/countries/list?period=month&regions=europe");
    expect(europe.body).toMatchObject({ total: ok(55), rows: [], other: ok(55), unknown: ok(0) });
  });

  it("limits the figures to a location, as breakdowns: a small selection is withheld", async () => {
    const get = await boot();
    const us = await get("/api/statistics?period=week&countries=US");
    expect(us.body.traffic).toMatchObject({ visits: ok(15), pageViews: ok(30), pagesPerVisit: ok(2, "decimal") });
    const de = await get("/api/statistics?period=month&countries=DE");
    expect(de.body.traffic).toMatchObject({ visits: SUPPRESSED, pageViews: SUPPRESSED, pagesPerVisit: SUPPRESSED });
    expect(de.body.context.topCountry).toMatchObject({ status: "suppressed" });
    // Feedbacks and issues can't be split by location.
    expect(de.body.participation.feedbacks).toMatchObject({ status: "no_data", reason: "not_by_location" });
  });

  it("counts on Zurich's days", async () => {
    now = new Date("2026-12-14T23:30:00Z"); // 00:30 on Tuesday 15 December in Zurich
    const get = await boot();
    expect((await get("/api/statistics?period=today")).body.traffic.visits).toEqual(ok(21));
  });

  it("shows small totals under the breakdowns scope, and withholds them under the all scope", async () => {
    const small = "/api/statistics/visits/detail?period=custom&from=2026-12-10&to=2026-12-10";
    expect((await (await boot())(small)).body.current).toMatchObject(ok(3));
    await t?.close();
    expect((await (await boot(fake, "all"))(small)).body.current).toMatchObject(SUPPRESSED);
  });

  it("says the source is down when Matomo never answered", async () => {
    const get = await boot({
      fetchDays: async () => {
        throw new MatomoError("unreachable", "Matomo could not be reached (TypeError)");
      },
    });
    const res = await get("/api/statistics?period=week");
    expect(res.body.traffic.visits).toEqual({ ...DOWN, unit: "count" });
    expect(res.body.map).toEqual({ status: "unavailable", reason: "source_down", countries: [], unknown: null });
    expect((await get("/api/statistics/pages-per-visit/detail")).body.current).toMatchObject({ ...DOWN, unit: "decimal" });
    expect((await get("/api/statistics/countries/list")).body).toMatchObject({ total: DOWN, rows: [], other: DOWN, unknown: DOWN });
  });

  it("keeps answering from the last good rows when Matomo fails later, marked stale", async () => {
    let calls = 0;
    const get = await boot({
      fetchDays: async (range) => {
        calls += 1;
        if (calls > 1) throw new MatomoError("timeout", "Matomo didn't answer within 5000 ms");
        return fake.fetchDays(range);
      },
    });
    expect((await get("/api/statistics?period=week")).body.sources.matomo.status).toBe("ok");
    now = new Date("2026-12-15T09:20:00Z"); // after the 15-minute refresh
    const res = await get("/api/statistics?period=week");
    expect(res.body.sources.matomo).toEqual({ status: "stale", dataThrough: "2026-12-15" });
    expect(res.body.traffic.visits).toEqual(ok(33));
  });
});
