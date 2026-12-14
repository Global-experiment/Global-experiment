import { Inject, Injectable } from "@nestjs/common";
import { and, gte, isNull, lt, sql } from "drizzle-orm";
import { APP_TIME_ZONE } from "../common/clock/clock.js";
import { DATABASE, type Database } from "../common/database/database.module.js";
import { submissions, type SubmissionKind } from "../feedback/feedback.schema.js";
import type { DailySeries } from "./daily-series.js";
import { addDays } from "./periods.js";
import type { DateRange } from "./statistics.contracts.js";

/**
 * The zone as a literal, not a parameter: the day expression appears in both SELECT and GROUP BY, and PostgreSQL
 * only matches them when they are the same text. APP_TIME_ZONE is a constant of the code.
 */
const ZONE = sql.raw(`'${APP_TIME_ZONE}'`);

/** The start of a Zurich calendar day as a moment in time. */
const zurichMidnight = (date: string) => sql`(${date}::date)::timestamp at time zone ${ZONE}`;

/**
 * Feedbacks and issues submitted, counted by the kind the visitor chose (`submitted_kind`), so an admin's
 * reclassification never moves a submission. Archived submissions are left out: archiving is how a record is removed
 * (nothing is deleted), e.g. test submissions (maintainer, 2026-12-14). Aggregates only.
 */
@Injectable()
export class ParticipationRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Each kind's submissions per Zurich day from `range.from` to `range.to`, both included; days without any are absent. */
  async dailyCounts(range: DateRange): Promise<Record<SubmissionKind, DailySeries>> {
    const day = sql<string>`to_char(${submissions.submittedAt} at time zone ${ZONE}, 'YYYY-MM-DD')`;
    const rows = await this.db
      .select({ kind: submissions.submittedKind, day, count: sql<number>`count(*)::int` })
      .from(submissions)
      .where(
        and(
          isNull(submissions.archivedAt),
          gte(submissions.submittedAt, zurichMidnight(range.from)),
          lt(submissions.submittedAt, zurichMidnight(addDays(range.to, 1))),
        ),
      )
      .groupBy(submissions.submittedKind, day);

    const series: Record<SubmissionKind, DailySeries> = { feedback: new Map(), issue: new Map() };
    for (const row of rows) {
      if (row.kind === "feedback" || row.kind === "issue") series[row.kind].set(row.day, Number(row.count));
    }
    return series;
  }
}
