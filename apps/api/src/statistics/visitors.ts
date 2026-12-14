import type { DailySeries } from "./daily-series.js";
import type { MatomoDay, MatomoRow } from "./matomo-reports.js";
import { countryLabel, REGION_LABELS, regionOf } from "./regions.js";
import { poolBreakdown, type BreakdownRow, type PooledBreakdown, type ThresholdRule } from "./small-numbers.js";
import { REGIONS, type DateRange, type ListRow, type LocationDto, type MapDto, type Region, type Stat } from "./statistics.contracts.js";

/**
 * The visitor figures (plan a, rows 1, 2, 3 and 6), worked out from Matomo's daily rows. Additive figures are summed
 * per day by our code, never asked of Matomo for a range.
 */

const codeOf = (row: MatomoRow) => (row.code ?? "").toUpperCase();

/** A location filter: the countries selected directly, and every country of the selected regions. */
export function inLocation(code: string, location: LocationDto): boolean {
  const region = regionOf(code);
  return location.countries.includes(code) || (region !== null && location.regions.includes(region));
}

/**
 * Daily visits and page views. With a location, both come from the country report: the selected countries'
 * `nb_visits` and `nb_actions` (actions are page views: no events or downloads are tracked).
 */
export function visitorSeries(days: ReadonlyMap<string, MatomoDay>, location: LocationDto | null): { visits: DailySeries; pageViews: DailySeries } {
  const visits: DailySeries = new Map();
  const pageViews: DailySeries = new Map();
  for (const [day, data] of days) {
    if (!location) {
      visits.set(day, data.summary.nb_visits ?? 0);
      pageViews.set(day, data.actions.nb_pageviews ?? 0);
      continue;
    }
    let dayVisits = 0;
    let dayViews = 0;
    for (const row of data.countries) {
      if (!inLocation(codeOf(row), location)) continue;
      dayVisits += row.metrics.nb_visits ?? 0;
      dayViews += row.metrics.nb_actions ?? 0;
    }
    visits.set(day, dayVisits);
    pageViews.set(day, dayViews);
  }
  return { visits, pageViews };
}

interface CountryVisits {
  /** Visits per known country (ISO code, upper case). */
  countries: Map<string, number>;
  /** Visits without a known country (no code, xx, or a code outside the M49 table). */
  unknown: number;
}

function countryVisits(days: ReadonlyMap<string, MatomoDay>, range: DateRange): CountryVisits {
  const countries = new Map<string, number>();
  let unknown = 0;
  for (const [day, data] of days) {
    if (day < range.from || day > range.to) continue;
    for (const row of data.countries) {
      const code = codeOf(row);
      const visits = row.metrics.nb_visits ?? 0;
      if (regionOf(code)) countries.set(code, (countries.get(code) ?? 0) + visits);
      else unknown += visits;
    }
  }
  return { countries, unknown };
}

const countryRow = (code: string, value: number): BreakdownRow => ({ key: code, label: countryLabel(code), value });
const sum = (rows: BreakdownRow[]) => rows.reduce((total, row) => total + row.value, 0);

/**
 * Countries pooled region by region, then together: inside each region, small countries join that region's Other
 * (so "region − its shown countries" is 0 or at least the threshold), then the anti-differencing pass runs over all
 * of them, starting from `pooled` (visits already withheld, e.g. hidden regions).
 */
function poolCountries(byRegion: Map<Region, BreakdownRow[]>, rule: ThresholdRule, pooled: number): PooledBreakdown {
  const shown: BreakdownRow[] = [];
  let hidden = pooled;
  for (const rows of byRegion.values()) {
    const region = poolBreakdown(rows, 0, rule);
    const kept = region.rows.filter((row) => row.value > 0);
    shown.push(...kept);
    hidden += sum(rows) - sum(kept);
  }
  return poolBreakdown(shown, 0, rule, hidden);
}

function groupByRegion(countries: Map<string, number>, keep: (code: string, region: Region) => boolean): Map<Region, BreakdownRow[]> {
  const byRegion = new Map<Region, BreakdownRow[]>();
  for (const [code, value] of countries) {
    const region = regionOf(code);
    if (!region || value === 0 || !keep(code, region)) continue;
    byRegion.set(region, [...(byRegion.get(region) ?? []), countryRow(code, value)]);
  }
  return byRegion;
}

/** Visits by country for a period: the list sheet's rows, the map and the top tile, one consistent release. */
export interface CountryBreakdown {
  /** Visits of the whole list (every visit; with a location, the selected countries' visits). */
  total: number;
  /** The list sheet: regions without a location; with one, the selected countries. */
  list: PooledBreakdown;
  /** The countries shown (top tile and map), the rest withheld. */
  countries: PooledBreakdown;
  /** Every country with visits, for the map: its value when shown, else null. */
  map: MapDto["countries"];
  /** Unknown for the map: null when withheld. */
  mapUnknown: number | null;
}

export function countryBreakdown(days: ReadonlyMap<string, MatomoDay>, range: DateRange, location: LocationDto | null, rule: ThresholdRule): CountryBreakdown {
  const { countries: all, unknown } = countryVisits(days, range);
  let list: PooledBreakdown;
  let countries: PooledBreakdown;
  let total: number;
  let mapUnknown: number | null;
  let inScope: (code: string) => boolean;

  if (location) {
    // A selection: its countries, pooled; visits without a country are never in a selection.
    inScope = (code) => inLocation(code, location);
    const byRegion = groupByRegion(all, (code) => inScope(code));
    total = [...byRegion.values()].reduce((visits, rows) => visits + sum(rows), 0);
    countries = poolCountries(byRegion, rule, 0);
    list = { ...countries, unknown: { status: "ok", value: 0, unit: "count" } };
    mapUnknown = 0;
  } else {
    // The world: the regions first (the list sheet), then the countries of the regions shown.
    inScope = () => true;
    const byRegion = groupByRegion(all, () => true);
    const regionRows = REGIONS.map((region) => ({ key: region, label: REGION_LABELS[region], value: sum(byRegion.get(region) ?? []) }));
    total = sum(regionRows) + unknown;
    list = poolBreakdown(regionRows, unknown, rule);
    const shownRegions = new Set(list.rows.filter((row) => row.value > 0).map((row) => row.key));
    const visible = new Map([...byRegion].filter(([region]) => shownRegions.has(region)));
    const withheldRegions = sum(regionRows.filter((row) => !shownRegions.has(row.key)));
    const unknownShown = list.unknown.status === "ok";
    countries = poolCountries(visible, rule, withheldRegions + (unknownShown ? 0 : unknown));
    mapUnknown = unknownShown ? unknown : null;
  }

  const shown = new Map(countries.rows.map((row) => [row.key, row.value]));
  const map = [...all]
    .filter(([code, value]) => value > 0 && inScope(code))
    .map(([code]) => ({ code, region: regionOf(code) ?? ("unknown" as const), visits: shown.get(code) ?? null }))
    .sort((a, b) => (b.visits ?? -1) - (a.visits ?? -1) || a.code.localeCompare(b.code));
  return { total, list, countries, map, mapUnknown };
}

/** The list sheet's rows with their share of the list's total (0 to 1, three decimals). */
export function withShares(rows: BreakdownRow[], total: number): ListRow[] {
  return rows.map((row) => ({ ...row, share: total > 0 ? Math.round((row.value / total) * 1000) / 1000 : 0 }));
}

/** Matomo gave no rows at all: every visitor figure says so. */
export const sourceDown = (unit: Stat["unit"]): Stat => ({ status: "unavailable", value: null, unit, reason: "source_down" });
