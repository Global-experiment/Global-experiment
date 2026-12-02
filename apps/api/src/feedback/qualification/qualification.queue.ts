import { Inject, Injectable } from "@nestjs/common";
import { PinoLogger } from "nestjs-pino";
import type { Executor } from "../../audit/audit.service.js";
import { APP_CONFIG } from "../../common/config/config.module.js";
import type { AppConfig } from "../../common/config/env.js";
import { JOB_QUEUE, type JobQueue } from "../../jobs/job-queue.js";
import { submissionQualifications } from "../feedback.schema.js";

/** The job queue of the AI qualification: one job at a time (exclusive), which works through every due row. */
export const QUALIFICATION_QUEUE = "ai-qualification";

/**
 * Queues submissions for the AI qualification (ADR 025). The public intake calls it: the row is written in the
 * submission's own transaction, and the worker is woken after the commit. Nothing here waits for the provider,
 * and nothing here can fail a visitor's send.
 */
@Injectable()
export class QualificationQueue {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext("AiQualification");
  }

  get enabled(): boolean {
    return this.config.aiQualification.enabled;
  }

  /** A queued first run for a new submission, in the caller's transaction (nothing while the setting is off). */
  async queue(tx: Executor, submissionId: string, now: Date): Promise<void> {
    if (!this.enabled) return;
    await tx.insert(submissionQualifications).values({ submissionId, status: "queued", nextAttemptAt: now, queuedAt: now, createdAt: now, updatedAt: now });
  }

  /** Wakes the worker; if that fails, the scheduled run within a minute picks the row up. */
  async wake(): Promise<void> {
    if (!this.enabled) return;
    try {
      await this.jobs.send(QUALIFICATION_QUEUE, {});
    } catch (error) {
      this.logger.warn({ reason: error instanceof Error ? error.name : "unknown" }, "Couldn't wake the AI qualification; the next scheduled run takes it");
    }
  }
}
