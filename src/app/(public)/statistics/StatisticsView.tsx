"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { statCell, topCell } from "@/shared/statistics/cells";
import { STATISTICS_COPY } from "@/shared/statistics/copy";
import { CountryListSheet } from "@/shared/statistics/CountryListSheet";
import { DetailSheet } from "@/shared/statistics/DetailSheet";
import type { StatisticsPageData } from "@/shared/statistics/loadStatisticsPage";
import { chipLabel } from "@/shared/statistics/periodLabels";
import { PeriodSheet } from "@/shared/statistics/PeriodSheet";
import { isShipped, SHIPPED_DETAILS, statisticsHref, type PeriodChip } from "@/shared/statistics/shipped";
import { StatisticsSection, type Tile } from "@/shared/statistics/StatisticsSection";
import type { StatisticsOverview } from "@/shared/statistics/types";
import { Container } from "@/shared/ui/Container";
import { FullBleedSeparator } from "@/shared/ui/FullBleedSeparator";
import { NavHeader } from "@/shared/ui/NavHeader";

const copy = STATISTICS_COPY;
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary";

/**
 * The public Statistics page (Statistics.pdf p1, the parts released on 18 December 2026): the period field (p9
 * chips), then Website traffic, Visitor context and Participation with only the shipped figures. Each tile opens its
 * sheet: a detail sheet (p11–p28) or, for Top country, Visits by country (p32). The ⋮ menu holds "About statistics"
 * (p10). A new period is a new URL the server renders; the previous figures stay on screen, marked busy, meanwhile.
 */
export function StatisticsView({ period, overview, details, countries }: StatisticsPageData) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [openSheet, setOpenSheet] = useState<string | null>(null);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [periodSheetKey, setPeriodSheetKey] = useState(0);
  const close = () => setOpenSheet(null);

  const choosePeriod = (next: PeriodChip) => {
    setPeriodOpen(false);
    if (next !== period) startTransition(() => router.replace(statisticsHref(next), { scroll: false }));
  };

  return (
    <main className="flex flex-1 flex-col">
      <NavHeader
        title={copy.pageTitle}
        backHref="/"
        shareUrl={statisticsHref(period)}
        menu={{
          label: copy.menuLabel,
          actions: [
            { label: copy.share, icon: "share", share: { url: statisticsHref(period), title: copy.pageTitle } },
            { label: copy.actions.feedback, icon: "lightbulb", href: "/feedback" },
            { label: copy.actions.issue, icon: "new_releases", href: "/issue" },
            { label: copy.actions.documentation, icon: "insert_drive_file", href: "/documentation" },
          ],
          note: (
            <>
              <div>
                <p className="font-bold">{copy.about.title}</p>
                <p className="mt-1">{copy.about.body}</p>
              </div>
              <p>
                <a href={copy.about.geolocationHref} className={`underline underline-offset-2 ${focusRing}`}>
                  {copy.about.geolocation}
                </a>
              </p>
            </>
          ),
        }}
      />

      <Container className="pt-1">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPeriodSheetKey((key) => key + 1);
              setPeriodOpen(true);
            }}
            aria-haspopup="dialog"
            aria-label={copy.period.field(chipLabel(period))}
            className={`flex h-8 min-w-0 cursor-pointer items-center rounded-control border border-line px-[calc(var(--spacing-gutter)-1px)] text-body text-text-primary ${focusRing}`}
          >
            <span className="truncate">{chipLabel(period)}</span>
          </button>
        </div>

        <div aria-busy={pending} aria-live="polite" className={`mt-1 ${pending ? "opacity-60 transition-opacity" : ""}`}>
          {overview ? <Sections overview={overview} onOpen={setOpenSheet} /> : <p className="mt-3 text-body text-text-muted">{copy.unavailable}</p>}
        </div>
      </Container>

      <PeriodSheet key={periodSheetKey} open={periodOpen} onClose={() => setPeriodOpen(false)} period={period} onApply={choosePeriod} />
      {SHIPPED_DETAILS.map((stat) => (
        <DetailSheet
          key={stat}
          open={openSheet === stat}
          onClose={close}
          detail={details[stat] ?? null}
          title={copy.details[stat].title}
          body={copy.details[stat].body}
        />
      ))}
      {isShipped("countries") ? <CountryListSheet open={openSheet === "countries"} onClose={close} list={countries} /> : null}
    </main>
  );
}

/** The three sections, each with the shipped tiles only; a section without any is left out. */
function Sections({ overview, onOpen }: { overview: StatisticsOverview; onOpen: (id: string) => void }) {
  const shipped = (tiles: Tile[]) => tiles.filter((tile) => isShipped(tile.id));
  const sections = [
    {
      ...copy.sections.traffic,
      tiles: shipped([
        { id: "visits", label: copy.tiles.visits, cell: statCell(overview.traffic.visits) },
        { id: "page-views", label: copy.tiles["page-views"], cell: statCell(overview.traffic.pageViews) },
        { id: "pages-per-visit", label: copy.tiles["pages-per-visit"], cell: statCell(overview.traffic.pagesPerVisit) },
      ]),
    },
    {
      ...copy.sections.context,
      tiles: shipped([{ id: "countries", label: copy.tiles.topCountry, cell: topCell(overview.context.topCountry), top: true }]),
    },
    {
      ...copy.sections.participation,
      tiles: shipped([
        { id: "issues", label: copy.tiles.issues, cell: statCell(overview.participation.issues) },
        { id: "feedbacks", label: copy.tiles.feedbacks, cell: statCell(overview.participation.feedbacks) },
      ]),
    },
  ].filter((section) => section.tiles.length > 0);

  return sections.map((section, index) => (
    <div key={section.title}>
      {index > 0 ? <FullBleedSeparator /> : null}
      <StatisticsSection title={section.title} description={section.description} tiles={section.tiles} onOpen={onOpen} />
    </div>
  ));
}
