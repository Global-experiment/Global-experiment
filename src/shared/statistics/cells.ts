import type { Stat, TopItem } from "./types";

/**
 * What a figure's cell shows: its value, "No data" (nothing can be calculated, or the source is down), or "Not
 * enough data to display" (a group below the threshold, Statistics.pdf p4).
 */
export type Cell = { kind: "value"; text: string } | { kind: "no_data" } | { kind: "not_enough" };

const counts = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimals = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A figure's value in the page's format: counts with thousands separators, ratios with one decimal. */
export function formatValue(value: number, unit: Stat["unit"]): string {
  return unit === "decimal" ? decimals.format(value) : counts.format(value);
}

export function statCell(stat: Stat): Cell {
  if (stat.status === "suppressed") return { kind: "not_enough" };
  if (stat.status !== "ok" || stat.value === null) return { kind: "no_data" };
  return { kind: "value", text: formatValue(stat.value, stat.unit) };
}

/** A top tile (Top country): the leader's name. A tie or no visits names nobody: "No data". */
export function topCell(top: TopItem): Cell {
  if (top.status === "suppressed") return { kind: "not_enough" };
  if (top.status !== "ok" || !top.label) return { kind: "no_data" };
  return { kind: "value", text: top.label };
}

/** The change after a value ("+2.1%"), or nothing without a base to compare with. */
export function formatChange(percent: number | null): string | null {
  if (percent === null) return null;
  if (percent === 0) return "0%";
  return `${percent > 0 ? "+" : "-"}${decimals.format(Math.abs(percent)).replace(/\.0$/, "")}%`;
}

/** A list row's share of the total ("35%"). */
export const formatShare = (share: number) => `${Math.round(share * 100)}%`;
