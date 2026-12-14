import type { Metadata } from "next";
import { STATISTICS_COPY } from "@/shared/statistics/copy";
import { loadStatisticsPage } from "@/shared/statistics/loadStatisticsPage";
import { StatisticsView } from "./StatisticsView";

export const metadata: Metadata = {
  title: STATISTICS_COPY.pageTitle,
  description: STATISTICS_COPY.description,
};

/**
 * Statistics (Statistics.pdf; ADR 026), from the native API: the shipped figures for the period in the URL, with
 * every sheet's data read on the server, cached for 5 minutes per period. Figures that can't be shown say so; nothing
 * here is invented.
 */
export default async function StatisticsPage(props: PageProps<"/statistics">) {
  return <StatisticsView {...await loadStatisticsPage(await props.searchParams)} />;
}
