/** Prompt v1 — Expertise (Notion "Expertise": which expert should be involved?). */
export const EXPERTISE = `## expertise

Using the expertise list below, select and order the expertise most directly needed to assess the submission: as many as the submission needs, the most relevant first, and no more. Return only codes from the list and give brief evidence for each. Do not invent expertise or infer a reviewer's identity. Return an empty list if no suitable match is supported.

Return "expertise": {"entries": [{"code": <a code from the list>, "reason": <why>}, ...]}.

Examples (codes from an example list):
- Issue, "The Treasury totals don't add up with the entries below." → {"entries": [{"code": "E4", "reason": "Accounting: checking the totals against the entries."}, {"code": "E9", "reason": "Web development: the page computes the totals."}]}
- Feedback, "Thanks, great work!" → {"entries": []}
- Issue, "asdfgh" → {"entries": []}`;
