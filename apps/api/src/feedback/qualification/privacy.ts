/**
 * What may leave for the AI provider (ADR 025): the submission text without email addresses or phone numbers,
 * and the source page's path without its query string. The stored submission is never changed.
 */

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/**
 * A phone number: an optional +, then 9 to 15 digits with spaces, dots, dashes or brackets between them (a Swiss
 * mobile is 10, with +41 11). Dates (2026-12-02: 8 digits), years, amounts and submission numbers stay; a longer
 * reference number is removed too, which errs on the safe side.
 */
const PHONE = /(?<![\p{L}\p{N}])\+?\(?\d(?:[\s.()-]{0,2}\d){8,14}(?![\p{L}\p{N}])/gu;

export const EMAIL_PLACEHOLDER = "[email removed]";
export const PHONE_PLACEHOLDER = "[phone removed]";

export function stripPersonalDetails(text: string): string {
  return text.replace(EMAIL, EMAIL_PLACEHOLDER).replace(PHONE, PHONE_PLACEHOLDER);
}

/** "/treasury?year=2026#top" → "/treasury"; null stays null. */
export function sourcePath(sourcePage: string | null): string | null {
  if (!sourcePage) return null;
  const path = sourcePage.split(/[?#]/, 1)[0];
  return path || "/";
}
