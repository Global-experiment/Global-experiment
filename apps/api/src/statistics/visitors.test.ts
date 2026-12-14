import { describe, expect, it } from "vitest";
import { emptyDay, type MatomoDay } from "./matomo-reports.js";
import type { ThresholdRule } from "./small-numbers.js";
import { countryBreakdown, inLocation, visitorSeries, withShares } from "./visitors.js";

const rule: ThresholdRule = { minGroup: 10, scope: "breakdowns" };
const range = (from: string, to: string) => ({ from, to });

/** A made-up Matomo day: [country code (as Matomo sends it), visits, page views]. */
function day(countries: [string | null, number, number][]): MatomoDay {
  return {
    ...emptyDay(),
    summary: { nb_visits: countries.reduce((sum, [, visits]) => sum + visits, 0) },
    actions: { nb_pageviews: countries.reduce((sum, [, , views]) => sum + views, 0) },
    countries: countries.map(([code, visits, views]) => ({ label: code ?? "Unknown", code, metrics: { nb_visits: visits, nb_actions: views } })),
  };
}

describe("visitor series", () => {
  const days = new Map([
    [
      "2026-12-08",
      day([
        ["ch", 5, 9],
        ["de", 2, 2],
        ["xx", 1, 1],
      ]),
    ],
    ["2026-12-09", day([["us", 3, 6]])],
  ]);

  it("reads visits and page views from Matomo's totals without a location", () => {
    const { visits, pageViews } = visitorSeries(days, null);
    expect([...visits]).toEqual([
      ["2026-12-08", 8],
      ["2026-12-09", 3],
    ]);
    expect([...pageViews]).toEqual([
      ["2026-12-08", 12],
      ["2026-12-09", 6],
    ]);
  });

  it("sums the selected countries' rows with a location: countries chosen directly or by region", () => {
    const { visits, pageViews } = visitorSeries(days, { countries: ["US"], regions: ["europe"] });
    expect([...visits]).toEqual([
      ["2026-12-08", 7],
      ["2026-12-09", 3],
    ]);
    expect([...pageViews]).toEqual([
      ["2026-12-08", 11],
      ["2026-12-09", 6],
    ]);
  });

  it("never puts an unknown country in a location", () => {
    expect(inLocation("XX", { countries: [], regions: ["europe", "asia", "africa", "americas", "oceania"] })).toBe(false);
  });
});

describe("visits by country", () => {
  // Europe 55 (CH 40, DE 12, FR 3), Americas 19 (US 15, CA 4), Asia 6 (JP), Unknown 7 (xx, a code outside M49).
  const days = new Map([
    [
      "2026-12-08",
      day([
        ["ch", 30, 0],
        ["de", 12, 0],
        ["fr", 3, 0],
        ["us", 15, 0],
        ["ca", 4, 0],
        ["jp", 6, 0],
        ["xx", 5, 0],
        ["a1", 2, 0],
      ]),
    ],
    ["2026-12-09", day([["ch", 10, 0]])],
    // Outside the period below: never counted.
    ["2026-12-20", day([["fr", 50, 0]])],
  ]);
  const period = range("2026-12-08", "2026-12-14");

  it("lists the regions, pooling small ones and a small Unknown into Other", () => {
    const { total, list } = countryBreakdown(days, period, null, rule);
    expect(total).toBe(87);
    expect(list.rows.map((row) => [row.key, row.value])).toEqual([
      ["europe", 55],
      ["americas", 19],
      ["africa", 0],
      ["oceania", 0],
    ]);
    expect(list.other).toMatchObject({ status: "ok", value: 13 });
    expect(list.unknown).toMatchObject({ status: "suppressed" });
  });

  it("shows a country only when its region's hidden part stays 0 or at least 10, and names the top country", () => {
    const { countries, map, mapUnknown } = countryBreakdown(days, period, null, rule);
    // Europe 55 − CH 40 = 15 hidden (DE joined FR); the Americas' US joined CA; Asia is withheld as a region.
    expect(countries.rows.map((row) => [row.key, row.label, row.value])).toEqual([["CH", "Switzerland", 40]]);
    expect(countries.other).toMatchObject({ status: "ok", value: 47 });
    expect(map).toEqual([
      { code: "CH", region: "europe", visits: 40 },
      { code: "CA", region: "americas", visits: null },
      { code: "DE", region: "europe", visits: null },
      { code: "FR", region: "europe", visits: null },
      { code: "JP", region: "asia", visits: null },
      { code: "US", region: "americas", visits: null },
    ]);
    expect(mapUnknown).toBeNull();
  });

  it("lists the countries of a selected region, with Unknown at 0 (never in a selection)", () => {
    const { total, list } = countryBreakdown(days, period, { countries: [], regions: ["europe"] }, rule);
    expect(total).toBe(55);
    expect(list.rows.map((row) => row.key)).toEqual(["CH"]);
    expect(list.other).toMatchObject({ status: "ok", value: 15 });
    expect(list.unknown).toEqual({ status: "ok", value: 0, unit: "count" });
  });

  it("withholds everything in a selection smaller than 10", () => {
    const { total, list, map } = countryBreakdown(days, period, { countries: ["FR"], regions: [] }, rule);
    expect(total).toBe(3);
    expect(list.rows).toEqual([]);
    expect(list.other).toMatchObject({ status: "suppressed" });
    expect(map).toEqual([{ code: "FR", region: "europe", visits: null }]);
  });

  it("shows a large Unknown, and gives each row its share of the list", () => {
    const big = new Map([
      [
        "2026-12-08",
        day([
          ["ch", 30, 0],
          ["xx", 10, 0],
        ]),
      ],
    ]);
    const { total, list, mapUnknown } = countryBreakdown(big, period, null, rule);
    expect(mapUnknown).toBe(10);
    expect(withShares(list.rows, total)[0]).toEqual({ key: "europe", label: "Europe", value: 30, share: 0.75 });
  });
});
