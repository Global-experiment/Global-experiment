/**
 * Prompt v1 — Routing suggestion (keep, move to feedback, move to issue, discard): from the client's "AI comment"
 * purpose ("Specify if the submission should be requalified"). A suggestion only (client, 2026-12-03): nothing
 * applies it, and the kind and type stay what the visitor chose until an admin changes them. A section of its own,
 * so it can be removed on its own.
 */
export const ADVICE = `## advice

Suggest where the submission belongs. This is only shown to the admins; it changes nothing:
- "keep": it is a genuine submission of the kind it was sent as;
- "feedback": it was sent as an issue but is a suggestion or opinion (move to feedback);
- "issue": it was sent as feedback but reports something broken (move to issue);
- "discard": it is spam, empty, abusive, or otherwise not usable; name why in "discardReason": "spam", "empty", "abusive" or "other".

Return "advice": {"advice": <keep, feedback, issue or discard>, "discardReason": <only with discard, else null>}.

Examples:
- Feedback, "The donate button does nothing when I press it." → {"advice": "issue", "discardReason": null}
- Issue, "Visit my shop for the best prices!!! www.example.com" → {"advice": "discard", "discardReason": "spam"}
- Feedback, "test" → {"advice": "discard", "discardReason": "empty"}`;
