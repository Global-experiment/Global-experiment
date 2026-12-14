import { describe, expect, it } from "vitest";
import { addMonths, changePercent, dayCount, isoWeekStart, resolvePeriod, topCandidates } from "./periods.js";

const FIRST_DAY = "2026-12-08";
const range = (from: string, to: string) => ({ from, to });

describe("calendar helpers", () => {
  it("keeps the day within the month when moving by months", () => {
    expect(addMonths("2027-03-31", -1)).toBe("2027-02-28");
    expect(addMonths("2028-03-31", -1)).toBe("2028-02-29");
    expect(addMonths("2028-02-29", -12)).toBe("2027-02-28");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
  });

  it("finds the ISO week's Monday across the new year", () => {
    expect(isoWeekStart("2027-01-01")).toBe("2026-12-28");
    expect(isoWeekStart("2027-01-03")).toBe("2026-12-28");
    expect(isoWeekStart("2027-01-04")).toBe("2027-01-04");
  });

  it("counts days with both ends included, across a change of summer time", () => {
    expect(dayCount(range("2027-03-27", "2027-03-29"))).toBe(3);
    expect(dayCount(range("2027-10-30", "2027-11-01"))).toBe(3);
    expect(dayCount(range("2026-12-14", "2026-12-14"))).toBe(1);
  });
});

describe("resolvePeriod", () => {
  it("today: yesterday before it", () => {
    expect(resolvePeriod("today", "2027-01-01", FIRST_DAY)).toEqual({
      kind: "today",
      current: range("2027-01-01", "2027-01-01"),
      previous: range("2026-12-31", "2026-12-31"),
      comparison: range("2026-12-31", "2026-12-31"),
    });
  });

  it("week: Monday to today, the last ISO week, and its days up to the same weekday (new year week)", () => {
    expect(resolvePeriod("week", "2027-01-01", FIRST_DAY)).toEqual({
      kind: "week",
      current: range("2026-12-28", "2027-01-01"),
      previous: range("2026-12-21", "2026-12-27"),
      comparison: range("2026-12-21", "2026-12-25"),
    });
  });

  it("month: the 1st to today, last month, and its same days, cut at its end", () => {
    expect(resolvePeriod("month", "2027-03-15", FIRST_DAY)).toMatchObject({
      current: range("2027-03-01", "2027-03-15"),
      previous: range("2027-02-01", "2027-02-28"),
      comparison: range("2027-02-01", "2027-02-15"),
    });
    expect(resolvePeriod("month", "2027-03-31", FIRST_DAY).comparison).toEqual(range("2027-02-01", "2027-02-28"));
    expect(resolvePeriod("month", "2028-03-31", FIRST_DAY).previous).toEqual(range("2028-02-01", "2028-02-29"));
    expect(resolvePeriod("month", "2027-01-01", FIRST_DAY)).toMatchObject({
      previous: range("2026-12-01", "2026-12-31"),
      comparison: range("2026-12-01", "2026-12-01"),
    });
  });

  it("6 months: from the 1st of the month 5 months back, and the 6 months before", () => {
    expect(resolvePeriod("6months", "2026-12-14", FIRST_DAY)).toMatchObject({
      current: range("2026-07-01", "2026-12-14"),
      previous: range("2026-01-01", "2026-06-30"),
      comparison: range("2026-01-01", "2026-06-14"),
    });
    expect(resolvePeriod("6months", "2027-08-31", FIRST_DAY)).toMatchObject({
      current: range("2027-03-01", "2027-08-31"),
      previous: range("2026-09-01", "2027-02-28"),
      comparison: range("2026-09-01", "2027-02-28"),
    });
  });

  it("year: 1 January to today, and last year up to the same date (29 February → 28 February)", () => {
    expect(resolvePeriod("year", "2028-02-29", FIRST_DAY)).toMatchObject({
      current: range("2028-01-01", "2028-02-29"),
      previous: range("2027-01-01", "2027-12-31"),
      comparison: range("2027-01-01", "2027-02-28"),
    });
  });

  it("all time: from the first day of data, with nothing to compare with", () => {
    expect(resolvePeriod("all", "2026-12-14", FIRST_DAY)).toEqual({ kind: "all", current: range(FIRST_DAY, "2026-12-14"), previous: null, comparison: null });
  });

  it("custom: the same number of days just before", () => {
    expect(resolvePeriod("custom", "2026-12-20", FIRST_DAY, range("2026-12-15", "2026-12-17"))).toMatchObject({
      current: range("2026-12-15", "2026-12-17"),
      previous: range("2026-12-12", "2026-12-14"),
      comparison: range("2026-12-12", "2026-12-14"),
    });
  });
});

describe("topCandidates", () => {
  const today = "2026-12-14";
  const candidates = (kind: Parameters<typeof resolvePeriod>[0], on = today, custom?: { from: string; to: string }) =>
    topCandidates(resolvePeriod(kind, on, FIRST_DAY, custom), on, FIRST_DAY);

  it("offers every day, ISO week, month and year with data, cut to the days with data", () => {
    expect(candidates("today")).toHaveLength(7);
    expect(candidates("today")[0]).toEqual(range(FIRST_DAY, FIRST_DAY));
    expect(candidates("week")).toEqual([range(FIRST_DAY, "2026-12-13"), range("2026-12-14", "2026-12-14")]);
    expect(candidates("month")).toEqual([range(FIRST_DAY, today)]);
    expect(candidates("month", "2027-02-10")).toEqual([range(FIRST_DAY, "2026-12-31"), range("2027-01-01", "2027-01-31"), range("2027-02-01", "2027-02-10")]);
    expect(candidates("year", "2027-02-10")).toEqual([range(FIRST_DAY, "2026-12-31"), range("2027-01-01", "2027-02-10")]);
  });

  it("offers 6-month windows starting on the 1st of a month, oldest first", () => {
    expect(candidates("6months")).toEqual([range(FIRST_DAY, today)]);
    expect(candidates("6months", "2027-02-10")).toEqual([range(FIRST_DAY, "2026-12-31"), range(FIRST_DAY, "2027-01-31"), range(FIRST_DAY, "2027-02-10")]);
  });

  it("offers every window of a custom period's length, or the period alone when the data is shorter", () => {
    expect(candidates("custom", today, range("2026-12-12", "2026-12-14"))).toEqual([
      range("2026-12-08", "2026-12-10"),
      range("2026-12-09", "2026-12-11"),
      range("2026-12-10", "2026-12-12"),
      range("2026-12-11", "2026-12-13"),
      range("2026-12-12", "2026-12-14"),
    ]);
    expect(candidates("custom", today, range("2026-12-08", "2026-12-14"))).toEqual([range("2026-12-08", "2026-12-14")]);
  });

  it("offers nothing for all time", () => {
    expect(candidates("all")).toEqual([]);
  });
});

describe("changePercent", () => {
  it("is the change in percent, one decimal", () => {
    expect(changePercent(12, 10)).toBe(20);
    expect(changePercent(9, 12)).toBe(-25);
    expect(changePercent(10, 3)).toBe(233.3);
  });

  it("is null when either side is missing or 0", () => {
    expect(changePercent(null, 10)).toBeNull();
    expect(changePercent(10, null)).toBeNull();
    expect(changePercent(0, 10)).toBeNull();
    expect(changePercent(10, 0)).toBeNull();
  });
});
