"use client";

import type { ReactNode } from "react";
import { Timestamp } from "@/shared/format/Timestamp";
import type { SubmissionQualification } from "../api/types";
import { AdminIcon } from "../ui/adminIcons";
import { AdminButton } from "../ui/controls";

/**
 * The AI qualification on a submission's record (ADR 025): its status, and each suggestion under the field it
 * suggests a value for, with an Accept button. Suggestions only: accepting one is the admin's own edit.
 */

/** Why the last attempt failed, in plain words (the API sends a code). */
const ERROR_TEXT: Record<string, string> = {
  timeout: "the AI didn't answer in time",
  rate_limited: "the AI was busy",
  provider_unavailable: "the AI couldn't be reached",
  provider_rejected: "the AI refused the request",
  refused: "the AI declined this text",
  invalid_reply: "the AI's answer wasn't usable",
  interrupted: "it was interrupted",
};

function StatusText({ qualification }: { qualification: SubmissionQualification }) {
  const reason = qualification.lastError ? (ERROR_TEXT[qualification.lastError] ?? "it didn't finish") : null;
  switch (qualification.status) {
    case "off":
      return <>Turned off.</>;
    case "not_run":
      return <>Not run: sent while it was turned off.</>;
    case "queued":
      return <>{reason ? `Queued: will try again (${reason}).` : "Queued: runs within a few minutes."}</>;
    case "running":
      return <>Running…</>;
    case "failed":
      return <>Failed: {reason ?? "it didn't finish"}.</>;
    case "done":
      return (
        <>
          Done
          {qualification.finishedAt ? (
            <>
              {" "}
              <Timestamp value={qualification.finishedAt} format="full" />
            </>
          ) : null}
          <span className="text-text-muted">
            {" "}
            · {qualification.model} · prompts {qualification.promptVersion}
          </span>
        </>
      );
  }
}

/** The "AI qualification" row: where it is, and Re-run for those who may (feedback.qualify). */
export function QualificationStatus({
  qualification,
  canRerun,
  busy,
  onRerun,
}: {
  qualification: SubmissionQualification;
  canRerun: boolean;
  busy: boolean;
  onRerun: () => void;
}) {
  const rerunnable = canRerun && (qualification.status === "done" || qualification.status === "failed" || qualification.status === "not_run");
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-2 px-2 py-1 text-body text-text-primary">
      <span data-qualification-status={qualification.status}>
        <StatusText qualification={qualification} />
      </span>
      {rerunnable ? (
        <AdminButton icon="restart_alt" disabled={busy} onClick={onRerun}>
          {qualification.status === "not_run" ? "Run qualification" : "Re-run qualification"}
        </AdminButton>
      ) : null}
    </div>
  );
}

/** Accepting a suggestion, where it can be accepted. */
export interface SuggestionAccept {
  /** The field already holds it. */
  accepted: boolean;
  /** The viewer may accept it (feedback.update). */
  allowed: boolean;
  disabled: boolean;
  /** Names the action for screen readers; starts with the button's text ("Accept the AI significance score: 6.5"). */
  label: string;
  actionText?: string;
  onAccept: () => void;
}

/**
 * One AI suggestion under a field: "AI suggests: <value>", its reason, and Accept when it can be accepted (the
 * routing suggestion can't: it is shown only).
 */
export function Suggestion({ value, reason, accept }: { value: ReactNode; reason?: string | null; accept?: SuggestionAccept }) {
  return (
    <div data-suggestion className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1 text-meta text-text-muted">
      {/* The icon inside the text, so a narrow row wraps them together. */}
      <span>
        <AdminIcon name="lightbulb" className="mr-1 inline align-text-bottom" />
        AI suggests <span className="font-bold text-text-primary">{value}</span>
        {reason ? <> — {reason}</> : null}
      </span>
      {accept?.accepted ? (
        <span className="inline-flex items-center gap-1 text-text-primary">
          <AdminIcon name="check_circle" />
          Accepted
        </span>
      ) : accept?.allowed ? (
        <AdminButton icon="check_circle" aria-label={accept.label} disabled={accept.disabled} onClick={accept.onAccept}>
          {accept.actionText ?? "Accept"}
        </AdminButton>
      ) : null}
    </div>
  );
}
