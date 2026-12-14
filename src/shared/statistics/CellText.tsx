import type { Cell } from "./cells";
import { STATISTICS_COPY } from "./copy";

/** A figure's value, or its muted "No data" / "Not enough data to display" (Statistics.pdf p4). */
export function CellText({ cell, className = "" }: { cell: Cell; className?: string }) {
  if (cell.kind === "value") return <span className={`text-text-primary ${className}`}>{cell.text}</span>;
  return <span className={`text-text-muted ${className}`}>{cell.kind === "no_data" ? STATISTICS_COPY.noData : STATISTICS_COPY.notEnough}</span>;
}
