import { Inject, Injectable } from "@nestjs/common";
import { APP_TIME_ZONE, CLOCK, zurichDate, type Clock } from "../common/clock/clock.js";
import { APP_CONFIG } from "../common/config/config.module.js";
import type { AppConfig } from "../common/config/env.js";
import { ValidationFailedError, type ValidationIssue } from "../common/errors/api-error.js";
import { resolvePeriod, type ResolvedPeriod } from "./periods.js";
import { STATISTICS_FIRST_DAY } from "./statistics.config.js";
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
  period: ResolvedPeriod;
  periodDto: PeriodDto;
  location: LocationDto | null;
  threshold: number;
}

/** What a statistic answers until its calculation is built. */
function pending(key: StatisticKey): Stat {
  const { unit, pending: state } = STATISTICS[key];
  return { status: state.status, value: null, unit, reason: state.reason };
}

function pendingTop(key: StatisticKey): TopItem {
  const { pending: state } = STATISTICS[key];
  return { status: state.status, key: null, label: null, reason: state.reason };
}

/** The public Statistics: every figure of the page, a detail sheet, or a list sheet, for a period and a location. */
@Injectable()
export class StatisticsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  overview(query: StatisticsQuery): StatisticsResponse {
    const context = this.context(query);
    const map = pending("countries");
    return {
      period: context.periodDto,
      location: context.location,
      threshold: context.threshold,
      generatedAt: this.clock().toISOString(),
      sources: { matomo: { status: "unavailable", dataThrough: null } },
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
      participation: { waitlist: pending("waitlist"), feedbacks: pending("feedbacks"), issues: pending("issues") },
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

  detail(stat: DetailKey, query: StatisticsQuery): DetailResponse {
    const context = this.context(query, firstDayOf(stat));
    const { current, previous } = context.period;
    const value = pending(stat);
    return {
      stat,
      period: context.periodDto,
      location: context.location,
      threshold: context.threshold,
      current: { ...current, ...value, changePercent: null },
      previous: previous ? { ...previous, ...value } : null,
      top: null,
    };
  }

  list(list: ListKey, query: StatisticsQuery): ListResponse {
    const context = this.context(query, firstDayOf(list));
    const value = pending(list);
    return {
      list,
      period: context.periodDto,
      location: context.location,
      threshold: context.threshold,
      total: value,
      rows: [],
      other: value,
      unknown: value,
    };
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
      period,
      periodDto: { kind: period.kind, ...period.current, timezone: APP_TIME_ZONE },
      location,
      threshold: this.config.statistics.minGroup,
    };
  }
}
