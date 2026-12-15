import type { Cell } from "./cells";
import { CellText } from "./CellText";

export interface Tile {
  id: string;
  label: string;
  cell: Cell;
  /** Top tiles (Top country) underline their label: they open a list (Statistics.pdf p1). */
  top?: boolean;
}

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary";

/**
 * One section of the Statistics page (p1): a bold title, its description, then its tiles three to a row, left
 * aligned. Each tile is a button that opens its sheet.
 */
export function StatisticsSection({ title, description, tiles, onOpen }: { title: string; description: string; tiles: Tile[]; onOpen: (id: string) => void }) {
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby={`statistics-${tiles[0]!.id}-section`} className="py-3">
      <h2 id={`statistics-${tiles[0]!.id}-section`} className="text-body font-bold text-text-primary">
        {title}
      </h2>
      <p className="mt-1 text-meta text-text-primary">{description}</p>
      <div className="mt-3 grid grid-cols-3 gap-y-4">
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            onClick={() => onOpen(tile.id)}
            aria-haspopup="dialog"
            className={`flex min-w-0 cursor-pointer flex-col items-start rounded-control text-left text-body ${focusRing}`}
          >
            <CellText cell={tile.cell} className="break-words" />
            <span className={`mt-1 whitespace-nowrap text-meta text-text-muted ${tile.top ? "underline underline-offset-2" : ""}`}>{tile.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
