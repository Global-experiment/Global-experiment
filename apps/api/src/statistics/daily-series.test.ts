import { describe, expect, it } from "vitest";
import { bestWindow, countOver, sumDays, type DailySeries } from "./daily-series.js";
import type { ThresholdRule } from "./small-numbers.js";

const breakdowns: ThresholdRule = { minGroup: 10, scope: "breakdowns" };
const all: ThresholdRule = { minGroup: 10, scope: "all" };
const range = (from: string, to: string) => ({ from, to });
const series: DailySeries = new Map([
  ["2026-12-01", 2],
  ["2026-12-03", 1],
  ["2026-12-09", 4],
]);

describe("sumDays", () => {
  it("adds the days inside the range, both ends included", () => {
    expect(sumDays(series, range("2026-12-01", "2026-12-03"))).toBe(3);
    expect(sumDays(series, range("2026-12-03", "2026-12-09"))).toBe(5);
    expect(sumDays(series, range("2026-12-04", "2026-12-08"))).toBe(0);
  });
});

describe("countOver", () => {
  it("shows a small count as a total under the breakdowns scope, and withholds it under all", () => {
    expect(countOver(series, range("2026-12-01", "2026-12-14"), "2026-12-01", breakdowns)).toEqual({ status: "ok", value: 7, unit: "count" });
    expect(countOver(series, range("2026-12-01", "2026-12-14"), "2026-12-01", all)).toMatchObject({
      status: "suppressed",
      value: null,
      reason: "below_threshold",
    });
  });

  it("shows a measured 0 in both scopes", () => {
    for (const rule of [breakdowns, all])
      expect(countOver(series, range("2026-12-04", "2026-12-08"), "2026-12-01", rule)).toEqual({ status: "ok", value: 0, unit: "count" });
  });

  it("is no data for a range that ends before the first day, and counts a range that starts before it", () => {
    expect(countOver(series, range("2026-11-01", "2026-11-30"), "2026-12-01", breakdowns)).toEqual({ status: "no_data", value: null, unit: "count" });
    expect(countOver(series, range("2026-11-30", "2026-12-06"), "2026-12-01", breakdowns)).toMatchObject({ status: "ok", value: 3 });
  });
});

describe("bestWindow", () => {
  it("picks the window with the highest sum", () => {
    expect(bestWindow(series, [range("2026-12-01", "2026-12-07"), range("2026-12-08", "2026-12-14")])).toEqual({
      range: range("2026-12-08", "2026-12-14"),
      value: 4,
    });
  });

  it("picks the most recent window on a tie", () => {
    const tied: DailySeries = new Map([
      ["2026-12-02", 3],
      ["2026-12-10", 3],
    ]);
    expect(bestWindow(tied, [range("2026-12-01", "2026-12-07"), range("2026-12-08", "2026-12-14")])?.range).toEqual(range("2026-12-08", "2026-12-14"));
  });

  it("has no best window when every window is 0, or there is none", () => {
    expect(bestWindow(series, [range("2026-12-04", "2026-12-08")])).toBeNull();
    expect(bestWindow(series, [])).toBeNull();
  });
});
