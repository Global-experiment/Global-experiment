"use client";

import type { DiscardReason, QualificationAdvice, Submission } from "../api/types";
import { PropertyRow, ReadOnlyValue } from "../ui/RecordForm";
import { Suggestion } from "./QualificationParts";

/**
 * The AI qualification's advice on a submission (ADR 025): keep it, make it a feedback or an issue, or discard it
 * (with a reason), with Apply. Pending the client's answer, it is one block of its own: removing the advice
 * removes this file and its one line in FeedbackRecord.
 */

const ADVICE_LABEL: Record<QualificationAdvice, string> = {
  keep: "Keep as is",
  feedback: "Make it a feedback",
  issue: "Make it an issue",
  discard: "Discard",
};

const DISCARD_LABEL: Record<DiscardReason, string> = { spam: "spam", empty: "empty text", abusive: "abusive", other: "not usable" };

export const adviceText = (advice: QualificationAdvice, reason: DiscardReason | null) =>
  advice === "discard" && reason ? `${ADVICE_LABEL.discard} (${DISCARD_LABEL[reason]})` : ADVICE_LABEL[advice];

export function AiAdvice({ submission, canApply, disabled, onApply }: { submission: Submission; canApply: boolean; disabled: boolean; onApply: () => void }) {
  const { advice, discardReason } = submission.qualification;
  const applied = advice === "discard" ? submission.status?.key === "discarded" : advice === submission.kind;
  return (
    <PropertyRow icon="select" label="AI advice">
      {advice ? (
        <Suggestion
          value={adviceText(advice, discardReason)}
          accepted={applied}
          canAccept={canApply && advice !== "keep"}
          disabled={disabled}
          actionText="Apply"
          acceptLabel={`Apply the AI advice: ${adviceText(advice, discardReason)}`}
          onAccept={onApply}
        />
      ) : (
        <ReadOnlyValue>—</ReadOnlyValue>
      )}
    </PropertyRow>
  );
}
