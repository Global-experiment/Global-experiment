/**
 * Fixed settings of the public Statistics. The smallest group size itself comes from the environment
 * (STATS_MIN_GROUP, default 10).
 */

/** What the small-number rule applies to: every figure ("all"), or only breakdowns, with totals always shown. */
export type ThresholdScope = "breakdowns" | "all";

/**
 * The association's decision of 2026-12-14: the rule applies to breakdowns (countries, pages, groups, top tiles),
 * and headline totals are always shown. Set to "all" to withhold small totals too.
 */
export const THRESHOLD_SCOPE: ThresholdScope = "breakdowns";

/** Injects THRESHOLD_SCOPE into the service, so the tests can run both scopes. */
export const STATISTICS_SCOPE = Symbol("STATISTICS_SCOPE");

/** Where a statistic's figures come from. */
export type StatisticSource = "matomo" | "participation";

/**
 * Each source's first day of data: "All time" for a statistic starts at its source's first day, and a period that ends
 * before it is "no data". Matomo was installed on 8 Dec 2026. Feedbacks and issues count from the public statistics
 * release on 18 Dec 2026: the submissions before it are release tests (the association, 2026-12-16).
 */
export const SOURCE_FIRST_DAY: Record<StatisticSource, string> = { matomo: "2026-12-08", participation: "2026-12-18" };

/**
 * The earliest source's first day: where "All time" starts on the overview and for a statistic without a source yet,
 * and the earliest start of a custom period.
 */
export const STATISTICS_FIRST_DAY = "2026-12-08";

/**
 * Matomo, server-side only (plan c): a request's time limit, the pause after a failure, and how often the recent days
 * (today and yesterday, still being archived) are fetched again. Earlier days are kept once fetched.
 */
export const MATOMO_TIMEOUT_MS = 5_000;
export const MATOMO_BACKOFF_MS = 60_000;
export const MATOMO_REFRESH_MS = 15 * 60_000;

/** Per client IP: generous for a person browsing the sheets, tight for a script. */
export const STATISTICS_LIMIT = { default: { limit: 60, ttl: 60_000 } };
