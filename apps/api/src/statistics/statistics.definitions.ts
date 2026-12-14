import type { FigureKind } from "./small-numbers.js";
import { SOURCE_FIRST_DAY, STATISTICS_FIRST_DAY, type StatisticSource } from "./statistics.config.js";
import type { StatisticKey, StatReason, StatStatus, StatUnit } from "./statistics.contracts.js";

/**
 * Each statistic's unit, its kind for the small-number rule, its source, and what it answers until it is
 * calculated. A figure built in a later step gets its calculation; its unit, kind and source stay.
 */
export interface StatisticDefinition {
  unit: StatUnit;
  kind: FigureKind;
  /** Null until the step that builds the statistic sets its source and first day. */
  source: StatisticSource | null;
  pending: { status: StatStatus; reason: StatReason };
}

/** Not built yet: built in a later release; the page leaves it out. */
const LATER = { status: "unavailable", reason: "not_yet_available" } as const;

export const STATISTICS: Record<StatisticKey, StatisticDefinition> = {
  visits: { unit: "count", kind: "total", source: "matomo", pending: LATER },
  "page-views": { unit: "count", kind: "total", source: "matomo", pending: LATER },
  "pages-per-visit": { unit: "decimal", kind: "total", source: "matomo", pending: LATER },
  "unique-visitors": { unit: "count", kind: "total", source: "matomo", pending: LATER },
  "returning-visits": { unit: "count", kind: "total", source: "matomo", pending: LATER },
  countries: { unit: "count", kind: "breakdown", source: "matomo", pending: LATER },
  languages: { unit: "count", kind: "breakdown", source: "matomo", pending: LATER },
  devices: { unit: "count", kind: "breakdown", source: "matomo", pending: LATER },
  channels: { unit: "count", kind: "breakdown", source: "matomo", pending: LATER },
  "landing-pages": { unit: "count", kind: "breakdown", source: "matomo", pending: LATER },
  pages: { unit: "count", kind: "breakdown", source: "matomo", pending: LATER },
  // The waitlist form stores nothing yet.
  waitlist: { unit: "count", kind: "total", source: null, pending: { status: "no_data", reason: "not_collected" } },
  feedbacks: { unit: "count", kind: "total", source: "participation", pending: LATER },
  issues: { unit: "count", kind: "total", source: "participation", pending: LATER },
  // Read from Wise once the account is connected (deferred step).
  balance: { unit: "chf", kind: "total", source: null, pending: { status: "no_data", reason: "wise_not_connected" } },
  // The three expense figures are built in January.
  "expenses-sum": { unit: "chf", kind: "total", source: null, pending: LATER },
  expenses: { unit: "count", kind: "total", source: null, pending: LATER },
  "median-expense": { unit: "chf", kind: "total", source: null, pending: LATER },
  // Donations count once Stripe takes real payments (deferred step); the donation median stays withheld for small groups.
  "donations-sum": { unit: "chf", kind: "total", source: null, pending: { status: "no_data", reason: "stripe_sandbox" } },
  donations: { unit: "count", kind: "total", source: null, pending: { status: "no_data", reason: "stripe_sandbox" } },
  "median-donation": { unit: "chf", kind: "breakdown", source: null, pending: { status: "no_data", reason: "stripe_sandbox" } },
  "monthly-plans": { unit: "count", kind: "total", source: null, pending: { status: "no_data", reason: "stripe_sandbox" } },
  // The footprint is worked out from Matomo's page views.
  "page-weight": { unit: "mb", kind: "total", source: "matomo", pending: LATER },
  "emissions-per-view": { unit: "g_co2e", kind: "total", source: "matomo", pending: LATER },
  emissions: { unit: "kg_co2e", kind: "total", source: "matomo", pending: LATER },
};

/** Where "All time" starts for a statistic: its source's first day, or the earliest one while it has no source. */
export function firstDayOf(key: StatisticKey): string {
  const { source } = STATISTICS[key];
  return source ? SOURCE_FIRST_DAY[source] : STATISTICS_FIRST_DAY;
}
