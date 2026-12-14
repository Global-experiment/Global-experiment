import { Sheet, SHEET_BLEED } from "@/shared/ui/Sheet";
import { formatShare, formatValue, statCell, type Cell } from "./cells";
import { CellText } from "./CellText";
import { STATISTICS_COPY } from "./copy";
import { listHeading } from "./periodLabels";
import { SheetActions } from "./SheetActions";
import type { Stat, StatisticList } from "./types";

interface Row {
  key: string;
  label: string;
  cell: Cell;
  share: string | null;
}

const copy = STATISTICS_COPY.countries;

/**
 * Visits by country (Statistics.pdf p32): the regions, largest first, then Other (small groups pooled) and Unknown,
 * each with its visits and share; groups below the threshold say so. Opened from the Top country tile.
 */
export function CountryListSheet({ open, onClose, list }: { open: boolean; onClose: () => void; list: StatisticList | null }) {
  const heading = list ? listHeading(copy.name, list.period.kind) : copy.name;
  const rows = list ? listRows(list) : [];
  return (
    <Sheet open={open} onClose={onClose} ariaLabel={heading}>
      <h2 className="text-body font-bold text-text-primary">{heading}</h2>
      <p className="mt-1 text-body text-text-primary">{copy.body}</p>
      {!list || list.total.status !== "ok" ? (
        <p className="mt-3 text-body text-text-muted">
          <CellText cell={list ? statCell(list.total) : { kind: "no_data" }} />
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-body text-text-muted">{copy.empty}</p>
      ) : (
        <ul className="mt-3">
          {rows.map((row) => (
            <li key={row.key} className={`${SHEET_BLEED} flex items-baseline justify-between gap-2 border-b border-line py-3 text-body`}>
              <span className="min-w-0 text-text-primary">{row.label}</span>
              <span className="flex shrink-0 items-baseline gap-1">
                {row.cell.kind === "value" ? (
                  <>
                    <span className="text-meta text-text-muted">{row.cell.text}</span>
                    {row.share ? <span className="text-text-primary">{row.share}</span> : null}
                  </>
                ) : (
                  <CellText cell={row.cell} />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <SheetActions onLaunch={onClose} />
    </Sheet>
  );
}

/** The rows with visits, then Other and Unknown when they hold any (a measured 0 is left out). */
function listRows(list: StatisticList): Row[] {
  const total = list.total.value ?? 0;
  const pooled = (key: string, label: string, stat: Stat): Row[] => {
    if (stat.status === "ok" && !stat.value) return [];
    const cell = statCell(stat);
    const share = stat.status === "ok" && stat.value && total > 0 ? formatShare(stat.value / total) : null;
    return [{ key, label, cell, share }];
  };
  return [
    ...list.rows
      .filter((row) => row.value > 0)
      .map((row) => ({
        key: row.key,
        label: row.label,
        cell: { kind: "value" as const, text: formatValue(row.value, "count") },
        share: formatShare(row.share),
      })),
    ...pooled("other", copy.other, list.other),
    ...pooled("unknown", copy.unknown, list.unknown),
  ];
}
