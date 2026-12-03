import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { AuditService, type Executor } from "../audit/audit.service.js";
import type { AuditActor, AuditChange } from "../audit/audit.types.js";
import { submissionLabel } from "../audit/entity-labels.js";
import { diffRecord, isEmptyValue, type FieldSpec } from "../audit/record-fields.js";
import { CLOCK, type Clock } from "../common/clock/clock.js";
import { DATABASE, type Database } from "../common/database/database.module.js";
import { ForbiddenError, NotFoundError, ServiceUnavailableError, ValidationFailedError } from "../common/errors/api-error.js";
import type { Page } from "../common/listing/list-query.js";
import { countExistingExpertise } from "../expertise/expertise-refs.js";
import type { FeedbackListQuery, FeedbackOptionsDto, SubmissionDto, SubmitRequest, UpdateSubmissionRequest } from "./feedback.contracts.js";
import { FeedbackRepository, KIND_LABELS } from "./feedback.repository.js";
import { submissions, type SubmissionKind } from "./feedback.schema.js";
import { QualificationQueue } from "./qualification/qualification.queue.js";
import { TurnstileService } from "./turnstile.service.js";

/** Public submissions have no account: their History events are the form's. */
const PUBLIC_FORM: AuditActor = { type: "automation", label: "Public form" };

/** The fields the History records on "Submit changes", in the record's order (Figma p9–p10). */
export const SUBMISSION_FIELDS: readonly FieldSpec<SubmissionDto>[] = [
  { field: "kind", label: "Type", kind: "select", get: (s) => ({ key: s.kind, label: KIND_LABELS[s.kind] }) },
  // Several values since OPS-20/21 (earlier events hold one, as a select).
  { field: "type", label: "Feedback or issue type", kind: "relation", get: (s) => s.types.map((type) => ({ id: type.key, label: type.label })) },
  { field: "expertise", label: "Expertise", kind: "relation", ordered: true, get: (s) => s.expertise.map((item) => ({ id: item.id, label: item.name })) },
  { field: "status", label: "Status", kind: "select", get: (s) => s.status },
  { field: "significanceScore", label: "Significance score", kind: "number", get: (s) => s.significanceScore },
  { field: "decisionComment", label: "Decision comment", kind: "text", get: (s) => s.decisionComment },
];

/**
 * Feedbacks and issues (roadmap §2 item 1): the public composers' submissions, and their qualification by the
 * admins. Nothing is public (client, 2026-11-23). Every write is one transaction with its History event; nothing
 * is deleted (ADR 017): submissions are archived and restored.
 */
@Injectable()
export class FeedbackService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly repository: FeedbackRepository,
    private readonly audit: AuditService,
    private readonly turnstile: TurnstileService,
    private readonly qualification: QualificationQueue,
  ) {}

  /** What the composer needs before it sends: the bot check's site key (null: sending is unavailable). */
  publicConfig(): { siteKey: string | null } {
    return { siteKey: this.turnstile.siteKey() };
  }

  async submit(input: SubmitRequest): Promise<{ received: true }> {
    const { types } = await this.repository.options();
    const ofKind = new Set(types.filter((type) => type.kind === input.kind).map((type) => type.key));
    if (input.types.some((key) => !ofKind.has(key))) throw new ValidationFailedError([{ path: "types", message: "Choose types from the list." }]);

    const check = await this.turnstile.verify(input.token, input.kind);
    if (check === "unavailable") throw new ServiceUnavailableError("Sending isn't available right now. Please try again later.");
    if (check === "failed") throw new ForbiddenError("We couldn't confirm you're a person. Please try again.");

    const now = this.clock();
    await this.db.transaction(async (tx) => {
      const row = await this.repository.create(tx, {
        kind: input.kind,
        body: input.message,
        types: input.types,
        sourcePage: input.sourcePage,
        locale: input.locale,
        at: now,
      });
      // The starting values of Type and Feedback or Issue type (OPS-20/21): History shows how it was sent.
      const created = (await this.repository.find(row.id, tx))!;
      const changes: AuditChange[] = SUBMISSION_FIELDS.filter((spec) => spec.field === "kind" || spec.field === "type").flatMap((spec) => {
        const after = spec.get(created);
        return isEmptyValue(after) ? [] : [{ field: spec.field, label: spec.label, kind: spec.kind, before: null, after }];
      });
      await this.audit.record(tx, {
        entityType: "submission",
        entityId: row.id,
        action: "created",
        actor: PUBLIC_FORM,
        source: "system",
        changes,
        meta: { label: submissionLabel({ submissionNumber: row.submissionNumber, kind: input.kind }) },
      });
      // Queued with the submission itself; the AI qualification runs later, in the background (ADR 025).
      await this.qualification.queue(tx, row.id, now);
    });
    await this.qualification.wake();
    return { received: true };
  }

  options(): Promise<FeedbackOptionsDto> {
    return this.repository.options();
  }

  list(query: FeedbackListQuery): Promise<Page<SubmissionDto>> {
    return this.repository.list(query);
  }

  async get(id: string): Promise<SubmissionDto> {
    const submission = await this.repository.find(id);
    if (!submission) throw new NotFoundError("Submission not found.");
    return submission;
  }

  /** `note`: why the edit was made, shown in History (an accepted AI suggestion, ADR 025). */
  async update(id: string, input: UpdateSubmissionRequest, actor: AuditActor, note?: string): Promise<SubmissionDto> {
    const before = await this.get(id);
    const { types, statuses } = await this.repository.options();
    const kind: SubmissionKind = input.kind ?? before.kind;
    // A new kind drops the types of the other kind, unless types of the new kind come with it.
    const typeKeys = input.typeKeys ?? (kind !== before.kind ? [] : undefined);
    if (typeKeys?.some((key) => !types.some((type) => type.key === key && type.kind === kind))) {
      throw new ValidationFailedError([{ path: "typeKeys", message: kind === "feedback" ? "Choose feedback types." : "Choose issue types." }]);
    }
    if (input.statusKey && !statuses.some((status) => status.key === input.statusKey)) {
      throw new ValidationFailedError([{ path: "statusKey", message: "Unknown status." }]);
    }
    if (input.expertiseIds?.length && (await countExistingExpertise(this.db, input.expertiseIds)) !== input.expertiseIds.length) {
      throw new ValidationFailedError([{ path: "expertiseIds", message: "Unknown expertise." }]);
    }

    return this.db.transaction(async (tx) => {
      // The old types go before the kind changes: the database keeps each type with its kind.
      if (typeKeys !== undefined) await this.repository.setTypes(tx, id, before.kind, []);
      const values: Partial<typeof submissions.$inferInsert> = {};
      if (input.kind !== undefined) values.kind = input.kind;
      if (input.statusKey !== undefined) values.statusKey = input.statusKey;
      if (input.significanceScore !== undefined) values.significanceScore = input.significanceScore;
      if (input.decisionComment !== undefined) values.decisionComment = input.decisionComment;
      if (Object.keys(values).length > 0) await tx.update(submissions).set(values).where(eq(submissions.id, id));
      if (typeKeys?.length) await this.repository.setTypes(tx, id, kind, typeKeys);
      if (input.expertiseIds !== undefined) await this.repository.setExpertise(tx, id, input.expertiseIds);
      const after = (await this.repository.find(id, tx))!;
      const changes = diffRecord(SUBMISSION_FIELDS, before, after);
      if (changes.length === 0) return after;
      // "Last edited at" moves only when something changed.
      const now = this.clock();
      await tx.update(submissions).set({ updatedAt: now }).where(eq(submissions.id, id));
      await this.record(tx, after, "updated", actor, changes, note);
      return { ...after, updatedAt: now.toISOString() };
    });
  }

  async setArchived(id: string, archived: boolean, actor: AuditActor): Promise<SubmissionDto> {
    const before = await this.get(id);
    if ((before.archivedAt !== null) === archived) return before;
    return this.db.transaction(async (tx) => {
      const now = this.clock();
      await tx
        .update(submissions)
        .set(
          archived
            ? { archivedAt: now, archivedById: actor.type === "admin" ? actor.id : null, updatedAt: now }
            : { archivedAt: null, archivedById: null, updatedAt: now },
        )
        .where(eq(submissions.id, id));
      const after = (await this.repository.find(id, tx))!;
      await this.record(tx, after, archived ? "archived" : "restored", actor);
      return after;
    });
  }

  private async record(
    tx: Executor,
    submission: SubmissionDto,
    action: "updated" | "archived" | "restored",
    actor: AuditActor,
    changes: AuditChange[] = [],
    note?: string,
  ) {
    await this.audit.record(tx, {
      entityType: "submission",
      entityId: submission.id,
      action,
      actor,
      source: "admin",
      changes,
      meta: { label: submissionLabel({ submissionNumber: submission.number, kind: submission.kind }), ...(note ? { note } : {}) },
    });
  }
}
