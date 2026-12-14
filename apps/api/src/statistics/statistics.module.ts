import { Controller, Get, Module, Param, Query } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { APP_CONFIG } from "../common/config/config.module.js";
import type { AppConfig } from "../common/config/env.js";
import { NotFoundError } from "../common/errors/api-error.js";
import { ZodValidationPipe } from "../common/validation/zod-validation.pipe.js";
import { HttpMatomoReports, MATOMO_REPORTS, type MatomoReports } from "./matomo-reports.js";
import { MatomoSource } from "./matomo-source.js";
import { ParticipationRepository } from "./participation.repository.js";
import { STATISTICS_LIMIT, STATISTICS_SCOPE, THRESHOLD_SCOPE } from "./statistics.config.js";
import { DetailParam, ListParam, StatisticsQuery, type DetailResponse, type ListResponse, type StatisticsResponse } from "./statistics.contracts.js";
import { StatisticsService } from "./statistics.service.js";

/**
 * Public, read-only Statistics: aggregated figures only, with the small-number rule applied before anything is
 * sent. No personal data and no row-level data.
 */
@Controller("statistics")
@Throttle(STATISTICS_LIMIT)
export class StatisticsController {
  constructor(private readonly statistics: StatisticsService) {}

  /** GET /api/statistics?period&from&to&countries&regions — every tile of the page, plus the map. */
  @Get()
  overview(@Query(new ZodValidationPipe(StatisticsQuery)) query: StatisticsQuery): Promise<StatisticsResponse> {
    return this.statistics.overview(query);
  }

  /** GET /api/statistics/:stat/detail — a detail sheet: the period, the one before, the best one. */
  @Get(":stat/detail")
  detail(@Param("stat") stat: string, @Query(new ZodValidationPipe(StatisticsQuery)) query: StatisticsQuery): Promise<DetailResponse> {
    const key = DetailParam.safeParse(stat);
    if (!key.success) throw new NotFoundError("Unknown statistic.");
    return this.statistics.detail(key.data, query);
  }

  /** GET /api/statistics/:list/list — a list sheet: rows, Other and Unknown. */
  @Get(":list/list")
  list(@Param("list") list: string, @Query(new ZodValidationPipe(StatisticsQuery)) query: StatisticsQuery): Promise<ListResponse> {
    const key = ListParam.safeParse(list);
    if (!key.success) throw new NotFoundError("Unknown list.");
    return this.statistics.list(key.data, query);
  }
}

@Module({
  controllers: [StatisticsController],
  providers: [
    StatisticsService,
    ParticipationRepository,
    MatomoSource,
    { provide: STATISTICS_SCOPE, useValue: THRESHOLD_SCOPE },
    // Null without the three MATOMO_* settings: every Matomo figure is then unavailable.
    {
      provide: MATOMO_REPORTS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): MatomoReports | null => (config.statistics.matomo ? new HttpMatomoReports(config.statistics.matomo) : null),
    },
  ],
})
export class StatisticsModule {}
