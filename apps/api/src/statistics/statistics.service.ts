import { Inject, Injectable } from "@nestjs/common";
import { APP_TIME_ZONE, CLOCK, zurichDate, type Clock } from "../common/clock/clock.js";
import { APP_CONFIG } from "../common/config/config.module.js";
import type { AppConfig } from "../common/config/env.js";
import { ValidationFailedError, type ValidationIssue } from "../common/errors/api-error.js";
import type { SubmissionKind } from "../feedback/feedback.schema.js";
import { bestRatioWindow, bestWindow, countOver, ratioOver, type DailySeries } from "./daily-series.js";
import { MatomoSource, type MatomoSnapshot } from "./matomo-source.js";
import { ParticipationRepository } from "./participation.repository.js";
import { changePercent, resolvePeriod, topCandidates, type ResolvedPeriod } from "./periods.js";
import { countStat, derivedStat, topItem, type FigureKind, type ThresholdRule } from "./small-numbers.js";
import { SOURCE_FIRST_DAY, STATISTICS_FIRST_DAY, STATISTICS_SCOPE, type ThresholdScope } from "./statistics.config.js";
import type {
  DateRange,
  DetailKey,
  DetailResponse,
  ListKey,
  ListResponse,
  LocationDto,
  MapDto,
  PeriodDto,
  Stat,
  StatisticKey,
  StatisticsQuery,
  StatisticsResponse,
  TopItem,
} from "./statistics.contracts.js";
import { firstDayOf, STATISTICS } from "./statistics.definitions.js";
import { countryBreakdown, sourceDown, visitorSeries, withShares } from "./visitors.js";

interface RequestContext {
  today: string;
  firstDay: string;
  period: ResolvedPeriod;
  periodDto: PeriodDto;
  location: LocationDto | null;
  rule: ThresholdRule;
}

/** The statistics counted from the submissions, by the kind the visitor chose. */
const PARTICIPATION: Partial<Record<DetailKey, SubmissionKind>> = { feedbacks: "feedback", issues: "issue" };

/** What a statistic answers until its calculation is built. */
function pending(key: StatisticKey): Stat {
  const { unit, pending: state } = STATISTICS[key];
  return { status: state.status, value: null, unit, reason: state.reason };
}

function pendingTop(key: StatisticKey): TopItem {
  const { pending: state } = STATISTICS[key];
  return { status: state.status, key: null, label: null, reason: state.reason };
}

/** A figure from our database asked for a location: submissions don't record where they were sent from. */
const NOT_BY_LOCATION: Stat = { status: "no_data", value: null, unit: "count", reason: "not_by_location" };

/** Nothing recorded for the period (it ends before the source's first day). */
const NO_DATA: Stat = { status: "no_data", value: null, unit: "count" };

/** The detail sheets read from Matomo's daily rows (plan a, rows 1–3). */
type VisitorKey = "visits" | "page-views" | "pages-per-visit";
const VISITOR_DETAILS: readonly DetailKey[] = ["visits", "page-views", "pages-per-visit"] satisfies VisitorKey[];
const isVisitorKey = (key: DetailKey): key is VisitorKey => VISITOR_DETAILS.includes(key);

/** The overview's visitor tiles, the map and the top country. */
interface VisitorFigures {
  visits: Stat;
  pageViews: Stat;
  pagesPerVisit: Stat;
  topCountry: TopItem;
  map: MapDto;
}

/**
 * A count limited to a location is a breakdown (the visits of a few countries): it follows the small-number rule in
 * both scopes, so a location filter can't single out a small group the country list withholds.
 */
const visitorKind = (context: RequestContext): FigureKind => (context.location ? "breakdown" : "total");

/** Pages per visit over a range: page views ÷ visits of the same days and location; no data without visits. */
function pagesPerVisit(pageViews: DailySeries, visits: DailySeries, range: DateRange, firstDay: string, kind: FigureKind, rule: ThresholdRule): Stat {
  if (range.to < firstDay) return { status: "no_data", value: null, unit: "decimal" };
  const { value, basis } = ratioOver(pageViews, visits, range);
  return derivedStat(value, basis, "decimal", kind, rule);
}

/** The public Statistics: every figure of the page, a detail sheet, or a list sheet, for a period and a location. */
@Injectable()
export class StatisticsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(STATISTICS_SCOPE) private readonly scope: ThresholdScope,
    private readonly participation: ParticipationRepository,
    private readonly matomo: MatomoSource,
  ) {}

  async overview(query: StatisticsQuery): Promise<StatisticsResponse> {
    const context = this.context(query);
    const submitted = (kind: SubmissionKind, series: Record<SubmissionKind, DailySeries> | null) =>
      series ? countOver(series[kind], context.period.current, SOURCE_FIRST_DAY.participation, context.rule) : NOT_BY_LOCATION;
    const series = context.location ? null : await this.participationSeries(context.today);
    const snapshot = await this.matomo.snapshot();
    const visitors = this.visitorFigures(context, snapshot);
    return {
      period: context.periodDto,
      location: context.location,
      threshold: context.rule.minGroup,
      generatedAt: this.clock().toISOString(),
      sources: { matomo: { status: snapshot.status, dataThrough: snapshot.dataThrough } },
      map: visitors.map,
      traffic: {
        visits: visitors.visits,
        pageViews: visitors.pageViews,
        pagesPerVisit: visitors.pagesPerVisit,
        uniqueVisitors: pending("unique-visitors"),
        returningVisits: pending("returning-visits"),
      },
      context: {
        topCountry: visitors.topCountry,
        topLanguage: pendingTop("languages"),
        topDevice: pendingTop("devices"),
        topChannel: pendingTop("channels"),
        topLandingPage: pendingTop("landing-pages"),
        mostVisitedPage: pendingTop("pages"),
      },
      participation: { waitlist: pending("waitlist"), feedbacks: submitted("feedback", series), issues: submitted("issue", series) },
      treasury: {
        balance: pending("balance"),
        donationsSum: pending("donations-sum"),
        expensesSum: pending("expenses-sum"),
        donations: pending("donations"),
        medianDonation: pending("median-donation"),
        monthlyPlans: pending("monthly-plans"),
        expenses: pending("expenses"),
        medianExpense: pending("median-expense"),
      },
      footprint: { emissions: pending("emissions"), perView: pending("emissions-per-view"), pageWeight: pending("page-weight") },
    };
  }

  async detail(stat: DetailKey, query: StatisticsQuery): Promise<DetailResponse> {
    const context = this.context(query, firstDayOf(stat));
    const sheet = { stat, period: context.periodDto, location: context.location, threshold: context.rule.minGroup };
    const { current, previous } = context.period;
    if (isVisitorKey(stat)) return { ...sheet, ...(await this.visitorDetail(stat, context)) };

    const kind = PARTICIPATION[stat];
    if (!kind) {
      const value = pending(stat);
      return { ...sheet, current: { ...current, ...value, changePercent: null }, previous: previous ? { ...previous, ...value } : null, top: null };
    }
    if (context.location) {
      return {
        ...sheet,
        current: { ...current, ...NOT_BY_LOCATION, changePercent: null },
        previous: previous ? { ...previous, ...NOT_BY_LOCATION } : null,
        top: null,
      };
    }

    const series = (await this.participationSeries(context.today))[kind];
    const count = (range: DateRange) => countOver(series, range, context.firstDay, context.rule);
    const best = bestWindow(series, topCandidates(context.period, context.today, context.firstDay));
    return {
      ...sheet,
      ...this.sheet(context, count),
      top: best ? { ...best.range, ...countStat(best.value, "total", context.rule) } : null,
    };
  }

  async list(list: ListKey, query: StatisticsQuery): Promise<ListResponse> {
    const context = this.context(query, firstDayOf(list));
    const sheet = { list, period: context.periodDto, location: context.location, threshold: context.rule.minGroup };
    if (list !== "countries") {
      const value = pending(list);
      return { ...sheet, total: value, rows: [], other: value, unknown: value };
    }

    const snapshot = await this.matomo.snapshot();
    if (snapshot.status === "unavailable") return { ...sheet, total: sourceDown("count"), rows: [], other: sourceDown("count"), unknown: sourceDown("count") };
    const range = context.period.current;
    if (range.to < SOURCE_FIRST_DAY.matomo) return { ...sheet, total: NO_DATA, rows: [], other: NO_DATA, unknown: NO_DATA };
    const countries = countryBreakdown(snapshot.days, range, context.location, context.rule);
    const total = countStat(countries.total, visitorKind(context), context.rule);
    return {
      ...sheet,
      total,
      rows: total.status === "ok" ? withShares(countries.list.rows, countries.total) : [],
      other: countries.list.other,
      unknown: countries.list.unknown,
    };
  }

  /** Current (with its change on the same days of the period before), and the period before. */
  private sheet(context: RequestContext, value: (range: DateRange) => Stat): Pick<DetailResponse, "current" | "previous"> {
    const { current, previous, comparison } = context.period;
    const now = value(current);
    const before = comparison ? value(comparison) : null;
    return {
      current: { ...current, ...now, changePercent: now.status === "ok" && before?.status === "ok" ? changePercent(now.value, before.value) : null },
      previous: previous ? { ...previous, ...value(previous) } : null,
    };
  }

  /** Visits, page views or pages per visit: from Matomo's daily rows, limited to the location when there is one. */
  private async visitorDetail(stat: VisitorKey, context: RequestContext): Promise<Pick<DetailResponse, "current" | "previous" | "top">> {
    const { current, previous } = context.period;
    const snapshot = await this.matomo.snapshot();
    if (snapshot.status === "unavailable") {
      const down = sourceDown(STATISTICS[stat].unit);
      return { current: { ...current, ...down, changePercent: null }, previous: previous ? { ...previous, ...down } : null, top: null };
    }

    const kind = visitorKind(context);
    const { visits, pageViews } = visitorSeries(snapshot.days, context.location);
    const candidates = topCandidates(context.period, context.today, context.firstDay);
    if (stat === "pages-per-visit") {
      const best = bestRatioWindow(pageViews, visits, candidates);
      return {
        ...this.sheet(context, (range) => pagesPerVisit(pageViews, visits, range, context.firstDay, kind, context.rule)),
        top: best ? { ...best.range, ...derivedStat(best.value, best.basis, "decimal", kind, context.rule) } : null,
      };
    }
    const series = stat === "visits" ? visits : pageViews;
    const best = bestWindow(series, candidates);
    return {
      ...this.sheet(context, (range) => countOver(series, range, context.firstDay, context.rule, kind)),
      top: best ? { ...best.range, ...countStat(best.value, kind, context.rule) } : null,
    };
  }

  /** The overview's visitor figures for the period: visits, page views, pages per visit, the map and the top country. */
  private visitorFigures(context: RequestContext, snapshot: MatomoSnapshot): VisitorFigures {
    if (snapshot.status === "unavailable") {
      return {
        visits: sourceDown("count"),
        pageViews: sourceDown("count"),
        pagesPerVisit: sourceDown("decimal"),
        topCountry: { status: "unavailable", key: null, label: null, reason: "source_down" },
        map: { status: "unavailable", reason: "source_down", countries: [], unknown: null },
      };
    }

    const firstDay = SOURCE_FIRST_DAY.matomo;
    const range = context.period.current;
    const kind = visitorKind(context);
    const { visits, pageViews } = visitorSeries(snapshot.days, context.location);
    const figures = {
      visits: countOver(visits, range, firstDay, context.rule, kind),
      pageViews: countOver(pageViews, range, firstDay, context.rule, kind),
      pagesPerVisit: pagesPerVisit(pageViews, visits, range, firstDay, kind, context.rule),
    };
    if (range.to < firstDay) {
      return {
        ...figures,
        topCountry: { status: "no_data", key: null, label: null },
        map: { status: "no_data", countries: [], unknown: null },
      };
    }
    const countries = countryBreakdown(snapshot.days, range, context.location, context.rule);
    return {
      ...figures,
      topCountry: topItem(countries.countries, countries.total),
      map: { status: "ok", countries: countries.map, unknown: countries.mapUnknown },
    };
  }

  /** Every day of the submissions' series, from their first day to today: periods, previous and top all read it. */
  private participationSeries(today: string) {
    return this.participation.dailyCounts({ from: SOURCE_FIRST_DAY.participation, to: today });
  }

  /**
   * The period for Zurich's today, after the checks that need today's date. "All time" starts at `firstDay` (the
   * statistic's source, or the earliest source for the overview); a custom period may start from the earliest one.
   */
  private context(query: StatisticsQuery, firstDay: string = STATISTICS_FIRST_DAY): RequestContext {
    const today = zurichDate(this.clock());
    let custom: DateRange | undefined;
    if (query.period === "custom" && query.from && query.to) {
      const issues: ValidationIssue[] = [];
      if (query.from < STATISTICS_FIRST_DAY) issues.push({ path: "from", message: `The statistics start on ${STATISTICS_FIRST_DAY}.` });
      if (query.to > today) issues.push({ path: "to", message: "The end date can't be in the future." });
      if (issues.length > 0) throw new ValidationFailedError(issues);
      custom = { from: query.from, to: query.to };
    }
    const period = resolvePeriod(query.period, today, firstDay, custom);
    const location = query.countries.length > 0 || query.regions.length > 0 ? { countries: query.countries, regions: query.regions } : null;
    return {
      today,
      firstDay,
      period,
      periodDto: { kind: period.kind, ...period.current, timezone: APP_TIME_ZONE },
      location,
      rule: { minGroup: this.config.statistics.minGroup, scope: this.scope },
    };
  }
}
