import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLOCK } from "../common/clock/clock.js";
import { createTestApp, type TestApp } from "../testing/test-app.js";
import { emptyDay, HttpMatomoReports, MATOMO_DAILY_REPORTS, MATOMO_REPORTS, MatomoError, type MatomoDay, type MatomoReports } from "./matomo-reports.js";

const now = new Date("2026-12-15T09:00:00Z");

describe("public Statistics (HTTP): the Matomo source", () => {
  let t: TestApp | undefined;
  afterEach(async () => {
    await t?.close();
    t = undefined;
    vi.unstubAllGlobals();
  });

  const boot = async (reports: MatomoReports) => {
    t = await createTestApp({}, [
      { provide: CLOCK, useValue: () => now },
      { provide: MATOMO_REPORTS, useValue: reports },
    ]);
    return t;
  };
  const overview = (app: TestApp) => request(app.app.getHttpServer()).get("/api/statistics?period=week").expect(200);

  it("reports Matomo as current through today, and the visitor figures read its rows", async () => {
    const app = await boot({
      fetchDays: async (range) => new Map<string, MatomoDay>([[range.to, { ...emptyDay(), summary: { nb_visits: 3 } }]]),
    });
    const res = await overview(app);
    expect(res.body.sources).toEqual({ matomo: { status: "ok", dataThrough: "2026-12-15" } });
    expect(res.body.traffic.visits).toEqual({ status: "ok", value: 3, unit: "count" });
  });

  it("reads Matomo 6.0.0's real answer through the HTTP client: daily totals as one-row lists, [] for an empty day", async () => {
    // The shape production's Matomo 6.0.0 answers for a day range with flat=1 (2026-12-18).
    const answer = MATOMO_DAILY_REPORTS.map(({ method }) => {
      if (method === "VisitsSummary.get") return { "2026-12-14": [], "2026-12-15": [{ nb_visits: 2, nb_actions: 4, nb_actions_per_visit: 2 }] };
      if (method === "Actions.get") return { "2026-12-14": [], "2026-12-15": [{ nb_pageviews: 4, nb_uniq_pageviews: 2 }] };
      if (method === "VisitFrequency.get") return { "2026-12-14": [], "2026-12-15": [{ nb_visits_new: 1, nb_visits_returning: 1 }] };
      if (method === "UserCountry.getCountry") return { "2026-12-14": [], "2026-12-15": [{ label: "France", code: "fr", nb_visits: 2 }] };
      return { "2026-12-14": [], "2026-12-15": [] };
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } })),
    );
    const app = await boot(new HttpMatomoReports({ url: "https://stats.example.org", siteId: 1, tokenAuth: "0123456789abcdef0123456789abcdef" }));
    const res = await overview(app);
    expect(res.body.sources).toEqual({ matomo: { status: "ok", dataThrough: "2026-12-15" } });
    expect(res.body.traffic).toMatchObject({
      visits: { status: "ok", value: 2, unit: "count" },
      pageViews: { status: "ok", value: 4, unit: "count" },
      pagesPerVisit: { status: "ok", value: 2, unit: "decimal" },
    });
    // Two visits from one country: under the small-number rule.
    expect(res.body.context.topCountry).toMatchObject({ status: "suppressed", reason: "below_threshold" });
  });

  it("answers with Matomo unavailable, never an error, when Matomo fails", async () => {
    const app = await boot({
      fetchDays: async () => {
        throw new MatomoError("unreachable", "Matomo could not be reached (TypeError)");
      },
    });
    const res = await overview(app);
    expect(res.body.sources).toEqual({ matomo: { status: "unavailable", dataThrough: null } });
    expect(res.body.traffic.visits).toEqual({ status: "unavailable", value: null, unit: "count", reason: "source_down" });
    // Feedbacks don't depend on Matomo: "no data" only because this month ends before their first day (18 December).
    expect(res.body.participation.feedbacks).toEqual({ status: "no_data", value: null, unit: "count" });
  });
});
