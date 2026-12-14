import { Inject, Injectable } from "@nestjs/common";
import { APP_TIME_ZONE, CLOCK, zurichDate, type Clock } from "../common/clock/clock.js";
import { APP_CONFIG } from "../common/config/config.module.js";
import type { AppConfig } from "../common/config/env.js";
import { ValidationFailedError, type ValidationIssue } from "../common/errors/api-error.js";
import type { SubmissionKind } from "../feedback/feedback.schema.js";
import { bestWindow, countOver, type DailySeries } from "./daily-series.js";
import { MatomoSource } from "./matomo-source.js";
import { ParticipationRepository } from "./participation.repository.js";
import { changePercent, resolvePeriod, topCandidates, type ResolvedPeriod } from "./periods.js";
import { countStat, type ThresholdRule } from "./small-numbers.js";
import { SOURCE_FIRST_DAY, STATISTICS_FIRST_DAY, STATISTICS_SCOPE, type ThresholdScope } from "./statistics.config.js";
import type {
  DateRange,
  DetailKey,
  DetailResponse,
  ListKey,
  ListResponse,
  LocationDto,
  PeriodDto,
  Stat,
  StatisticKey,
  StatisticsQuery,
  StatisticsResponse,
  TopItem,
} from "./statistics.contracts.js";
import { firstDayOf, STATISTICS } from "./statistics.definitions.js";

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
    const map = pending("countries");
    const submitted = (kind: SubmissionKind, series: Record<SubmissionKind, DailySeries> | null) =>
      series ? countOver(series[kind], context.period.current, SOURCE_FIRST_DAY.participation, context.rule) : NOT_BY_LOCATION;
    const series = context.location ? null : await this.participationSeries(context.today);
    // The visitor figures read these rows from step B4 on; until then only the source's state is reported.
    const { status, dataThrough } = await this.matomo.snapshot();
    return {
      period: context.periodDto,
      location: context.location,
      threshold: context.rule.minGroup,
      generatedAt: this.clock().toISOString(),
      sources: { matomo: { status, dataThrough } },
      map: { status: map.status, reason: map.reason, countries: [], unknown: null },
      traffic: {
        visits: pending("visits"),
        pageViews: pending("page-views"),
        pagesPerVisit: pending("pages-per-visit"),
        uniqueVisitors: pending("unique-visitors"),
        returningVisits: pending("returning-visits"),
      },
      context: {
        topCountry: pendingTop("countries"),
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
    const kind = PARTICIPATION[stat];
    const sheet = { stat, period: context.periodDto, location: context.location, threshold: context.rule.minGroup };
    const { current, previous, comparison } = context.period;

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
    const now = count(current);
    const before = comparison ? count(comparison) : null;
    const best = bestWindow(series, topCandidates(context.period, context.today, context.firstDay));
    return {
      ...sheet,
      current: { ...current, ...now, changePercent: now.status === "ok" && before?.status === "ok" ? changePercent(now.value, before.value) : null },
      previous: previous ? { ...previous, ...count(previous) } : null,
      top: best ? { ...best.range, ...countStat(best.value, "total", context.rule) } : null,
    };
  }

  list(list: ListKey, query: StatisticsQuery): ListResponse {
    const context = this.context(query, firstDayOf(list));
    const value = pending(list);
    return {
      list,
      period: context.periodDto,
      location: context.location,
      threshold: context.rule.minGroup,
      total: value,
      rows: [],
      other: value,
      unknown: value,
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
