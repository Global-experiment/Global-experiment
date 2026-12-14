import { countStat, type FigureKind, type ThresholdRule } from "./small-numbers.js";
import type { DateRange, Stat } from "./statistics.contracts.js";

/** A figure per Zurich calendar day (YYYY-MM-DD); a day without any is absent. */
export type DailySeries = Map<string, number>;

/** The sum of the days from `range.from` to `range.to`, both included. */
export function sumDays(series: DailySeries, range: DateRange): number {
  let sum = 0;
  for (const [day, value] of series) if (day >= range.from && day <= range.to) sum += value;
  return sum;
}

/**
 * A count over a range, through the small-number rule (as a total unless `kind` says otherwise: a count limited to a
 * location is a breakdown). A range that ends before the source's first day is "no data": nothing was recorded then,
 * so 0 would be wrong.
 */
export function countOver(series: DailySeries, range: DateRange, firstDay: string, rule: ThresholdRule, kind: FigureKind = "total"): Stat {
  if (range.to < firstDay) return { status: "no_data", value: null, unit: "count" };
  return countStat(sumDays(series, range), kind, rule);
}

/**
 * The best of the candidate windows: the highest sum, the most recent one on a tie. Null when every window is 0, as
 * there is then no best period.
 */
export function bestWindow(series: DailySeries, windows: DateRange[]): { range: DateRange; value: number } | null {
  let best: { range: DateRange; value: number } | null = null;
  for (const range of windows) {
    const value = sumDays(series, range);
    if (value > 0 && (!best || value >= best.value)) best = { range, value };
  }
  return best;
}

/** `numerator ÷ denominator` over a range, one decimal; null when the denominator is 0 (nothing to divide by). */
export function ratioOver(numerator: DailySeries, denominator: DailySeries, range: DateRange): { value: number | null; basis: number } {
  const basis = sumDays(denominator, range);
  return { value: basis === 0 ? null : Math.round((sumDays(numerator, range) / basis) * 10) / 10, basis };
}

/**
 * The best of the candidate windows for a ratio (pages per visit): the highest value, the most recent on a tie. Null
 * when no window has a denominator.
 */
export function bestRatioWindow(
  numerator: DailySeries,
  denominator: DailySeries,
  windows: DateRange[],
): { range: DateRange; value: number; basis: number } | null {
  let best: { range: DateRange; value: number; basis: number } | null = null;
  for (const range of windows) {
    const { value, basis } = ratioOver(numerator, denominator, range);
    if (value !== null && (!best || value >= best.value)) best = { range, value, basis };
  }
  return best;
}
