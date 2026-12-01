"use client";

import Link from "next/link";
import { useState } from "react";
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
import { CHECKED, formatBotScore, formatScore, KIND_LABEL, patchFor, submissionDraftErrors, toDraft, withKind, type SubmissionDraft } from "./submissionDraft";

const failure = (caught: unknown, fallback: string) => (caught instanceof AdminApiError ? (caught.issues[0]?.message ?? caught.message) : fallback);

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
 * feedback.update sees it view-only.
 */
export function FeedbackRecord({ id }: { id: string }) {
  const toast = useToast();
  const canUpdate = useCan("feedback.update");
  const submission = useAdminData<Submission>(`/feedback/${id}`);
  const options = useAdminData<FeedbackOptions>("/feedback/options");
  const [edit, setEdit] = useState<{ version: string; draft: SubmissionDraft } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validation = useFieldValidation(CHECKED, (field) => `submission-${field}`);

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
      <PropertyRow icon="tag" label="Bot score">
        <ReadOnlyValue>{orDash(formatBotScore(loaded.botScore))}</ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="tag" label="AI significance score">
        <ReadOnlyValue>{orDash(formatScore(loaded.aiSignificanceScore))}</ReadOnlyValue>
      </PropertyRow>
      <PropertyRow icon="title" label="AI comment">
        <ReadOnlyText>{orDash(loaded.aiComment)}</ReadOnlyText>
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
      </PropertyRow>
      <PropertyRow icon="arrow_outward" label="Expertise">
        <ExpertiseField selected={draft.expertise} onChange={(next) => set("expertise", next)} limitMessage={LIMIT_HINTS.submissionExpertise} />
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
