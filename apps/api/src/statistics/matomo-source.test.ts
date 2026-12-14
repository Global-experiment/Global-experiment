import type { PinoLogger } from "nestjs-pino";
import { describe, expect, it, vi } from "vitest";
import { emptyDay, MatomoError, type MatomoDay, type MatomoReports } from "./matomo-reports.js";
import { MatomoSource } from "./matomo-source.js";
import { addDays } from "./periods.js";
import type { DateRange } from "./statistics.contracts.js";

const TOKEN = "0123456789abcdef0123456789abcdef"; // made up

/** A fake Matomo: every day it is asked for has `nb_visits` 1, unless `fail` says otherwise. */
function fakeMatomo() {
  const state: { fail: MatomoError | null } = { fail: null };
  const fetchDays = vi.fn(async (range: DateRange) => {
    if (state.fail) throw state.fail;
    const days = new Map<string, MatomoDay>();
    for (let day = range.from; day <= range.to; day = addDays(day, 1)) days.set(day, { ...emptyDay(), summary: { nb_visits: 1 } });
    return days;
  });
  const reports: MatomoReports = { fetchDays };
  return { reports, fetchDays, state };
}

function setup(reports: MatomoReports | null) {
  let now = new Date("2026-12-15T09:00:00Z"); // Tuesday 15 December, 10:00 in Zurich
  const logger = { setContext: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const source = new MatomoSource(reports, () => now, logger as unknown as PinoLogger);
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
  };
  return { source, logger, advance };
}

const MINUTE = 60_000;

describe("MatomoSource", () => {
  it("is unavailable without Matomo's settings, and asks nothing", async () => {
    const { source } = setup(null);
    expect(await source.snapshot()).toMatchObject({ status: "unavailable", dataThrough: null });
  });

  it("fetches every day from 8 December to today once, then serves them from memory", async () => {
    const matomo = fakeMatomo();
    const { source, advance } = setup(matomo.reports);

    const first = await source.snapshot();
    expect(matomo.fetchDays).toHaveBeenCalledWith({ from: "2026-12-08", to: "2026-12-15" });
    expect(first).toMatchObject({ status: "ok", dataThrough: "2026-12-15" });
    expect([...first.days.keys()]).toHaveLength(8);

    advance(10 * MINUTE);
    await source.snapshot();
    expect(matomo.fetchDays).toHaveBeenCalledTimes(1);
  });

  it("asks again only for yesterday and today after 15 minutes, and for the day that just ended after midnight", async () => {
    const matomo = fakeMatomo();
    const { source, advance } = setup(matomo.reports);
    await source.snapshot();

    advance(15 * MINUTE);
    await source.snapshot();
    expect(matomo.fetchDays).toHaveBeenLastCalledWith({ from: "2026-12-14", to: "2026-12-15" });

    advance(24 * 60 * MINUTE); // Wednesday 16 December: 14 December was still being archived when last fetched.
    expect(await source.snapshot()).toMatchObject({ status: "ok", dataThrough: "2026-12-16" });
    expect(matomo.fetchDays).toHaveBeenLastCalledWith({ from: "2026-12-14", to: "2026-12-16" });
    expect(matomo.fetchDays).toHaveBeenCalledTimes(3);
  });

  it("serves the last good rows as stale when Matomo fails, and waits 60 s before asking again", async () => {
    const matomo = fakeMatomo();
    const { source, advance, logger } = setup(matomo.reports);
    await source.snapshot();

    matomo.state.fail = new MatomoError("unreachable", "Matomo could not be reached (TypeError)");
    advance(15 * MINUTE);
    const stale = await source.snapshot();
    expect(stale).toMatchObject({ status: "stale", dataThrough: "2026-12-15" });
    expect(stale.days.size).toBe(8);
    expect(logger.warn).toHaveBeenCalledTimes(1);

    advance(30_000);
    expect(await source.snapshot()).toMatchObject({ status: "stale" });
    expect(matomo.fetchDays).toHaveBeenCalledTimes(2);

    matomo.state.fail = null;
    advance(30_000);
    expect(await source.snapshot()).toMatchObject({ status: "ok", dataThrough: "2026-12-15" });
    expect(matomo.fetchDays).toHaveBeenCalledTimes(3);
  });

  it("is unavailable when Matomo has never answered", async () => {
    const matomo = fakeMatomo();
    matomo.state.fail = new MatomoError("timeout", "Matomo didn't answer within 5000 ms");
    const { source } = setup(matomo.reports);
    expect(await source.snapshot()).toMatchObject({ status: "unavailable", dataThrough: null });
  });

  it("logs a refused token once, without the token", async () => {
    const matomo = fakeMatomo();
    matomo.state.fail = new MatomoError("bad_token", `Matomo refused the request: token ${TOKEN} is invalid`);
    const { source, advance, logger } = setup(matomo.reports);
    await source.snapshot();
    advance(MINUTE);
    await source.snapshot();

    expect(matomo.fetchDays).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([logger.error.mock.calls, logger.warn.mock.calls])).not.toContain(TOKEN);
  });

  it("never logs a token an unexpected error carries", async () => {
    const reports: MatomoReports = {
      fetchDays: vi.fn(async () => {
        throw new Error(`socket closed while sending token_auth=${TOKEN}`);
      }),
    };
    const { source, logger } = setup(reports);
    expect(await source.snapshot()).toMatchObject({ status: "unavailable" });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(TOKEN);
  });

  it("sends one request when several visitors arrive at once", async () => {
    const matomo = fakeMatomo();
    const { source } = setup(matomo.reports);
    await Promise.all([source.snapshot(), source.snapshot(), source.snapshot()]);
    expect(matomo.fetchDays).toHaveBeenCalledTimes(1);
  });
});
