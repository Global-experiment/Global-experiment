import type { DateRange, PeriodKind } from "./statistics.contracts.js";

/**
 * Statistics periods on calendar dates (YYYY-MM-DD, Europe/Zurich, both ends included). The dates are already
 * Zurich's, so the arithmetic below works on plain calendar days and is not affected by summer time.
 */

export interface ResolvedPeriod {
  kind: PeriodKind;
  current: DateRange;
  /** The whole period before (null for "all"). */
  previous: DateRange | null;
  /** The same elapsed part of the previous period, which the change % compares with (null for "all"). */
  comparison: DateRange | null;
}

const DAY_MS = 86_400_000;

const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toDate = (time: number) => new Date(time).toISOString().slice(0, 10);

export const addDays = (date: string, days: number) => toDate(toTime(date) + days * DAY_MS);

/** Days from `from` to `to`, both included. */
export const dayCount = ({ from, to }: DateRange) => Math.round((toTime(to) - toTime(from)) / DAY_MS) + 1;

const minDate = (a: string, b: string) => (a < b ? a : b);
const maxDate = (a: string, b: string) => (a > b ? a : b);

function parts(date: string) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return { year, month, day };
}

const lastDayOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The same day `months` months later or earlier, kept within the month (31 Mar − 1 month = 28 or 29 Feb). */
export function addMonths(date: string, months: number): string {
  const { year, month, day } = parts(date);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  const targetDay = Math.min(day, lastDayOfMonth(targetYear, targetMonth));
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const monthEnd = (date: string) => addDays(addMonths(monthStart(date), 1), -1);
const yearStart = (date: string) => `${date.slice(0, 4)}-01-01`;

/** Monday of the ISO week of `date`. */
export function isoWeekStart(date: string): string {
  const weekday = new Date(toTime(date)).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

/**
 * The current period, the one before it and the like-for-like part of the one before, for `today` (Zurich's date).
 * `custom` takes `from` and `to`, already checked against today and the first day of data.
 */
export function resolvePeriod(kind: PeriodKind, today: string, firstDay: string, custom?: DateRange): ResolvedPeriod {
  switch (kind) {
    case "today": {
      const yesterday = addDays(today, -1);
      return { kind, current: { from: today, to: today }, previous: { from: yesterday, to: yesterday }, comparison: { from: yesterday, to: yesterday } };
    }
    case "week": {
      const from = isoWeekStart(today);
      const previousFrom = addDays(from, -7);
      return {
        kind,
        current: { from, to: today },
        previous: { from: previousFrom, to: addDays(from, -1) },
        comparison: { from: previousFrom, to: addDays(today, -7) },
      };
    }
    case "month": {
      const from = monthStart(today);
      const previousFrom = addMonths(from, -1);
      const previousTo = addDays(from, -1);
      return {
        kind,
        current: { from, to: today },
        previous: { from: previousFrom, to: previousTo },
        comparison: { from: previousFrom, to: minDate(addDays(previousFrom, dayCount({ from, to: today }) - 1), previousTo) },
      };
    }
    case "6months": {
      const from = addMonths(monthStart(today), -5);
      const previousFrom = addMonths(from, -6);
      const previousTo = addDays(from, -1);
      return {
        kind,
        current: { from, to: today },
        previous: { from: previousFrom, to: previousTo },
        comparison: { from: previousFrom, to: minDate(addMonths(today, -6), previousTo) },
      };
    }
    case "year": {
      const from = yearStart(today);
      const previousFrom = addMonths(from, -12);
      return {
        kind,
        current: { from, to: today },
        previous: { from: previousFrom, to: addDays(from, -1) },
        comparison: { from: previousFrom, to: addMonths(today, -12) },
      };
    }
    case "all":
      return { kind, current: { from: firstDay, to: today }, previous: null, comparison: null };
    case "custom": {
      if (!custom) throw new Error("A custom period needs its dates.");
      const length = dayCount(custom);
      const previous = { from: addDays(custom.from, -length), to: addDays(custom.from, -1) };
      return { kind, current: custom, previous, comparison: previous };
    }
  }
}

/**
 * The periods "Top" chooses from: every day, ISO week, month, 6-month window starting on the 1st of a month, year,
 * or window of a custom period's length, that holds data, each cut to the days with data. Oldest first; none for
 * "all".
 */
export function topCandidates(period: ResolvedPeriod, today: string, firstDay: string): DateRange[] {
  const clip = (range: DateRange): DateRange => ({ from: maxDate(range.from, firstDay), to: minDate(range.to, today) });
  const walk = (start: string, next: (from: string) => string, end: (from: string) => string) => {
    const windows: DateRange[] = [];
    for (let from = start; from <= today; from = next(from)) windows.push(clip({ from, to: end(from) }));
    return windows;
  };
  switch (period.kind) {
    case "today":
      return walk(
        firstDay,
        (from) => addDays(from, 1),
        (from) => from,
      );
    case "week":
      return walk(
        isoWeekStart(firstDay),
        (from) => addDays(from, 7),
        (from) => addDays(from, 6),
      );
    case "month":
      return walk(monthStart(firstDay), (from) => addMonths(from, 1), monthEnd);
    case "6months": {
      // Back from the current window one month at a time; windows reaching before the data cut to the same days.
      const windows: DateRange[] = [];
      const end = (from: string) => addDays(addMonths(from, 6), -1);
      for (let from = period.current.from; end(from) >= firstDay; from = addMonths(from, -1)) {
        const window = clip({ from, to: end(from) });
        if (windows[0]?.from !== window.from || windows[0]?.to !== window.to) windows.unshift(window);
      }
      return windows;
    }
    case "year":
      return walk(
        yearStart(firstDay),
        (from) => addMonths(from, 12),
        (from) => `${from.slice(0, 4)}-12-31`,
      );
    case "all":
      return [];
    case "custom": {
      const length = dayCount(period.current);
      const lastStart = addDays(today, -(length - 1));
      if (lastStart < firstDay) return [period.current];
      const windows: DateRange[] = [];
      for (let from = firstDay; from <= lastStart; from = addDays(from, 1)) windows.push({ from, to: addDays(from, length - 1) });
      return windows;
    }
  }
}

/**
 * The change from `previous` to `current` in percent, one decimal. Null when either side is missing or 0, as a
 * percentage of nothing means nothing.
 */
export function changePercent(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || current === 0 || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
