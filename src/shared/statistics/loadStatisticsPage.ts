import { fetchStatisticDetail, fetchStatisticList, fetchStatisticsOverview } from "@/shared/config/publicApi";
import { parsePeriod, SHIPPED_DETAILS, type PeriodChip, type ShippedDetail } from "./shipped";
import type { StatisticDetail, StatisticList, StatisticsOverview } from "./types";

type SearchParams = Record<string, string | string[] | undefined>;

export interface StatisticsPageData {
  period: PeriodChip;
  /** Null when the API couldn't be reached: the page says so, it never invents figures. */
  overview: StatisticsOverview | null;
  /** Each shipped figure's sheet; a missing one shows its tile without a sheet. */
  details: Partial<Record<ShippedDetail, StatisticDetail>>;
  countries: StatisticList | null;
}

/**
 * Everything the Statistics page shows for one period, read on the server in parallel: the overview, each shipped
 * figure's detail sheet and the country list. The sheets open at once, with no request from the browser.
 */
export async function loadStatisticsPage(searchParams: SearchParams): Promise<StatisticsPageData> {
  const period = parsePeriod(searchParams.period);
  const [overview, countries, ...details] = await Promise.all([
    fetchStatisticsOverview(period),
    fetchStatisticList("countries", period),
    ...SHIPPED_DETAILS.map((stat) => fetchStatisticDetail(stat, period)),
  ]);
  const sheets: Partial<Record<ShippedDetail, StatisticDetail>> = {};
  SHIPPED_DETAILS.forEach((stat, index) => {
    const result = details[index];
    if (result?.ok) sheets[stat] = result.data;
  });
  return {
    period,
    overview: overview.ok ? overview.data : null,
    details: sheets,
    countries: countries.ok ? countries.data : null,
  };
}
