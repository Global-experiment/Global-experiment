import { describe, expect, it } from "vitest";
import { countStat, derivedStat, poolBreakdown, topItem, type BreakdownRow, type ThresholdRule } from "./small-numbers.js";

const breakdowns: ThresholdRule = { minGroup: 10, scope: "breakdowns" };
const all: ThresholdRule = { minGroup: 10, scope: "all" };
const SUPPRESSED = { status: "suppressed", value: null, reason: "below_threshold" };

const rows = (values: Record<string, number>): BreakdownRow[] => Object.entries(values).map(([key, value]) => ({ key, label: key, value }));

describe("countStat", () => {
  it("shows a total at any size when the scope is breakdowns", () => {
    for (const value of [0, 1, 9, 10]) expect(countStat(value, "total", breakdowns)).toEqual({ status: "ok", value, unit: "count" });
  });

  it("withholds a total from 1 to 9 when the scope is all, and shows 0 and 10", () => {
    expect(countStat(0, "total", all)).toEqual({ status: "ok", value: 0, unit: "count" });
    expect(countStat(1, "total", all)).toMatchObject(SUPPRESSED);
    expect(countStat(9, "total", all)).toMatchObject(SUPPRESSED);
    expect(countStat(10, "total", all)).toEqual({ status: "ok", value: 10, unit: "count" });
  });

  it("always withholds a breakdown from 1 to 9", () => {
    for (const rule of [breakdowns, all]) {
      expect(countStat(0, "breakdown", rule)).toMatchObject({ status: "ok", value: 0 });
      expect(countStat(9, "breakdown", rule)).toMatchObject(SUPPRESSED);
      expect(countStat(10, "breakdown", rule)).toMatchObject({ status: "ok", value: 10 });
    }
  });

  it("follows another threshold", () => {
    expect(countStat(19, "breakdown", { minGroup: 20, scope: "breakdowns" })).toMatchObject(SUPPRESSED);
    expect(countStat(20, "breakdown", { minGroup: 20, scope: "breakdowns" })).toMatchObject({ status: "ok", value: 20 });
  });
});

describe("derivedStat (sums, medians, averages)", () => {
  it("is no data when it can't be calculated", () => {
    expect(derivedStat(null, 0, "chf", "total", breakdowns)).toEqual({ status: "no_data", value: null, unit: "chf" });
  });

  it("shows a total's median over a small group when the scope is breakdowns, and withholds it when it is all", () => {
    expect(derivedStat(2_000, 3, "chf", "total", breakdowns)).toEqual({ status: "ok", value: 2_000, unit: "chf" });
    expect(derivedStat(2_000, 3, "chf", "total", all)).toEqual({ status: "suppressed", value: null, unit: "chf", reason: "below_threshold" });
    expect(derivedStat(2_000, 10, "chf", "total", all)).toMatchObject({ status: "ok", value: 2_000 });
  });

  it("always withholds a breakdown-kind figure over fewer than 10", () => {
    expect(derivedStat(5_000, 9, "chf", "breakdown", breakdowns)).toMatchObject(SUPPRESSED);
    expect(derivedStat(5_000, 10, "chf", "breakdown", breakdowns)).toMatchObject({ status: "ok", value: 5_000 });
  });
});

describe("poolBreakdown", () => {
  it("shows every row of 10 or more, largest first, with nothing in Other", () => {
    const pooled = poolBreakdown(rows({ CH: 30, DE: 12, FR: 20, IT: 15 }), 0, breakdowns);
    expect(pooled.rows.map((row) => row.key)).toEqual(["CH", "FR", "IT", "DE"]);
    expect(pooled.other).toEqual({ status: "ok", value: 0, unit: "count" });
    expect(pooled.unknown).toEqual({ status: "ok", value: 0, unit: "count" });
  });

  it("pools rows below 10 into Other when they reach 10 together", () => {
    const pooled = poolBreakdown(rows({ CH: 30, DE: 12, FR: 6, IT: 4 }), 0, breakdowns);
    expect(pooled.rows.map((row) => row.key)).toEqual(["CH", "DE"]);
    expect(pooled.other).toMatchObject({ status: "ok", value: 10 });
  });

  it("moves the smallest shown rows into a small Other until it reaches 10, so no small group can be worked out", () => {
    const input = rows({ CH: 40, DE: 12, FR: 5, IT: 3 });
    const pooled = poolBreakdown(input, 0, breakdowns);
    expect(pooled.rows.map((row) => row.key)).toEqual(["CH"]);
    expect(pooled.other).toMatchObject({ status: "ok", value: 20 });
    const total = input.reduce((sum, row) => sum + row.value, 0);
    expect(total - pooled.rows.reduce((sum, row) => sum + row.value, 0)).toBe(pooled.other.value);
  });

  it("withholds Other when even every row together stays below 10", () => {
    const pooled = poolBreakdown(rows({ CH: 3, DE: 2 }), 0, breakdowns);
    expect(pooled.rows).toEqual([]);
    expect(pooled.other).toMatchObject(SUPPRESSED);
  });

  it("puts a small Unknown into Other, and shows Unknown of 10 or more", () => {
    const small = poolBreakdown(rows({ CH: 30, DE: 15, FR: 7 }), 4, breakdowns);
    expect(small.rows.map((row) => row.key)).toEqual(["CH", "DE"]);
    expect(small.other).toMatchObject({ status: "ok", value: 11 });
    expect(small.unknown).toMatchObject(SUPPRESSED);

    const large = poolBreakdown(rows({ CH: 30 }), 12, breakdowns);
    expect(large.unknown).toMatchObject({ status: "ok", value: 12 });
    expect(large.other).toMatchObject({ status: "ok", value: 0 });
  });

  it("moves a large Unknown into a small Other when no shown row is left to join it", () => {
    const pooled = poolBreakdown(rows({ CH: 3 }), 12, breakdowns);
    expect(pooled.rows).toEqual([]);
    expect(pooled.other).toMatchObject({ status: "ok", value: 15 });
    expect(pooled.unknown).toMatchObject(SUPPRESSED);
  });

  it("keeps rows of 0 as 0 and never moves them into Other", () => {
    const pooled = poolBreakdown(rows({ Desktop: 25, Tablet: 0, Mobile: 6 }), 0, breakdowns);
    expect(pooled.rows.map((row) => [row.key, row.value])).toEqual([["Tablet", 0]]);
    expect(pooled.other).toMatchObject({ status: "ok", value: 31 });
  });

  it("applies the same in both scopes", () => {
    expect(poolBreakdown(rows({ CH: 40, DE: 12, FR: 5 }), 0, all)).toEqual(poolBreakdown(rows({ CH: 40, DE: 12, FR: 5 }), 0, breakdowns));
  });
});

describe("topItem", () => {
  it("names the leading shown row", () => {
    expect(topItem(poolBreakdown(rows({ CH: 30, DE: 12 }), 0, breakdowns), 42)).toEqual({ status: "ok", key: "CH", label: "CH" });
  });

  it("names nobody when the leaders are tied", () => {
    expect(topItem(poolBreakdown(rows({ CH: 12, DE: 12 }), 0, breakdowns), 24)).toEqual({ status: "no_data", key: null, label: null });
  });

  it("is withheld when no row can be shown, and no data when there is nothing", () => {
    expect(topItem(poolBreakdown(rows({ CH: 6, DE: 2 }), 0, breakdowns), 8)).toEqual({
      status: "suppressed",
      key: null,
      label: null,
      reason: "below_threshold",
    });
    expect(topItem(poolBreakdown([], 0, breakdowns), 0)).toEqual({ status: "no_data", key: null, label: null });
  });
});

describe("poolBreakdown with an amount already withheld", () => {
  it("starts Other from it, and still keeps a small Other from being worked out", () => {
    const rows = [
      { key: "CH", label: "Switzerland", value: 40 },
      { key: "DE", label: "Germany", value: 12 },
    ];
    expect(poolBreakdown(rows, 0, breakdowns, 15).other).toMatchObject({ status: "ok", value: 15 });
    const small = poolBreakdown(rows, 0, breakdowns, 4);
    expect(small.rows.map((row) => row.key)).toEqual(["CH"]);
    expect(small.other).toMatchObject({ status: "ok", value: 16 });
  });
});
