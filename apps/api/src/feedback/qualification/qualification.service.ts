import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleInit } from "@nestjs/common";
import { and, asc, eq, gte, isNotNull, lt, lte, sql } from "drizzle-orm";
import { PinoLogger } from "nestjs-pino";
import { AuditService } from "../../audit/audit.service.js";
import type { AuditActor, FieldValue } from "../../audit/audit.types.js";
import { submissionLabel } from "../../audit/entity-labels.js";
import { diffRecord, type FieldSpec } from "../../audit/record-fields.js";
import { CLOCK, type Clock } from "../../common/clock/clock.js";
import { APP_CONFIG } from "../../common/config/config.module.js";
import type { AppConfig } from "../../common/config/env.js";
import { DATABASE, type Database } from "../../common/database/database.module.js";
import { ConflictError, NotFoundError, ValidationFailedError } from "../../common/errors/api-error.js";
import { RELATION_LIMITS } from "../../common/relation-limits.js";
import { expertiseDomains, expertiseFields, expertiseItems } from "../../expertise/expertise.schema.js";
import { JOB_QUEUE, type JobQueue } from "../../jobs/job-queue.js";
import type { AcceptSuggestionRequest, SubmissionDto, UpdateSubmissionRequest } from "../feedback.contracts.js";
import { FeedbackRepository } from "../feedback.repository.js";
import { submissionExpertiseSuggestions, submissionQualifications, submissions, type QualificationAdvice } from "../feedback.schema.js";
import { FeedbackService } from "../feedback.service.js";
import { buildPrompt, PROMPT_VERSION } from "./prompts/index.js";
import { sourcePath, stripPersonalDetails } from "./privacy.js";
import { ProviderFailure, QUALIFICATION_PROVIDER, type QualificationProvider } from "./provider.js";
import { QUALIFICATION_QUEUE, QualificationQueue } from "./qualification.queue.js";
import { oneDecimal, parseReply, QUALIFICATION_FIELDS, replySchema, type QualificationField, type QualificationReply, type ReplyContext } from "./reply.js";

/** Who writes a run's results in History: the platform, never an account. */
export const AI_QUALIFICATION: AuditActor = { type: "automation", label: "AI qualification" };

/** A row "running" this long was cut off (a restart): it is queued again. */
const STALE_RUNNING_MS = 10 * 60_000;
/** One job works through at most this many rows; the scheduled run takes the rest. */
const ROWS_PER_JOB = 25;
/** The wait before attempt n+1: 1 minute, then 5, then 25… */
const backoffMs = (attempts: number) => 60_000 * 5 ** Math.max(0, attempts - 1);
const NOTE_LIMIT = 5000;

const ADVICE_LABELS: Record<QualificationAdvice, string> = {
  keep: "Keep as is",
  feedback: "Make it a feedback",
  issue: "Make it an issue",
  discard: "Discard",
};

/** A run's fields as History shows them (old → new). */
interface RunView {
  translation: string | null;
  aiSignificanceScore: number | null;
  aiComment: string | null;
  aiNote: string | null;
  suggestedType: { key: string; label: string } | null;
  advice: { key: string; label: string } | null;
  suggestedExpertise: { id: string; label: string }[];
}

const RUN_FIELDS: readonly FieldSpec<RunView>[] = [
  { field: "translation", label: "Translation", kind: "text", get: (view) => view.translation },
  { field: "suggestedType", label: "Suggested type", kind: "select", get: (view) => view.suggestedType },
  { field: "aiSignificanceScore", label: "AI significance score", kind: "number", get: (view) => view.aiSignificanceScore },
  { field: "aiComment", label: "AI comment", kind: "text", get: (view) => view.aiComment },
  { field: "advice", label: "AI advice", kind: "select", get: (view) => view.advice },
  { field: "suggestedExpertise", label: "Suggested expertise", kind: "relation", ordered: true, get: (view) => view.suggestedExpertise as FieldValue },
  { field: "aiNote", label: "AI note", kind: "text", get: (view) => view.aiNote },
];

const adviceValue = (advice: QualificationAdvice | null, discardReason: string | null) =>
  advice ? { key: advice, label: advice === "discard" && discardReason ? `${ADVICE_LABELS.discard} (${discardReason})` : ADVICE_LABELS[advice] } : null;

function viewOf(submission: SubmissionDto): RunView {
  const q = submission.qualification;
  return {
    translation: submission.translation,
    aiSignificanceScore: submission.aiSignificanceScore,
    aiComment: submission.aiComment,
    aiNote: submission.aiNote,
    suggestedType: q.suggestedType ? { key: q.suggestedType.key, label: q.suggestedType.label } : null,
    advice: adviceValue(q.advice, q.discardReason),
    suggestedExpertise: q.expertise.map((item) => ({ id: item.id, label: item.name })),
  };
}

/**
 * The AI qualification of feedbacks and issues (ADR 025). A worker takes due rows one at a time, asks the provider
 * (one request per model), validates every reply, and stores a run's results in one transaction, with one History
 * event by "AI qualification". Admins re-run it (feedback.qualify) and accept suggestions (feedback.update), each
 * acceptance being an ordinary edit. The submission text and the replies are never logged.
 */
@Injectable()
export class QualificationService implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
    @Inject(QUALIFICATION_PROVIDER) private readonly provider: QualificationProvider,
    private readonly repository: FeedbackRepository,
    private readonly feedback: FeedbackService,
    private readonly audit: AuditService,
    private readonly queue: QualificationQueue,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(QualificationService.name);
  }

  private get settings() {
    return this.config.aiQualification;
  }

  onModuleInit(): void {
    this.jobs.define(QUALIFICATION_QUEUE, () => this.drain(), { policy: "exclusive", retryLimit: 0, expireInSeconds: 900 });
  }

  /** Every minute while on: retries whose wait is over, rows a restart cut off, and the next day's rows past the cap. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.jobs.schedule(QUALIFICATION_QUEUE, "every-minute", this.settings.enabled ? "* * * * *" : null, {});
    } catch (error) {
      this.logger.error({ reason: error instanceof Error ? error.name : "unknown" }, "Couldn't schedule the AI qualification");
    }
  }

  /** The worker: due rows, oldest first, one at a time, within the daily cap. */
  async drain(): Promise<{ processed: number }> {
    if (!this.settings.enabled) return { processed: 0 };
    let processed = 0;
    try {
      await this.requeueInterrupted();
      while (processed < ROWS_PER_JOB) {
        const claimed = await this.claim();
        if (!claimed) break;
        await this.attempt(claimed.submissionId, claimed.run, claimed.attempts);
        processed += 1;
      }
    } catch (error) {
      // A database error's message quotes its query and values: the job queue's log gets a plain message instead.
      this.logger.error({ reason: error instanceof Error ? error.name : "unknown", processed }, "AI qualification worker stopped");
      throw new Error("The AI qualification worker stopped; the next scheduled run carries on.");
    }
    return { processed };
  }

  /** Queues a submission again, as a new run (feedback.qualify). */
  async rerun(id: string): Promise<SubmissionDto> {
    if (!this.settings.enabled) throw new ConflictError("AI qualification is turned off.");
    const submission = await this.feedback.get(id);
    if (submission.qualification.status === "queued" || submission.qualification.status === "running") {
      throw new ConflictError("The qualification is already queued.");
    }
    const now = this.clock();
    const reset = { status: "queued", attempts: 0, nextAttemptAt: now, queuedAt: now, startedAt: null, finishedAt: null, lastError: null, updatedAt: now };
    await this.db
      .insert(submissionQualifications)
      .values({ submissionId: id, ...reset, createdAt: now })
      .onConflictDoUpdate({ target: submissionQualifications.submissionId, set: { ...reset, run: sql`${submissionQualifications.run} + 1` } });
    await this.queue.wake();
    return this.feedback.get(id);
  }

  /** Applies one suggestion as the admin's own edit: the same rules and History as "Submit changes". */
  async accept(id: string, request: AcceptSuggestionRequest, actor: AuditActor): Promise<SubmissionDto> {
    const submission = await this.feedback.get(id);
    const q = submission.qualification;
    const refuse = (message: string): never => {
      throw new ValidationFailedError([{ path: "suggestion", message }]);
    };
    let patch: UpdateSubmissionRequest;
    let note: string;
    if (request.suggestion === "type") {
      if (!q.suggestedType) refuse("There is no suggested type.");
      if (q.suggestedType!.kind !== submission.kind) refuse("The suggested type is for the other kind.");
      patch = { typeKey: q.suggestedType!.key };
      note = "Accepted the AI qualification's suggested type.";
    } else if (request.suggestion === "significance") {
      if (submission.aiSignificanceScore === null) refuse("There is no AI significance score.");
      patch = { significanceScore: submission.aiSignificanceScore! };
      note = "Accepted the AI significance score.";
    } else if (request.suggestion === "advice") {
      const advice = q.advice;
      if (advice === "discard") patch = { statusKey: "discarded" };
      else if (advice === "feedback" || advice === "issue") patch = { kind: advice };
      else return refuse("There is no advice to apply.");
      note = "Applied the AI qualification's advice.";
    } else {
      const suggested = q.expertise.find((item) => item.id === request.expertiseId);
      if (!suggested) refuse("This expertise isn't suggested.");
      const current = submission.expertise.map((item) => item.id);
      if (current.includes(suggested!.id)) refuse("This expertise is already linked.");
      if (current.length >= RELATION_LIMITS.expertise) refuse(`A submission can have up to ${RELATION_LIMITS.expertise} expertise.`);
      patch = { expertiseIds: [...current, suggested!.id] };
      note = "Accepted an expertise suggested by the AI qualification.";
    }
    return this.feedback.update(id, patch, actor, note);
  }

  /** Rows left "running" by a restart go back in the queue (or fail, when their attempts are spent). */
  private async requeueInterrupted(): Promise<void> {
    const now = this.clock();
    const stale = await this.db
      .select({ submissionId: submissionQualifications.submissionId, attempts: submissionQualifications.attempts })
      .from(submissionQualifications)
      .where(and(eq(submissionQualifications.status, "running"), lt(submissionQualifications.updatedAt, new Date(now.getTime() - STALE_RUNNING_MS))));
    for (const row of stale) await this.recordFailure(row.submissionId, row.attempts, new ProviderFailure("interrupted"));
  }

  /** The next due row, marked running; past the daily cap, only runs already started (their retries) are taken. */
  private async claim(): Promise<{ submissionId: string; run: number; attempts: number } | null> {
    return this.db.transaction(async (tx) => {
      const now = this.clock();
      const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const [started] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(submissionQualifications)
        .where(gte(submissionQualifications.startedAt, dayStart));
      const capped = (started?.count ?? 0) >= this.settings.dailyCap;
      const [row] = await tx
        .select({ submissionId: submissionQualifications.submissionId, run: submissionQualifications.run, attempts: submissionQualifications.attempts })
        .from(submissionQualifications)
        .where(
          and(
            eq(submissionQualifications.status, "queued"),
            lte(submissionQualifications.nextAttemptAt, now),
            capped ? isNotNull(submissionQualifications.startedAt) : undefined,
          ),
        )
        .orderBy(asc(submissionQualifications.nextAttemptAt), asc(submissionQualifications.queuedAt))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return null;
      const attempts = row.attempts + 1;
      await tx
        .update(submissionQualifications)
        // The time as a typed timestamp: the PostgreSQL driver sends a bare parameter as text.
        .set({
          status: "running",
          attempts,
          startedAt: sql`coalesce(${submissionQualifications.startedAt}, ${now.toISOString()}::timestamptz)`,
          updatedAt: now,
        })
        .where(eq(submissionQualifications.submissionId, row.submissionId));
      return { ...row, attempts };
    });
  }

  private async attempt(submissionId: string, run: number, attempts: number): Promise<void> {
    const started = Date.now();
    try {
      const submission = await this.repository.find(submissionId);
      if (!submission) throw new NotFoundError("Submission not found.");
      const { reply, models } = await this.ask(submission);
      await this.store(submission, run, reply, models);
      this.logger.info({ submissionId, run, attempts, ms: Date.now() - started }, "AI qualification done");
    } catch (error) {
      const failure = error instanceof ProviderFailure ? error : new ProviderFailure("interrupted");
      if (!(error instanceof ProviderFailure))
        this.logger.error({ submissionId, reason: error instanceof Error ? error.name : "unknown" }, "AI qualification stopped");
      await this.recordFailure(submissionId, attempts, failure);
    }
  }

  /** One request per model (fields share a request unless a field has a model of its own). */
  private async ask(submission: SubmissionDto): Promise<{ reply: QualificationReply; models: Map<string, QualificationField[]> }> {
    const { types: allTypes } = await this.repository.options();
    const types = allTypes.filter((type) => type.kind === submission.kind);
    const expertise = await this.expertiseList();
    const fields = QUALIFICATION_FIELDS.filter((field) => field !== "expertise" || expertise.length > 0);
    const context: ReplyContext = {
      typeKeys: types.map((type) => type.key) as [string, ...string[]],
      expertiseCodes: expertise.map((entry) => entry.code),
    };
    const models = new Map<string, QualificationField[]>();
    for (const field of fields) {
      const model = this.settings.fieldModels[field] ?? this.settings.model;
      models.set(model, [...(models.get(model) ?? []), field]);
    }
    const reply: QualificationReply = {};
    for (const [model, group] of models) {
      const prompt = buildPrompt({
        fields: group,
        kind: submission.kind,
        types,
        expertise,
        text: stripPersonalDetails(submission.body),
        pickedTypes: submission.pickedTypes.map((type) => type.label),
        sourcePath: sourcePath(submission.sourcePage),
        locale: submission.locale,
      });
      const text = await this.provider.complete({
        model,
        ...prompt,
        schema: replySchema(group, context),
        fields: group,
        context,
        timeoutMs: this.settings.timeoutSeconds * 1000,
      });
      const parsed = parseReply(text, group, context);
      if (!parsed) throw new ProviderFailure("invalid_reply");
      Object.assign(reply, parsed);
    }
    // The codes stand for the expertise sent in this request.
    const ids = new Map(expertise.map((entry) => [entry.code, entry.id]));
    for (const entry of reply.expertise?.entries ?? []) entry.code = ids.get(entry.code)!;
    return { reply, models };
  }

  /** The active expertise, coded E1… so no id leaves; "Domain › Field › Expertise" for the model to read. */
  private async expertiseList(): Promise<{ code: string; id: string; label: string }[]> {
    const rows = await this.db
      .select({ id: expertiseItems.id, item: expertiseItems.name, field: expertiseFields.name, domain: expertiseDomains.name })
      .from(expertiseItems)
      .innerJoin(expertiseFields, eq(expertiseFields.id, expertiseItems.fieldId))
      .innerJoin(expertiseDomains, eq(expertiseDomains.id, expertiseFields.domainId))
      .where(eq(expertiseItems.statusKey, "active"))
      .orderBy(asc(expertiseDomains.name), asc(expertiseFields.name), asc(expertiseItems.name));
    return rows.map((row, index) => ({ code: `E${index + 1}`, id: row.id, label: `${row.domain} › ${row.field} › ${row.item}` }));
  }

  /** A run's results, all in one transaction with its History event; nothing if the row moved on meanwhile. */
  private async store(before: SubmissionDto, run: number, reply: QualificationReply, models: Map<string, QualificationField[]>): Promise<void> {
    const now = this.clock();
    const model = models.size === 1 ? [...models.keys()][0]! : [...models].map(([name, fields]) => `${fields.join(", ")}: ${name}`).join("; ");
    const translation = reply.translation?.result === "translated" ? reply.translation.text : null;
    const score = reply.significance?.score ?? null;
    const comment = reply.comment;
    const expertise = reply.expertise?.entries ?? [];
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: submissionQualifications.status, run: submissionQualifications.run })
        .from(submissionQualifications)
        .where(eq(submissionQualifications.submissionId, before.id))
        .for("update");
      if (row?.status !== "running" || row.run !== run) return;
      await tx
        .update(submissions)
        .set({
          translation,
          aiSignificanceScore: score === null ? null : oneDecimal(score),
          aiComment: comment?.text ?? null,
          aiNote: this.note(reply, before),
        })
        .where(eq(submissions.id, before.id));
      await tx
        .update(submissionQualifications)
        .set({
          status: "done",
          finishedAt: now,
          nextAttemptAt: null,
          lastError: null,
          promptVersion: PROMPT_VERSION,
          model,
          suggestedTypeKey: reply.type?.key ?? null,
          suggestedTypeKind: reply.type?.key ? before.kind : null,
          typeReason: reply.type?.key ? reply.type.reason : null,
          advice: comment?.advice ?? null,
          discardReason: comment?.discardReason ?? null,
          updatedAt: now,
        })
        .where(eq(submissionQualifications.submissionId, before.id));
      if (expertise.length > 0) {
        await tx.insert(submissionExpertiseSuggestions).values(
          expertise.map((entry, index) => ({
            submissionId: before.id,
            run,
            position: index + 1,
            expertiseId: entry.code,
            reason: entry.reason,
            createdAt: now,
          })),
        );
      }
      const after = (await this.repository.find(before.id, tx))!;
      await this.audit.record(tx, {
        entityType: "submission",
        entityId: before.id,
        action: "updated",
        actor: AI_QUALIFICATION,
        source: "system",
        changes: diffRecord(RUN_FIELDS, viewOf(before), viewOf(after)),
        meta: {
          label: submissionLabel({ submissionNumber: before.number, kind: before.kind }),
          note: `Suggestions only: an admin decides. Model ${model}, prompts ${PROMPT_VERSION}.`,
        },
      });
    });
  }

  /** The reasons behind each suggestion, in English (at most 5,000 characters). */
  private note(reply: QualificationReply, submission: SubmissionDto): string | null {
    const lines: string[] = [];
    if (reply.type) lines.push(`Type: ${reply.type.reason}`);
    if (reply.significance) lines.push(`Significance: ${reply.significance.reason}`);
    if (reply.comment) lines.push(`Advice: ${reply.comment.reason}`);
    const entries = reply.expertise?.entries ?? [];
    if (entries.length > 0) lines.push(`Expertise: ${entries.map((entry) => entry.reason).join(" ")}`);
    if (reply.translation?.result === "unavailable") lines.push("Translation: the language couldn't be understood.");
    if (submission.body !== stripPersonalDetails(submission.body)) lines.push("Contact details were removed from the text before it was sent.");
    const note = lines.join("\n").slice(0, NOTE_LIMIT);
    return note || null;
  }

  /** Only while the row is still running: a worker cut off and replaced doesn't overwrite what came after. */
  private async recordFailure(submissionId: string, attempts: number, failure: ProviderFailure): Promise<void> {
    const now = this.clock();
    const retry = failure.retryable && attempts < this.settings.maxAttempts;
    await this.db
      .update(submissionQualifications)
      .set(
        retry
          ? { status: "queued", nextAttemptAt: new Date(now.getTime() + backoffMs(attempts)), lastError: failure.code, updatedAt: now }
          : { status: "failed", nextAttemptAt: null, finishedAt: now, lastError: failure.code, updatedAt: now },
      )
      .where(and(eq(submissionQualifications.submissionId, submissionId), eq(submissionQualifications.status, "running")));
    this.logger.warn({ submissionId, attempts, code: failure.code, retry }, "AI qualification attempt failed");
  }
}
