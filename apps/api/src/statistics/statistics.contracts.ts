import { z } from "zod";

/**
 * Public Statistics routes (/api/statistics/*): queries (validated) and responses (stable JSON, no personal data).
 * Every figure always has a field, a unit and, when it can't be shown, a status and a reason; a figure built in a
 * later step only changes from "not_yet_available" to a value.
 */

export const PERIOD_KINDS = ["today", "week", "month", "6months", "year", "all", "custom"] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

/** UN M49 regions, the location filter's chips. */
export const REGIONS = ["africa", "americas", "asia", "europe", "oceania"] as const;
export type Region = (typeof REGIONS)[number];

/** The 25 statistics of the design, by their key in URLs. */
export const STATISTIC_KEYS = [
  "visits",
  "page-views",
  "pages-per-visit",
  "unique-visitors",
  "returning-visits",
  "countries",
  "languages",
  "devices",
  "channels",
  "landing-pages",
  "pages",
  "waitlist",
  "feedbacks",
  "issues",
  "balance",
  "expenses-sum",
  "expenses",
  "median-expense",
  "donations-sum",
  "donations",
  "median-donation",
  "monthly-plans",
  "page-weight",
  "emissions-per-view",
  "emissions",
] as const;
export type StatisticKey = (typeof STATISTIC_KEYS)[number];

/** The list sheets (rows, Other and Unknown). */
export const LIST_KEYS = ["countries", "languages", "devices", "channels", "landing-pages", "pages", "page-weight", "emissions-per-view"] as const;
export type ListKey = (typeof LIST_KEYS)[number];

/** The detail sheets (current, previous, top): every statistic with a single value (the six lists open a list sheet). */
export const DETAIL_KEYS = [
  "visits",
  "page-views",
  "pages-per-visit",
  "unique-visitors",
  "returning-visits",
  "waitlist",
  "feedbacks",
  "issues",
  "balance",
  "expenses-sum",
  "expenses",
  "median-expense",
  "donations-sum",
  "donations",
  "median-donation",
  "monthly-plans",
  "page-weight",
  "emissions-per-view",
  "emissions",
] as const satisfies readonly StatisticKey[];
export type DetailKey = (typeof DETAIL_KEYS)[number];

/** "a,b" or repeated params → a list without repeats (after each item is normalised: "ch,CH" is one country). */
const list = <T extends z.ZodType<string, string>>(item: T, max: number) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((value) => (Array.isArray(value) ? value : value ? value.split(",") : []).map((part) => part.trim()).filter(Boolean))
    .pipe(z.array(item).max(max))
    .transform((items) => [...new Set(items)]);

const countryCode = z
  .string()
  .transform((code) => code.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2}$/, "Use two-letter country codes."));

/**
 * Every route's query. `from` and `to` go with `period=custom` only; the checks that need today's date (not in the
 * future, not before the first day of data) are made by the service.
 */
export const StatisticsQuery = z
  .strictObject({
    period: z.enum(PERIOD_KINDS).default("month"),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    countries: list(countryCode, 50),
    regions: list(z.enum(REGIONS), REGIONS.length),
  })
  .superRefine((query, context) => {
    if (query.period !== "custom") {
      for (const key of ["from", "to"] as const) {
        if (query[key]) context.addIssue({ code: "custom", path: [key], message: "Only with a custom period." });
      }
      return;
    }
    for (const key of ["from", "to"] as const) {
      if (!query[key]) context.addIssue({ code: "custom", path: [key], message: "Required with a custom period." });
    }
    if (query.from && query.to && query.from > query.to) {
      context.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    }
  });
export type StatisticsQuery = z.output<typeof StatisticsQuery>;

export const DetailParam = z.enum(DETAIL_KEYS, { error: "Unknown statistic." });
export const ListParam = z.enum(LIST_KEYS, { error: "Unknown list." });

export type StatStatus = "ok" | "no_data" | "suppressed" | "unavailable";
export type StatUnit = "count" | "decimal" | "chf" | "kg_co2e" | "g_co2e" | "mb";
export type StatReason =
  | "below_threshold"
  | "not_collected"
  | "stripe_sandbox"
  | "wise_not_connected"
  | "no_geolocation"
  | "no_raw_data"
  | "source_down"
  | "no_measurement"
  | "not_by_location"
  /** Built in a later release; the page leaves these figures out. */
  | "not_yet_available";

export interface Stat {
  status: StatStatus;
  /** A count; CHF in minor units (rappen); kg, g or MB as numbers. Null unless the status is "ok". */
  value: number | null;
  unit: StatUnit;
  reason?: StatReason;
  /** Snapshots (the Wise balance): the reading's date. */
  asOf?: string;
}

export interface TopItem {
  status: StatStatus;
  key: string | null;
  label: string | null;
  reason?: StatReason;
}

/** Inclusive calendar dates (YYYY-MM-DD) in Europe/Zurich. */
export interface DateRange {
  from: string;
  to: string;
}

export interface PeriodDto extends DateRange {
  kind: PeriodKind;
  timezone: "Europe/Zurich";
}

export interface LocationDto {
  countries: string[];
  regions: Region[];
}

export interface MapDto {
  status: StatStatus;
  reason?: StatReason;
  countries: { code: string; region: Region | "unknown"; visits: number | null }[];
  unknown: number | null;
}

/** GET /api/statistics: every tile of every section, plus the map. */
export interface StatisticsResponse {
  period: PeriodDto;
  location: LocationDto | null;
  threshold: number;
  generatedAt: string;
  sources: { matomo: { status: "ok" | "stale" | "unavailable"; dataThrough: string | null } };
  map: MapDto;
  traffic: { visits: Stat; pageViews: Stat; pagesPerVisit: Stat; uniqueVisitors: Stat; returningVisits: Stat };
  context: { topCountry: TopItem; topLanguage: TopItem; topDevice: TopItem; topChannel: TopItem; topLandingPage: TopItem; mostVisitedPage: TopItem };
  participation: { waitlist: Stat; feedbacks: Stat; issues: Stat };
  treasury: {
    balance: Stat;
    donationsSum: Stat;
    expensesSum: Stat;
    donations: Stat;
    medianDonation: Stat;
    monthlyPlans: Stat;
    expenses: Stat;
    medianExpense: Stat;
  };
  footprint: { emissions: Stat; perView: Stat & { model?: string }; pageWeight: Stat & { measuredOn?: string } };
}

/** GET /api/statistics/:stat/detail: the period, the one before it, and the best period of the same kind. */
export interface DetailResponse {
  stat: DetailKey;
  period: PeriodDto;
  location: LocationDto | null;
  threshold: number;
  /** `changePercent` compares with the same elapsed part of the previous period; null when either side isn't "ok" or is 0. */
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

/** GET /api/statistics/:list/list: the rows shown, with small groups pooled into Other. */
export interface ListResponse {
  list: ListKey;
  period: PeriodDto;
  location: LocationDto | null;
  threshold: number;
  total: Stat;
  rows: ListRow[];
  other: Stat;
  unknown: Stat;
}
