/**
 * Prompt v1 — Translation (Notion "Translation": "Make submissions understandable to admins. Only translate to
 * english non-english content, and specify at the beginning of the translation “translated from Language”.").
 */
export const TRANSLATION_PREFIX = "Translated from ";

export const TRANSLATION = `## translation

Translate the submission into English while preserving meaning, tone, uncertainty and relevant technical terms. Do not add information. Keep the original text unchanged. Only translate content that isn't in English.

Return "translation": {"result": ..., "text": ...}:
- "translated" with the full English translation in "text", starting with "${TRANSLATION_PREFIX}<the language, in English>: " (keep "[email removed]" and "[phone removed]" as they are);
- "already_english" with "text": null when the submission is already in English (a few words in another language don't count);
- "unavailable" with "text": null when the language can't be understood.
The locale, when given, is the language of the website the visitor used: a hint, not proof of the text's language.

Examples:
- "Die Filter im Treasury vergessen das Jahr, wenn ich die Seite neu lade." → {"result": "translated", "text": "${TRANSLATION_PREFIX}German: The Treasury filters forget the year when I reload the page."}
- "The menu doesn't open on my phone." → {"result": "already_english", "text": null}
- "xqzt vvv lkj" → {"result": "unavailable", "text": null}`;
