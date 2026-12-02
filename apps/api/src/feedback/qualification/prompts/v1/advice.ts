/**
 * Prompt v1 — Advice (keep, reclassify, discard): from the client's "AI comment" purpose ("Specify if the submission
 * should be requalified"). A section of its own, pending the client's answer, so it can be removed on its own.
 */
export const ADVICE = `## advice

Advise what to do with the submission as a whole:
- "keep": it is a genuine submission of the kind it was sent as;
- "feedback": it was sent as an issue but is a suggestion or opinion;
- "issue": it was sent as feedback but reports something broken;
- "discard": it is spam, empty, abusive, or otherwise not usable; name why in "discardReason": "spam", "empty", "abusive" or "other".

Return "advice": {"advice": <keep, feedback, issue or discard>, "discardReason": <only with discard, else null>}.

Examples:
- Feedback, "The donate button does nothing when I press it." → {"advice": "issue", "discardReason": null}
- Issue, "Visit my shop for the best prices!!! www.example.com" → {"advice": "discard", "discardReason": "spam"}
- Feedback, "test" → {"advice": "discard", "discardReason": "empty"}`;
