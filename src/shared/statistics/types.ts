/**
 * The public Statistics API's answers, as the page reads them (apps/api/src/statistics/statistics.contracts.ts; ADR
 * 026). Only the fields the page uses are listed; every figure carries a status, and a value only when it is "ok".
 */

export type StatStatus = "ok" | "no_data" | "suppressed" | "unavailable";
export type StatUnit = "count" | "decimal" | "chf" | "kg_co2e" | "g_co2e" | "mb";

export interface Stat {
  status: StatStatus;
  value: number | null;
  unit: StatUnit;
  reason?: string;
}

export interface TopItem {
  status: StatStatus;
  key: string | null;
  label: string | null;
  reason?: string;
}

/** Inclusive calendar dates (YYYY-MM-DD) in Europe/Zurich. */
export interface DateRange {
  from: string;
  to: string;
}

export type PeriodKind = "today" | "week" | "month" | "6months" | "year" | "all" | "custom";

export interface PeriodDto extends DateRange {
  kind: PeriodKind;
}

/** GET /api/statistics (the fields the page shows). */
export interface StatisticsOverview {
  period: PeriodDto;
  traffic: { visits: Stat; pageViews: Stat; pagesPerVisit: Stat };
  context: { topCountry: TopItem };
  participation: { feedbacks: Stat; issues: Stat };
}

/** GET /api/statistics/:stat/detail. */
export interface StatisticDetail {
  period: PeriodDto;
  current: DateRange & Stat & { changePercent: number | null };
  previous: (DateRange & Stat) | null;
  top: (DateRange & Stat) | null;
}

export interface ListRow {
  key: string;
  label: string;
  value: number;
  /** Of the list's total, 0 to 1. */
  share: number;
}

/** GET /api/statistics/:list/list. */
export interface StatisticList {
  period: PeriodDto;
  total: Stat;
  rows: ListRow[];
  other: Stat;
  unknown: Stat;
}
