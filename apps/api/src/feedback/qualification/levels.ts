import type { SubmissionKind } from "../feedback.schema.js";

/**
 * The two 0–10 scales of the AI significance score (ADR 025), in one place: the prompts give them to the model,
 * and the record shows the level's name next to the score. An issue is scored on severity, a feedback on
 * significance. The labels, descriptions and guidance are the client's, word for word (Notion "AI prompts", the
 * "Score ladder" tables of Issue severity and Feedback significance, 2026-12-03). Edit them here, and bump the
 * prompt version (prompts/index.ts) so results say which text they used.
 */
export interface ScoreLevel {
  score: number;
  name: string;
  description: string;
}

/** The client's guidance above both ladders. */
export const LADDER_GUIDANCE =
  "These descriptions are guidance for assessing the reported impact or significance; scope, seriousness and evidence should be considered together. A lack of evidence is not a score of zero.";

export const ISSUE_SEVERITY: readonly ScoreLevel[] = [
  { score: 0, name: "Negligible", description: "No meaningful effect on use, rights, data or operations is evident." },
  { score: 1, name: "Insignificant", description: "A barely perceptible inconvenience with no meaningful disruption." },
  { score: 2, name: "Minor", description: "A small, limited inconvenience; the affected activity remains straightforward." },
  { score: 3, name: "Noticeable", description: "A clear inconvenience that slightly disrupts an activity, with an easy workaround." },
  { score: 4, name: "Meaningful", description: "A limited issue causes a tangible disruption or concern, though the affected activity remains possible." },
  { score: 5, name: "Important", description: "The issue materially disrupts an activity or creates a substantive risk; a workaround may be needed." },
  { score: 6, name: "Major", description: "The issue seriously impairs an important activity or creates substantial potential harm." },
  {
    score: 7,
    name: "High-impact",
    description:
      "The issue substantially disrupts important activities or creates significant potential harm, affecting a meaningful part of the platform or its participants.",
  },
  {
    score: 8,
    name: "Severe",
    description:
      "The issue prevents an important activity or creates a serious risk to participants, data, rights or operations; the impact is substantial even if confined to a limited group.",
  },
  {
    score: 9,
    name: "Critical",
    description: "The issue causes or credibly threatens very serious harm or failure of essential functions, privacy, security or governance.",
  },
  {
    score: 10,
    name: "Exceptional",
    description:
      "The issue causes or credibly threatens exceptionally serious harm or disruption to essential functions, rights, privacy or the integrity of the platform.",
  },
];

export const FEEDBACK_SIGNIFICANCE: readonly ScoreLevel[] = [
  { score: 0, name: "Negligible", description: "The feedback has no identifiable relevance or practical implication for the platform." },
  { score: 1, name: "Very low", description: "The feedback suggests a barely consequential observation or improvement." },
  { score: 2, name: "Low", description: "The feedback identifies a small, limited improvement or concern." },
  { score: 3, name: "Modest", description: "The feedback offers a useful observation with a limited effect on the affected experience." },
  { score: 4, name: "Fair", description: "The feedback identifies a clear improvement or concern with a meaningful but contained effect." },
  { score: 5, name: "Moderate", description: "The feedback addresses a substantive concern or opportunity relevant to an identifiable activity or group." },
  { score: 6, name: "Good", description: "The feedback points to a significant improvement or concern affecting an important experience or need." },
  { score: 7, name: "Strong", description: "The feedback identifies a substantial opportunity or concern with potentially broad or deep effects." },
  {
    score: 8,
    name: "Excellent",
    description: "The feedback addresses a major need or opportunity with a strong potential effect on the platform or participants.",
  },
  {
    score: 9,
    name: "Outstanding",
    description: "The feedback identifies an unusually significant opportunity or concern with potentially far-reaching effects.",
  },
  {
    score: 10,
    name: "Exceptional",
    description: "The feedback addresses an exceptionally consequential opportunity or concern for the platform, its participants or its principles.",
  },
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
