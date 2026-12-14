import type { DateRange, PeriodKind } from "./types";

/**
 * The period labels of the detail sheets (Statistics.pdf p11–p13): the current period, the one before, and the best
 * one, named after its kind ("December 2025", "8–14 Dec 2025", "12 Dec 2025").
 */

const CURRENT: Record<PeriodKind, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  "6months": "Last 6 months",
  year: "This year",
  all: "All time",
  custom: "Selected period",
};

const PREVIOUS: Record<PeriodKind, string> = {
  today: "Yesterday",
  week: "Last week",
  month: "Last month",
  "6months": "Previous 6 months",
  year: "Last year",
  all: "",
  custom: "Period before",
};

export const currentLabel = (kind: PeriodKind) => CURRENT[kind];
export const previousLabel = (kind: PeriodKind) => PREVIOUS[kind];

/** The chip's name in the period field and sheet. */
export const chipLabel = (kind: PeriodKind) => CURRENT[kind];

const parse = (date: string) => new Date(`${date}T12:00:00Z`);
const format = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(parse(date));

const day = (date: string) => format(date, { day: "numeric", month: "short", year: "numeric" });

/** "8–14 Dec 2025", "29 Dec 2025–4 Jan 2026", "28 Nov–4 Dec 2025". */
function range({ from, to }: DateRange): string {
  if (from === to) return day(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const sameMonth = sameYear && from.slice(5, 7) === to.slice(5, 7);
  if (sameMonth) return `${format(from, { day: "numeric" })}–${day(to)}`;
  if (sameYear) return `${format(from, { day: "numeric", month: "short" })}–${day(to)}`;
  return `${day(from)}–${day(to)}`;
}

/** The best period's name, after its kind. */
export function topLabel(kind: PeriodKind, period: DateRange): string {
  switch (kind) {
    case "today":
      return day(period.from);
    case "month":
      return format(period.from, { month: "long", year: "numeric" });
    case "year":
      return period.from.slice(0, 4);
    case "6months": {
      const month = (date: string) => format(date, { month: "short" });
      const fromYear = period.from.slice(0, 4);
      const toYear = period.to.slice(0, 4);
      return fromYear === toYear ? `${month(period.from)}–${month(period.to)} ${toYear}` : `${month(period.from)} ${fromYear}–${month(period.to)} ${toYear}`;
    }
    default:
      return range(period);
  }
}

/** A list sheet's heading with its period (p32): "Visits by country this month", "…, all time". */
export function listHeading(name: string, kind: PeriodKind): string {
  if (kind === "all") return `${name}, all time`;
  if (kind === "6months") return `${name} in the last 6 months`;
  return `${name} ${CURRENT[kind].toLowerCase()}`;
}
