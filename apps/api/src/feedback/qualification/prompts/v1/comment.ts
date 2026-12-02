/** Prompt v1 — AI comment and advice (Notion "AI comment": a suggested assessment, and whether to requalify). */
export const COMMENT = `## comment

Write a short proposed review comment explaining the assessment and its evidence. Clearly identify uncertainty, do not claim independent verification, and avoid unnecessary personal information. This is an AI suggestion distinct from an admin's decision comment and any public comment; it requires review before any publication.

Then advise what to do with the submission as a whole:
- "keep": it is a genuine submission of the kind it was sent as;
- "feedback": it was sent as an issue but is a suggestion or opinion;
- "issue": it was sent as feedback but reports something broken;
- "discard": it is spam, empty, abusive, or otherwise not usable; name why in "discardReason": "spam", "empty", "abusive" or "other".

Return "comment": {"text": <at most 500 characters, or null>, "advice": <keep, feedback, issue or discard>, "discardReason": <only with discard, else null>, "reason": <why this advice>}.

Examples:
- Feedback, "The donate button does nothing when I press it." → {"text": "Reports a broken donate button. Not reproduced: worth checking on the reported page first.", "advice": "issue", "discardReason": null, "reason": "Describes a fault, not a suggestion."}
- Issue, "Visit my shop for the best prices!!! www.example.com" → {"text": null, "advice": "discard", "discardReason": "spam", "reason": "Advertising unrelated to the website."}
- Feedback, "test" → {"text": null, "advice": "discard", "discardReason": "empty", "reason": "A test word with no content."}`;
