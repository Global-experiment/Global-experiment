import { Sheet } from "@/shared/ui/Sheet";
import { formatChange, statCell, type Cell } from "./cells";
import { CellText } from "./CellText";
import { STATISTICS_COPY } from "./copy";
import { currentLabel, previousLabel, topLabel } from "./periodLabels";
import { SheetActions } from "./SheetActions";
import type { StatisticDetail } from "./types";

interface Column {
  cell: Cell;
  /** "+2.1%" after the current value, or "Top" after the best one. */
  after: string | null;
  label: string;
}

/**
 * A statistic's detail sheet (Statistics.pdf p11–p13, p16, p23, p27, p28): the period, the one before it and the best
 * one, then what the figure counts, then the report and documentation rows. All time has no period before it and no
 * best one.
 */
export function DetailSheet({
  open,
  onClose,
  detail,
  title,
  body,
}: {
  open: boolean;
  onClose: () => void;
  detail: StatisticDetail | null;
  title: string;
  body: string;
}) {
  const columns = detail ? detailColumns(detail) : [];
  const notEnough = columns.some((column) => column.cell.kind === "not_enough");
  return (
    <Sheet open={open} onClose={onClose} ariaLabel={title}>
      {columns.length > 0 ? (
        <div className="grid grid-cols-3">
          {columns.map((column) => (
            <div key={column.label} className="min-w-0 text-body">
              <p className="flex flex-wrap items-baseline gap-x-1">
                <CellText cell={column.cell} />
                {column.after ? <span className="text-meta text-text-muted">{column.after}</span> : null}
              </p>
              <p className="mt-1 whitespace-nowrap text-meta text-text-muted">{column.label}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-body text-text-muted">{STATISTICS_COPY.noData}</p>
      )}
      <h2 className="mt-3 text-body font-bold text-text-primary">{title}</h2>
      <p className="mt-1 text-body text-text-primary">{body}</p>
      {notEnough ? <p className="mt-paragraph text-body text-text-primary">{STATISTICS_COPY.notEnoughExplanation}</p> : null}
      <SheetActions onLaunch={onClose} />
    </Sheet>
  );
}

function detailColumns({ period, current, previous, top }: StatisticDetail): Column[] {
  const currentCell = statCell(current);
  const columns: Column[] = [
    { cell: currentCell, after: currentCell.kind === "value" ? formatChange(current.changePercent) : null, label: currentLabel(period.kind) },
  ];
  if (previous) columns.push({ cell: statCell(previous), after: null, label: previousLabel(period.kind) });
  if (top) {
    const topCell = statCell(top);
    columns.push({ cell: topCell, after: topCell.kind === "value" ? STATISTICS_COPY.top : null, label: topLabel(period.kind, top) });
  }
  return columns;
}
