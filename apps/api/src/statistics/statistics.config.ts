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

/** The first day the statistics count from: "All time" starts here, and a custom period can't start earlier. */
export const STATISTICS_FIRST_DAY = "2026-12-08";

/** Per client IP: generous for a person browsing the sheets, tight for a script. */
export const STATISTICS_LIMIT = { default: { limit: 60, ttl: 60_000 } };
