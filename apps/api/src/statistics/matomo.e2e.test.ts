import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { CLOCK } from "../common/clock/clock.js";
import { createTestApp, type TestApp } from "../testing/test-app.js";
import { emptyDay, MATOMO_REPORTS, MatomoError, type MatomoDay, type MatomoReports } from "./matomo-reports.js";

const LATER = { status: "unavailable", value: null, reason: "not_yet_available" };
const now = new Date("2026-12-15T09:00:00Z");

describe("public Statistics (HTTP): the Matomo source", () => {
  let t: TestApp | undefined;
  afterEach(async () => {
    await t?.close();
    t = undefined;
  });

  const boot = async (reports: MatomoReports) => {
    t = await createTestApp({}, [
      { provide: CLOCK, useValue: () => now },
      { provide: MATOMO_REPORTS, useValue: reports },
    ]);
    return t;
  };
  const overview = (app: TestApp) => request(app.app.getHttpServer()).get("/api/statistics?period=week").expect(200);

  it("reports Matomo as current through today; the visitor figures stay not yet available until they're built", async () => {
    const app = await boot({
      fetchDays: async (range) => new Map<string, MatomoDay>([[range.to, { ...emptyDay(), summary: { nb_visits: 3 } }]]),
    });
    const res = await overview(app);
    expect(res.body.sources).toEqual({ matomo: { status: "ok", dataThrough: "2026-12-15" } });
    expect(res.body.traffic.visits).toEqual({ ...LATER, unit: "count" });
  });

  it("answers with Matomo unavailable, never an error, when Matomo fails", async () => {
    const app = await boot({
      fetchDays: async () => {
        throw new MatomoError("unreachable", "Matomo could not be reached (TypeError)");
      },
    });
    const res = await overview(app);
    expect(res.body.sources).toEqual({ matomo: { status: "unavailable", dataThrough: null } });
    expect(res.body.participation.feedbacks).toMatchObject({ status: "ok" });
  });
});
