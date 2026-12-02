/**
 * Prompt v1 — Significance (Notion "Issue severity" and "Feedback significance"): one score, on the scale of the
 * submission's kind (levels.ts).
 */
export const SIGNIFICANCE = `## significance

Assess the submission on the 0–10 scale below. For an issue, consider the stated impact, extent and potential harm, and distinguish claims from verified facts. For a feedback, consider the stated impact and who may benefit, without inventing evidence or population size.

Return "significance": {"score": <0 to 10, at most one decimal, or null>}. Use null when there is not enough to judge: a lack of evidence is never a score of 0.

Examples:
- Issue, "Every amount on the Treasury page shows 0 since this morning." → {"score": 8} (Severe: data shown wrongly on a key public page, for every visitor)
- Feedback, "Maybe a darker blue for links?" → {"score": 2} (Low: a personal preference with little effect on others)
- Issue, "." → {"score": null} (empty text: nothing to assess)`;
