import type { FigureKind } from "./small-numbers.js";
import type { StatisticKey, StatReason, StatStatus, StatUnit } from "./statistics.contracts.js";

/**
 * Each statistic's unit, its kind for the small-number rule, and what it answers until it is calculated. A figure
 * built in a later step gets its calculation; its unit and kind stay.
 */
export interface StatisticDefinition {
  unit: StatUnit;
  kind: FigureKind;
  pending: { status: StatStatus; reason: StatReason };
}

/** Not built yet: built in a later release; the page leaves it out. */
const LATER = { status: "unavailable", reason: "not_yet_available" } as const;

export const STATISTICS: Record<StatisticKey, StatisticDefinition> = {
  visits: { unit: "count", kind: "total", pending: LATER },
  "page-views": { unit: "count", kind: "total", pending: LATER },
  "pages-per-visit": { unit: "decimal", kind: "total", pending: LATER },
  "unique-visitors": { unit: "count", kind: "total", pending: LATER },
  "returning-visits": { unit: "count", kind: "total", pending: LATER },
  countries: { unit: "count", kind: "breakdown", pending: LATER },
  languages: { unit: "count", kind: "breakdown", pending: LATER },
  devices: { unit: "count", kind: "breakdown", pending: LATER },
  channels: { unit: "count", kind: "breakdown", pending: LATER },
  "landing-pages": { unit: "count", kind: "breakdown", pending: LATER },
  pages: { unit: "count", kind: "breakdown", pending: LATER },
  // The waitlist form stores nothing yet.
  waitlist: { unit: "count", kind: "total", pending: { status: "no_data", reason: "not_collected" } },
  feedbacks: { unit: "count", kind: "total", pending: LATER },
  issues: { unit: "count", kind: "total", pending: LATER },
  // Read from Wise once the account is connected (deferred step).
  balance: { unit: "chf", kind: "total", pending: { status: "no_data", reason: "wise_not_connected" } },
  "expenses-sum": { unit: "chf", kind: "total", pending: LATER },
  expenses: { unit: "count", kind: "total", pending: LATER },
  "median-expense": { unit: "chf", kind: "total", pending: LATER },
  // Donations count once Stripe takes real payments (deferred step); the donation median stays withheld for small groups.
  "donations-sum": { unit: "chf", kind: "total", pending: { status: "no_data", reason: "stripe_sandbox" } },
  donations: { unit: "count", kind: "total", pending: { status: "no_data", reason: "stripe_sandbox" } },
  "median-donation": { unit: "chf", kind: "breakdown", pending: { status: "no_data", reason: "stripe_sandbox" } },
  "monthly-plans": { unit: "count", kind: "total", pending: { status: "no_data", reason: "stripe_sandbox" } },
  "page-weight": { unit: "mb", kind: "total", pending: LATER },
  "emissions-per-view": { unit: "g_co2e", kind: "total", pending: LATER },
  emissions: { unit: "kg_co2e", kind: "total", pending: LATER },
};
