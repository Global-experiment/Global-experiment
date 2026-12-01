import { FIELD_MESSAGES, isSignificanceScore } from "@/shared/validation/fieldRules";
import type { FeedbackOptions, Submission, SubmissionKind } from "../api/types";

/** What an admin can change on a submission (the rest is what the visitor sent, or the intake's). */
export interface SubmissionDraft {
  kind: SubmissionKind;
  /** The admins' feedback or issue type ("" = none). */
  typeKey: string;
  /** "" = new. */
  statusKey: string;
  expertise: { id: string; label: string }[];
  /** As typed: "8.2", "" = none. */
  significanceScore: string;
  decisionComment: string;
}

export const toDraft = (submission: Submission): SubmissionDraft => ({
  kind: submission.kind,
  typeKey: submission.type?.key ?? "",
  statusKey: submission.status?.key ?? "",
  expertise: submission.expertise.map((item) => ({ id: item.id, label: item.name })),
  significanceScore: submission.significanceScore === null ? "" : String(submission.significanceScore),
  decisionComment: submission.decisionComment ?? "",
});

/** A new kind drops a type of the other kind (as the API does), so the draft never holds a mismatch. */
export function withKind(draft: SubmissionDraft, kind: SubmissionKind, options: FeedbackOptions | undefined): SubmissionDraft {
  if (kind === draft.kind) return draft;
  const keepsType = options?.types.some((type) => type.key === draft.typeKey && type.kind === kind) ?? false;
  return { ...draft, kind, typeKey: keepsType ? draft.typeKey : "" };
}

const sameNumber = (a: string, b: string) => (a.trim() === "" ? b.trim() === "" : b.trim() !== "" && Number(a) === Number(b));

/** The one PATCH "Submit changes" sends: only what changed (UpdateSubmissionRequest). */
export function patchFor(base: SubmissionDraft, draft: SubmissionDraft): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (draft.kind !== base.kind) patch.kind = draft.kind;
  if (draft.typeKey !== base.typeKey) patch.typeKey = draft.typeKey || null;
  if (draft.statusKey !== base.statusKey) patch.statusKey = draft.statusKey || null;
  if (draft.expertise.map((item) => item.id).join() !== base.expertise.map((item) => item.id).join()) {
    patch.expertiseIds = draft.expertise.map((item) => item.id);
  }
  if (!sameNumber(draft.significanceScore, base.significanceScore)) {
    patch.significanceScore = draft.significanceScore.trim() === "" ? null : draft.significanceScore.trim();
  }
  if (draft.decisionComment.trim() !== base.decisionComment.trim()) patch.decisionComment = draft.decisionComment.trim() || null;
  return patch;
}

export const CHECKED = ["significanceScore"] as const;
type CheckedField = (typeof CHECKED)[number];

/** Field errors found before sending, with the API's own rule (fieldRules.ts); shown once the field is left. */
export function submissionDraftErrors(draft: Pick<SubmissionDraft, CheckedField>): Partial<Record<CheckedField, string>> {
  const errors: Partial<Record<CheckedField, string>> = {};
  if (draft.significanceScore.trim() && !isSignificanceScore(draft.significanceScore)) errors.significanceScore = FIELD_MESSAGES.significance;
  return errors;
}

export const KIND_LABEL: Record<SubmissionKind, string> = { feedback: "Feedback", issue: "Issue" };

/** A score as the Figma shows it: one decimal ("8.2", "7.0"); empty when there is none. */
export const formatScore = (value: number | null) => (value === null ? "" : value.toFixed(1));

/** The intake's bot score: two decimals ("0.02"). */
export const formatBotScore = (value: number | null) => (value === null ? "" : value.toFixed(2));
