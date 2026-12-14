import type { ThresholdScope } from "./statistics.config.js";
import type { Stat, StatUnit, TopItem } from "./statistics.contracts.js";

/**
 * The small-number rule, applied on the server before anything is cached or sent, so no group smaller than the
 * threshold can be singled out:
 * - a count from 1 to threshold − 1 is withheld ("suppressed"); a measured 0 is shown;
 * - a sum, median or average is shown only when the count behind it reaches the threshold;
 * - in a list, rows below the threshold are pooled into Other; if Other is still between 1 and threshold − 1, the
 *   smallest shown rows join it until it reaches the threshold, so "total − shown rows" never reveals a small group;
 * - a top tile names a leader only when its row is shown and isn't tied.
 *
 * Each figure declares its kind: breakdowns (rows, Other, Unknown, top tiles) always follow the rule; totals and the
 * figures derived from them follow it only when the scope is "all".
 */

export type FigureKind = "total" | "breakdown";

export interface ThresholdRule {
  /** The smallest group shown (STATS_MIN_GROUP). */
  minGroup: number;
  scope: ThresholdScope;
}

const applies = (kind: FigureKind, rule: ThresholdRule) => kind === "breakdown" || rule.scope === "all";

const suppressed = (unit: StatUnit): Stat => ({ status: "suppressed", value: null, unit, reason: "below_threshold" });

/** A count (visits, feedbacks, expenses…). */
export function countStat(value: number, kind: FigureKind, rule: ThresholdRule): Stat {
  if (applies(kind, rule) && value > 0 && value < rule.minGroup) return suppressed("count");
  return { status: "ok", value, unit: "count" };
}

/**
 * A sum, median or average over `basis` items (`value` null when it can't be calculated, e.g. the median of
 * nothing, which is "no data").
 */
export function derivedStat(value: number | null, basis: number, unit: StatUnit, kind: FigureKind, rule: ThresholdRule): Stat {
  if (value === null) return { status: "no_data", value: null, unit };
  if (applies(kind, rule) && basis < rule.minGroup) return suppressed(unit);
  return { status: "ok", value, unit };
}

export interface BreakdownRow {
  key: string;
  label: string;
  value: number;
}

export interface PooledBreakdown {
  /** The rows shown, largest first (ties by label). */
  rows: BreakdownRow[];
  other: Stat;
  unknown: Stat;
}

const byValue = (a: BreakdownRow, b: BreakdownRow) => b.value - a.value || a.label.localeCompare(b.label, "en");

/**
 * Pools a breakdown's small groups. `unknown` is the part with no known value (an unknown country, language…): it
 * follows the same rule, and joins Other when it is too small to show alone. `pooled` is an amount already withheld
 * by an earlier level (e.g. the countries of hidden regions): it starts Other.
 */
export function poolBreakdown(input: BreakdownRow[], unknown: number, rule: ThresholdRule, pooled = 0): PooledBreakdown {
  const sorted = [...input].sort(byValue);
  const rows = sorted.filter((row) => row.value === 0 || row.value >= rule.minGroup);
  let other = pooled + sorted.filter((row) => row.value > 0 && row.value < rule.minGroup).reduce((sum, row) => sum + row.value, 0);
  let unknownShown = unknown === 0 || unknown >= rule.minGroup;
  if (!unknownShown) other += unknown;

  // Anti-differencing: the smallest shown rows join a small Other until it can be shown.
  while (other > 0 && other < rule.minGroup) {
    const smallest = rows.findLastIndex((row) => row.value > 0);
    if (smallest === -1) break;
    other += rows[smallest]!.value;
    rows.splice(smallest, 1);
  }
  // No shown row is left to join it: Unknown joins instead, or "total − Unknown" would give the small Other away.
  if (other > 0 && other < rule.minGroup && unknownShown && unknown > 0) {
    other += unknown;
    unknownShown = false;
  }

  return {
    rows,
    other: other > 0 && other < rule.minGroup ? suppressed("count") : { status: "ok", value: other, unit: "count" },
    unknown: unknownShown ? { status: "ok", value: unknown, unit: "count" } : suppressed("count"),
  };
}

/** The top tile: the leading shown row, unless it is tied with the next one. */
export function topItem(pooled: PooledBreakdown, total: number): TopItem {
  if (total === 0) return { status: "no_data", key: null, label: null };
  const [first, second] = pooled.rows;
  if (!first || first.value === 0) return { status: "suppressed", key: null, label: null, reason: "below_threshold" };
  if (second && second.value === first.value) return { status: "no_data", key: null, label: null };
  return { status: "ok", key: first.key, label: first.label };
}
