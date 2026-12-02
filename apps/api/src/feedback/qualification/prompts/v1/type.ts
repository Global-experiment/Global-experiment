/**
 * Prompt v1 — Type (Notion "Issue type" and "Feedback type"): one type of the submission's kind, where the
 * client's draft allowed several (ADR 025: the admin's type is one).
 */
export const TYPE = `## type

Choose the one supported type, from the list below, that best describes the submission. Choose only supported types, and return null if evidence is insufficient. The visitor's own picks are a hint: keep to them unless the text clearly says otherwise. For an issue, treat a reported vulnerability as an allegation, not a verified finding.

Return "type": {"key": <one key from the list, or null>, "reason": <why>}.

Examples:
- Issue, "The language menu does not open when I click it." → {"key": "functional_bug", "reason": "A control does not respond: something doesn't work as it should."}
- Feedback, "It would help to export the Treasury table as a spreadsheet." → {"key": "feature_request", "reason": "Asks for a new capability: exporting the table."}
- Feedback, "Buy cheap watches at www.example.com" → {"key": null, "reason": "Advertising unrelated to the website."}`;
