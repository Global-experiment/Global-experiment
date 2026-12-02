import type { SubmissionKind } from "../feedback.schema.js";

/**
 * The two 0–10 scales of the AI significance score (ADR 025), in one place: the prompts give them to the model,
 * and the record shows the level's name next to the score. An issue is scored on severity, a feedback on
 * significance. The names are the client's (Notion "AI prompts"), with the duplicate "Critical" of the severity
 * scale fixed (8 Severe, 9 Urgent, 10 Critical). The descriptions are placeholders until the client confirms
 * them (Q7): edit the text here, and bump the prompt version (prompts/index.ts) so results say which text they
 * used.
 */
export interface ScoreLevel {
  score: number;
  name: string;
  description: string;
}

export const ISSUE_SEVERITY: readonly ScoreLevel[] = [
  { score: 0, name: "Negligible", description: "No visible effect on anyone." },
  { score: 1, name: "Insignificant", description: "A cosmetic detail few would notice." },
  { score: 2, name: "Minor", description: "A small flaw with an easy way around it." },
  { score: 3, name: "Noticeable", description: "Visible to many visitors, but nothing is blocked." },
  { score: 4, name: "Meaningful", description: "Makes a task harder for some visitors." },
  { score: 5, name: "Important", description: "Blocks a task for some visitors, or makes it unreliable." },
  { score: 6, name: "Major", description: "Blocks a main task for many visitors." },
  { score: 7, name: "High-impact", description: "Breaks a key page or feature, or affects trust in the data." },
  { score: 8, name: "Severe", description: "Data shown wrongly, or a possible security or privacy problem." },
  { score: 9, name: "Urgent", description: "Ongoing harm: lost data, money or exposed personal data." },
  { score: 10, name: "Critical", description: "The site or its data is unusable or unsafe for everyone." },
];

export const FEEDBACK_SIGNIFICANCE: readonly ScoreLevel[] = [
  { score: 0, name: "Negligible", description: "No usable point." },
  { score: 1, name: "Very low", description: "A passing remark with no clear suggestion." },
  { score: 2, name: "Low", description: "A personal preference with little effect on others." },
  { score: 3, name: "Modest", description: "A small improvement for a few visitors." },
  { score: 4, name: "Fair", description: "A reasonable improvement for some visitors." },
  { score: 5, name: "Moderate", description: "A clear improvement for many visitors." },
  { score: 6, name: "Good", description: "A well-argued idea that helps a main task." },
  { score: 7, name: "Strong", description: "A concrete idea with wide benefit for visitors or the experiment." },
  { score: 8, name: "Excellent", description: "A well-supported idea that changes how a key part works." },
  { score: 9, name: "Outstanding", description: "An idea that could shape the experiment's direction." },
  { score: 10, name: "Exceptional", description: "A rare, decisive contribution to the experiment." },
];

export const LEVELS: Record<SubmissionKind, readonly ScoreLevel[]> = { issue: ISSUE_SEVERITY, feedback: FEEDBACK_SIGNIFICANCE };

/** What the scale measures, for the prompt and the record. */
export const SCALE_NAMES: Record<SubmissionKind, string> = { issue: "issue severity", feedback: "feedback significance" };

/** The level a score falls in (7.4 → level 7), on the submission's kind; null without a score. */
export function levelName(kind: SubmissionKind, score: number | null): string | null {
  if (score === null) return null;
  const level = LEVELS[kind][Math.min(10, Math.max(0, Math.round(score)))];
  return level?.name ?? null;
}
