/**
 * What the public Statistics page shows. The API answers every statistic of the design (ADR 026); the page shows
 * only the ones built and released, listed here. A statistic built later appears when its key is added, with its
 * tile and sheet.
 */

/** The single-value statistics shipped, each with a detail sheet (18 December 2026). */
export const SHIPPED_DETAILS = ["visits", "page-views", "pages-per-visit", "feedbacks", "issues"] as const;
export type ShippedDetail = (typeof SHIPPED_DETAILS)[number];

/** The lists shipped, each opened from its top tile. */
export const SHIPPED_LISTS = ["countries"] as const;
export type ShippedList = (typeof SHIPPED_LISTS)[number];

export const SHIPPED_STATISTICS: readonly string[] = [...SHIPPED_DETAILS, ...SHIPPED_LISTS];

/** True when the page shows this statistic. */
export const isShipped = (key: string) => SHIPPED_STATISTICS.includes(key);

/** The period chips (Statistics.pdf p9), in their order; no custom range yet. */
export const PERIOD_CHIPS = ["week", "month", "6months", "year", "all"] as const;
export type PeriodChip = (typeof PERIOD_CHIPS)[number];
export const DEFAULT_PERIOD: PeriodChip = "month";

/** The `period` search parameter: one of the chips, else the default. */
export function parsePeriod(value: string | string[] | undefined): PeriodChip {
  const raw = Array.isArray(value) ? value[0] : value;
  return PERIOD_CHIPS.find((chip) => chip === raw) ?? DEFAULT_PERIOD;
}

/** The page's address for a period (the default has none). */
export const statisticsHref = (period: PeriodChip) => (period === DEFAULT_PERIOD ? "/statistics" : `/statistics?period=${period}`);
