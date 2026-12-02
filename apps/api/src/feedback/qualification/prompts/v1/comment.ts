import { AI_COMMENT_LIMIT } from "../../../feedback.schema.js";

/**
 * Prompt v1 — AI comment (Notion "AI comment": a suggested assessment). It also carries the AI's opinion on the
 * submission's kind and type: the client wants no separate type suggestion (2026-12-02).
 */
export const COMMENT = `## comment

Write a short proposed review comment explaining the assessment and its evidence. Clearly identify uncertainty, do not claim independent verification, and avoid unnecessary personal information. This is an AI suggestion distinct from an admin's decision comment and any public comment; it requires review before any publication.

In the comment, also say whether the submission is the kind it was sent as (a feedback or an issue), and which type from the list below fits it best, in plain words (for example "Looks like a functional bug rather than a visual one."). Name at most one type.

Return "comment": {"text": <at most ${AI_COMMENT_LIMIT} characters, or null when there is nothing to say>}.

Examples:
- Issue, "The language menu does not open when I click it." → {"text": "A control that doesn't respond: an issue, best typed as a functional bug. Not reproduced; worth checking on the reported page."}
- Feedback, "The donate button does nothing when I press it." → {"text": "Reports a broken button, so it reads as an issue (functional bug) rather than a feedback. Not reproduced."}
- Feedback, "Buy cheap watches at www.example.com" → {"text": "Advertising unrelated to the website: no type fits."}`;
