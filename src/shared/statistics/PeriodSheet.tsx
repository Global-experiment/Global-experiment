import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Sheet } from "@/shared/ui/Sheet";
import { STATISTICS_COPY } from "./copy";
import { chipLabel } from "./periodLabels";
import { DEFAULT_PERIOD, PERIOD_CHIPS, type PeriodChip } from "./shipped";

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary";
const copy = STATISTICS_COPY.period;

/**
 * "Filter date" (Statistics.pdf p9), chips only: choose a period, then Apply filter. Reset goes back to the default
 * (This month). The start and end fields and the activity slider come later. The page gives it a new `key` on each
 * opening, so it starts from the page's period.
 */
export function PeriodSheet({
  open,
  onClose,
  period,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  period: PeriodChip;
  onApply: (period: PeriodChip) => void;
}) {
  const [chosen, setChosen] = useState(period);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={copy.sheetTitle}
      headerAction={
        <button
          type="button"
          onClick={() => setChosen(DEFAULT_PERIOD)}
          className={`cursor-pointer rounded-control text-body font-bold text-text-primary ${focusRing}`}
        >
          {copy.reset}
        </button>
      }
    >
      <div role="group" aria-label={copy.sheetTitle} className="mt-2 flex flex-wrap gap-2">
        {PERIOD_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => setChosen(chip)}
            aria-pressed={chosen === chip}
            className={`h-8 cursor-pointer rounded-full border px-[calc(var(--spacing-gutter)-1px)] text-body ${focusRing} ${
              chosen === chip ? "border-inverse-surface bg-inverse-surface text-inverse-content" : "border-line text-text-primary"
            }`}
          >
            {chipLabel(chip)}
          </button>
        ))}
      </div>
      <Button variant="primary" fullWidth className="mt-4" onClick={() => onApply(chosen)}>
        {copy.apply}
      </Button>
    </Sheet>
  );
}
