"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Timestamp } from "@/shared/format/Timestamp";
import { adminApi, AdminApiError } from "../api/client";
import type { FeedbackOptions, Submission } from "../api/types";
import { useAdminData } from "../api/useAdminData";
import { ExpertiseField } from "../expertise/ExpertiseField";
import { LIMIT_HINTS } from "../relationLimits";
import { RecordPage } from "../record/RecordPage";
import { useCan } from "../session";
import { AdminButton, focusRing, StatusMessage } from "../ui/controls";
import { useFieldValidation } from "../ui/fieldValidation";
import { AutoGrowTextarea, invalidProps, Pills, PropertyRow, ReadOnlyText, ReadOnlyValue, RecordDivider, recordInput } from "../ui/RecordForm";
import { useToast } from "../ui/Toast";
import { adviceText, QualificationStatus, Suggestion } from "./QualificationParts";
import { CHECKED, formatScore, KIND_LABEL, patchFor, submissionDraftErrors, toDraft, withKind, type SubmissionDraft } from "./submissionDraft";

const failure = (caught: unknown, fallback: string) => (caught instanceof AdminApiError ? (caught.issues[0]?.message ?? caught.message) : fallback);

/** While the AI qualification is queued or running, the record looks again this often. */
const QUALIFICATION_REFRESH_MS = 4000;

/** An empty intake field reads as Figma's dash. */
const orDash = (value: string | null) => (value && value.trim() ? value : "—");

/**
 * /admin/feedback/[id] — one submission (Feedbacks and issues.pdf p9 Issue,
 * p10 Feedback) on the standard record page, titled by its kind. Three
 * groups: what was sent and the intake's reading of it (read-only), the
 * admins' qualification (Type, the feedback or issue type of that kind,
 * Expertise, Status, Significance score, Decision comment), then where it
 * came from. One "Submit changes" = one History event. Archived and
 * restored from More options, never deleted (ADR 017). A role without
 * feedback.update sees it view-only. The AI qualification (ADR 025) shows
 * its suggestions next to the admins' fields; Accept applies one as the
 * admin's own edit, and Re-run (feedback.qualify) queues it again.
 */
export function FeedbackRecord({ id }: { id: string }) {
  const toast = useToast();
  const canUpdate = useCan("feedback.update");
  const canQualify = useCan("feedback.qualify");
  const submission = useAdminData<Submission>(`/feedback/${id}`);
  const options = useAdminData<FeedbackOptions>("/feedback/options");
  const [edit, setEdit] = useState<{ version: string; draft: SubmissionDraft } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validation = useFieldValidation(CHECKED, (field) => `submission-${field}`);
  const qualificationStatus = submission.data?.qualification.status;
  const { reload } = submission;
  useEffect(() => {
    if (qualificationStatus !== "queued" && qualificationStatus !== "running") return;
    const timer = setInterval(reload, QUALIFICATION_REFRESH_MS);
    return () => clearInterval(timer);
  }, [qualificationStatus, reload]);

  if (submission.error || !submission.data) {
    return (
      <RecordPage backHref="/admin/feedback" backLabel="Feedbacks and issues" title="">
        {submission.error ? (
          <div>
            <StatusMessage tone="error">{submission.error.status === 404 ? "This submission doesn’t exist." : submission.error.message}</StatusMessage>
            {submission.error.status !== 404 ? <AdminButton onClick={submission.reload}>Retry</AdminButton> : null}
          </div>
        ) : (
          <StatusMessage>Loading the submission…</StatusMessage>
        )}
      </RecordPage>
    );
  }

  const loaded = submission.data;
  const version = `${loaded.id}@${loaded.updatedAt}@${loaded.archivedAt}`;
  const base = toDraft(loaded);
  const draft = edit?.version === version ? edit.draft : base;
  const patch = patchFor(base, draft);
  const dirty = Object.keys(patch).length > 0;
  const change = (next: SubmissionDraft) => setEdit({ version, draft: next });
  const set = <Key extends keyof SubmissionDraft>(key: Key, value: SubmissionDraft[Key]) => change({ ...draft, [key]: value });
  const found = submissionDraftErrors(draft);
  const fieldErrors = validation.shown(found);
  const kindLabel = KIND_LABEL[draft.kind];
  const typeOptions = (options.data?.types ?? []).filter((type) => type.kind === draft.kind).map((type) => ({ value: type.key, label: type.label }));
  const ai = loaded.qualification;
  // Accepting saves at once: not over unsaved changes in the form.
  const acceptDisabled = dirty || busy !== null;
  const suggestedType = ai.suggestedType && ai.suggestedType.kind === loaded.kind ? ai.suggestedType : null;
  const aiScore = loaded.aiSignificanceScore === null ? null : [formatScore(loaded.aiSignificanceScore), ai.significanceLevel].filter(Boolean).join(" · ");
  const adviceApplied = ai.advice === "discard" ? loaded.status?.key === "discarded" : ai.advice === loaded.kind;

  async function submit(): Promise<boolean> {
    if (!validation.checkAll(found)) return false;
    setBusy("saving");
    setError(null);
    try {
      await adminApi(`/feedback/${id}`, { method: "PATCH", body: patch });
      toast(`${kindLabel} updated`);
      return true;
    } catch (caught) {
      setError(failure(caught, "Couldn't save."));
      return false;
    } finally {
      setBusy(null);
    }
  }

  /** One AI suggestion, applied by the API as this admin's edit (History records it). */
  async function accept(suggestion: "type" | "significance" | "advice" | "expertise", expertiseId?: string) {
    setBusy("accepting");
    setError(null);
    try {
      await adminApi(`/feedback/${id}/qualification/accept`, { method: "POST", body: expertiseId ? { suggestion, expertiseId } : { suggestion } });
      toast(`${kindLabel} updated`);
      submission.reload();
    } catch (caught) {
      setError(failure(caught, "Couldn't accept the suggestion."));
    } finally {
      setBusy(null);
    }
  }

  async function rerun() {
    setBusy("qualifying");
    setError(null);
    try {
      await adminApi(`/feedback/${id}/qualification/run`, { method: "POST" });
      toast("Qualification queued");
      submission.reload();
    } catch (caught) {
      setError(failure(caught, "Couldn't queue the qualification."));
    } finally {
      setBusy(null);
    }
  }

  async function setArchived(archived: boolean) {
    setBusy(archived ? "archiving" : "restoring");
    setError(null);
    try {
      await adminApi(`/feedback/${id}/${archived ? "archive" : "restore"}`, { method: "POST" });
      toast(archived ? `${kindLabel} archived` : `${kindLabel} restored`);
      submission.reload();
    } catch (caught) {
      setError(failure(caught, "Couldn't change the archive state."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <RecordPage
      backHref="/admin/feedback"
      backLabel="Feedbacks and issues"
      title={KIND_LABEL[loaded.kind]}
      entity={{ type: "submission", id }}
      entityNoun="submission"
      readOnly={!canUpdate}
      revision={loaded.updatedAt}
      actions={{
        submit,
        discard: () => {
          setEdit(null);
          setError(null);
          validation.reset();
        },
        archived: loaded.archivedAt !== null,
        setArchived,
        savedMessage: `${kindLabel} updated`,
        dirty,
        busy,
      }}
    >
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <PropertyRow icon="title" label="Submission text">
        <ReadOnlyText>{loaded.body}</ReadOnlyText>
      </PropertyRow>
      <PropertyRow icon="title" label="Translation">
        <ReadOnlyText>{orDash(loaded.translation)}</ReadOnlyText>
      </PropertyRow>
      <PropertyRow icon="lightbulb" label="AI qualification">
        <QualificationStatus qualification={ai} canRerun={canQualify} busy={busy !== null} onRerun={rerun} />
        {dirty && canUpdate ? <p className="px-2 pb-1 text-meta text-text-muted">Submit or discard your changes to accept a suggestion.</p> : null}
      </PropertyRow>
      <PropertyRow icon="tag" label="Bot check">
        {/* Every submission from the forms passed Cloudflare's check before it was saved (ADR 023). */}
        <ReadOnlyValue>{loaded.externalSubmissionId ? "—" : "Passed bot check"}</ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="tag" label="AI significance score">
        <ReadOnlyValue>{orDash(aiScore)}</ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="title" label="AI comment">
        <ReadOnlyText>{orDash(loaded.aiComment)}</ReadOnlyText>
      </PropertyRow>
      <PropertyRow icon="select" label="AI advice">
        {ai.advice ? (
          <Suggestion
            value={adviceText(ai.advice, ai.discardReason)}
            accepted={adviceApplied}
            canAccept={canUpdate && ai.advice !== "keep"}
            disabled={acceptDisabled}
            actionText="Apply"
            acceptLabel={`Apply the AI advice: ${adviceText(ai.advice, ai.discardReason)}`}
            onAccept={() => void accept("advice")}
          />
        ) : (
          <ReadOnlyValue>—</ReadOnlyValue>
        )}
      </PropertyRow>
      <PropertyRow icon="schedule" label="Submitted at">
        <ReadOnlyValue>
          <Timestamp value={loaded.submittedAt} format="full" />
        </ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="select" label="Sent as">
        <ReadOnlyValue>{[KIND_LABEL[loaded.submittedKind], ...loaded.pickedTypes.map((type) => type.label)].join(" · ")}</ReadOnlyValue>
      </PropertyRow>

      <RecordDivider />

      <PropertyRow icon="select" label="Type">
        <Pills
          label="Type"
          options={(["issue", "feedback"] as const).map((kind) => ({ value: kind, label: KIND_LABEL[kind] }))}
          value={draft.kind}
          onChange={(value) => change(withKind(draft, value as SubmissionDraft["kind"], options.data))}
        />
      </PropertyRow>
      <PropertyRow icon="select" label={`${kindLabel} type`}>
        <Pills label={`${kindLabel} type`} allowEmpty options={typeOptions} value={draft.typeKey} onChange={(value) => set("typeKey", value)} />
        {suggestedType ? (
          <Suggestion
            value={suggestedType.label}
            reason={ai.typeReason}
            accepted={loaded.type?.key === suggestedType.key}
            canAccept={canUpdate}
            disabled={acceptDisabled}
            acceptLabel={`Accept the suggested type: ${suggestedType.label}`}
            onAccept={() => void accept("type")}
          />
        ) : null}
      </PropertyRow>
      <PropertyRow icon="arrow_outward" label="Expertise">
        <ExpertiseField selected={draft.expertise} onChange={(next) => set("expertise", next)} limitMessage={LIMIT_HINTS.submissionExpertise} />
        {ai.expertise.map((item) => (
          <Suggestion
            key={item.id}
            value={item.name}
            reason={item.reason}
            accepted={loaded.expertise.some((linked) => linked.id === item.id)}
            canAccept={canUpdate}
            disabled={acceptDisabled}
            actionText="Add"
            acceptLabel={`Add the suggested expertise: ${item.name}`}
            onAccept={() => void accept("expertise", item.id)}
          />
        ))}
      </PropertyRow>
      <PropertyRow icon="select" label="Status">
        <Pills
          label="Status"
          allowEmpty
          options={(options.data?.statuses ?? []).map((status) => ({ value: status.key, label: status.label }))}
          value={draft.statusKey}
          onChange={(value) => set("statusKey", value)}
        />
      </PropertyRow>
      <PropertyRow icon="tag" label="Significance score" htmlFor="submission-significanceScore" error={fieldErrors.significanceScore}>
        <input
          id="submission-significanceScore"
          inputMode="decimal"
          value={draft.significanceScore}
          onChange={(event) => set("significanceScore", event.target.value)}
          onBlur={() => validation.leave("significanceScore")}
          {...invalidProps("submission-significanceScore", fieldErrors.significanceScore)}
          autoComplete="off"
          placeholder="0 to 10"
          className={recordInput}
        />
        {aiScore ? (
          <Suggestion
            value={aiScore}
            accepted={loaded.significanceScore === loaded.aiSignificanceScore}
            canAccept={canUpdate}
            disabled={acceptDisabled}
            acceptLabel={`Accept the AI significance score: ${aiScore}`}
            onAccept={() => void accept("significance")}
          />
        ) : null}
      </PropertyRow>
      <PropertyRow icon="title" label="Decision comment" htmlFor="submission-decisionComment">
        <AutoGrowTextarea
          id="submission-decisionComment"
          value={draft.decisionComment}
          onChange={(event) => set("decisionComment", event.target.value)}
          maxLength={5000}
          placeholder="Why this decision"
        />
      </PropertyRow>

      <RecordDivider />

      <PropertyRow icon="link" label="Source page">
        <ReadOnlyValue>
          {loaded.sourcePage ? (
            <Link href={loaded.sourcePage} className={`underline underline-offset-2 ${focusRing}`}>
              {loaded.sourcePage}
            </Link>
          ) : (
            "—"
          )}
        </ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="link" label="External submission ID">
        <ReadOnlyValue>{orDash(loaded.externalSubmissionId)}</ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="link" label="Locale">
        <ReadOnlyValue>{orDash(loaded.locale)}</ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="link" label="AI note">
        <ReadOnlyText muted>{orDash(loaded.aiNote)}</ReadOnlyText>
      </PropertyRow>
      <PropertyRow icon="schedule" label="Last edited at">
        <ReadOnlyValue>
          <Timestamp value={loaded.updatedAt} format="full" />
        </ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="badge" label="Feedback issue ID">
        <ReadOnlyValue>{String(loaded.number)}</ReadOnlyValue>
      </PropertyRow>
    </RecordPage>
  );
}
