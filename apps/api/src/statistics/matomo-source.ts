import { Inject, Injectable, Optional } from "@nestjs/common";
import { PinoLogger } from "nestjs-pino";
import { CLOCK, zurichDate, type Clock } from "../common/clock/clock.js";
import { MATOMO_REPORTS, MatomoError, redactToken, type MatomoDay, type MatomoReports } from "./matomo-reports.js";
import { addDays } from "./periods.js";
import { MATOMO_BACKOFF_MS, MATOMO_REFRESH_MS, SOURCE_FIRST_DAY } from "./statistics.config.js";

/** What the statistics can read from Matomo now: the daily rows, and how current they are (`sources.matomo`). */
export interface MatomoSnapshot {
  status: "ok" | "stale" | "unavailable";
  /** The last day the rows cover (today when fresh, the day of the last good fetch when stale); null without rows. */
  dataThrough: string | null;
  days: ReadonlyMap<string, MatomoDay>;
}

const NO_DAYS: ReadonlyMap<string, MatomoDay> = new Map();

/**
 * Matomo's daily rows kept in memory (plan c). Days before yesterday are final once fetched and never asked again;
 * today and yesterday, still being archived, are fetched again after 15 minutes. One request at a time. When Matomo
 * fails, the last good rows are served as "stale" (or "unavailable" without any), nothing is asked for 60 s, and the
 * public routes never fail because of it.
 */
@Injectable()
export class MatomoSource {
  private readonly days = new Map<string, MatomoDay>();
  /** Days fetched when they were already over (before yesterday): never fetched again. */
  private readonly final = new Set<string>();
  private refreshedAt: number | null = null;
  private refreshedOn: string | null = null;
  private failedAt: number | null = null;
  private refusalLogged = false;
  private pending: Promise<void> | null = null;

  constructor(
    @Optional() @Inject(MATOMO_REPORTS) private readonly reports: MatomoReports | null,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(MatomoSource.name);
  }

  async snapshot(): Promise<MatomoSnapshot> {
    if (!this.reports) return { status: "unavailable", dataThrough: null, days: NO_DAYS };
    const now = this.clock();
    const today = zurichDate(now);
    const from = this.firstMissingDay(today);
    const due = from !== null || this.refreshedOn !== today || this.refreshedAt === null || now.getTime() - this.refreshedAt >= MATOMO_REFRESH_MS;
    const resting = this.failedAt !== null && now.getTime() - this.failedAt < MATOMO_BACKOFF_MS;
    if (due && !resting) {
      this.pending ??= this.refresh(this.reports, from ?? this.recentFrom(today), today).finally(() => {
        this.pending = null;
      });
      await this.pending;
    }

    const failedLast = this.failedAt !== null && (this.refreshedAt === null || this.failedAt > this.refreshedAt);
    if (this.refreshedAt === null) return { status: "unavailable", dataThrough: null, days: NO_DAYS };
    return { status: failedLast ? "stale" : "ok", dataThrough: this.refreshedOn, days: this.days };
  }

  /** Yesterday (or the first day of data, if later): the days Matomo may still be archiving. */
  private recentFrom(today: string): string {
    const yesterday = addDays(today, -1);
    return yesterday < SOURCE_FIRST_DAY.matomo ? SOURCE_FIRST_DAY.matomo : yesterday;
  }

  /** The first day before yesterday not fetched as final yet, or null. */
  private firstMissingDay(today: string): string | null {
    const recent = this.recentFrom(today);
    for (let day = SOURCE_FIRST_DAY.matomo; day < recent; day = addDays(day, 1)) if (!this.final.has(day)) return day;
    return null;
  }

  private async refresh(reports: MatomoReports, from: string, today: string): Promise<void> {
    try {
      const fetched = await reports.fetchDays({ from, to: today });
      const recent = this.recentFrom(today);
      for (const [day, rows] of fetched) {
        this.days.set(day, rows);
        if (day < recent) this.final.add(day);
      }
      this.refreshedAt = this.clock().getTime();
      this.refreshedOn = today;
      this.failedAt = null;
      this.refusalLogged = false;
    } catch (error) {
      this.failedAt = this.clock().getTime();
      const failure = error instanceof MatomoError ? error.failure : "unexpected";
      const message = redactToken(error instanceof Error ? error.message : String(error));
      if (failure === "bad_token") {
        // Once, until it works again: a refused token stays refused until someone replaces it.
        if (!this.refusalLogged) this.logger.error({ failure, message }, "Matomo refused the statistics token: replace MATOMO_TOKEN_AUTH");
        this.refusalLogged = true;
      } else {
        this.logger.warn({ failure, message }, "Matomo reports unavailable: serving the last good rows, next try in 60 s");
      }
    }
  }
}
