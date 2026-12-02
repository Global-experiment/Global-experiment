"use client";

import type { DiscardReason, QualificationAdvice, Submission } from "../api/types";
import { PropertyRow, ReadOnlyValue } from "../ui/RecordForm";
import { Suggestion } from "./QualificationParts";

/**
 * The AI qualification's routing suggestion (ADR 025): keep, move to feedback, move to issue, or discard (with the
 * reason). Read-only (client, 2026-12-03): nothing applies it; the admin changes the kind by hand, and "Sent as"
 * always shows what the visitor chose. One block of its own: removing the suggestion removes this file, its line in
 * FeedbackRecord and its column and filter in FeedbackList.
 */

export const ROUTING_LABEL: Record<QualificationAdvice, string> = {
  keep: "Keep",
  feedback: "Move to feedback",
  issue: "Move to issue",
  discard: "Discard",
};

const DISCARD_LABEL: Record<DiscardReason, string> = { spam: "spam", empty: "empty text", abusive: "abusive", other: "not usable" };

export const routingText = (advice: QualificationAdvice, reason: DiscardReason | null) =>
  advice === "discard" && reason ? `${ROUTING_LABEL.discard} (${DISCARD_LABEL[reason]})` : ROUTING_LABEL[advice];

export function AiRouting({ submission }: { submission: Submission }) {
  const { advice, discardReason } = submission.qualification;
  return (
    <PropertyRow icon="select" label="AI routing suggestion">
      {advice ? <Suggestion value={routingText(advice, discardReason)} /> : <ReadOnlyValue>—</ReadOnlyValue>}
    </PropertyRow>
  );
}
