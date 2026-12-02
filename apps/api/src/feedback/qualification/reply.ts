import { z } from "zod";
import { AI_COMMENT_LIMIT, DISCARD_REASONS, QUALIFICATION_ADVICE } from "../feedback.schema.js";
import { TRANSLATION_PREFIX } from "./prompts/v1/translation.js";

/**
 * The one reply format of every field (ADR 025). The provider's structured output follows it, and every reply is
 * validated again here: a reply that doesn't match is a failed attempt, and nothing of it is stored.
 */

/** `advice` is a field of its own, so it can be removed on its own (pending the client). */
export const QUALIFICATION_FIELDS = ["translation", "significance", "comment", "advice", "expertise"] as const;
export type QualificationField = (typeof QUALIFICATION_FIELDS)[number];

/** The longest reason kept for a suggested expertise (shown next to it on the record). */
export const REASON_LIMIT = 300;

const reason = z.string().trim().min(1).max(REASON_LIMIT);

export interface ReplyContext {
  /** The codes of the expertise list sent ("E1", "E2"…); empty when no expertise is active. */
  expertiseCodes: readonly string[];
}

function fieldSchemas(context: ReplyContext) {
  const codes = context.expertiseCodes.length > 0 ? z.enum(context.expertiseCodes as [string, ...string[]]) : z.never();
  return {
    translation: z
      .strictObject({
        result: z.enum(["translated", "already_english", "unavailable"]),
        // A submission is at most 5,000 characters; its translation may run a little longer.
        text: z.string().trim().min(1).max(20_000).nullable(),
      })
      .refine((value) => (value.result === "translated") === (value.text !== null), "A translation comes with its text, and only then.")
      // The client's rule: a translation says which language it comes from.
      .refine((value) => value.text === null || value.text.startsWith(TRANSLATION_PREFIX), "A translation starts with the language it comes from."),
    significance: z.strictObject({ score: z.number().min(0).max(10).nullable() }),
    comment: z.strictObject({ text: z.string().trim().min(1).max(AI_COMMENT_LIMIT).nullable() }),
    advice: z
      .strictObject({ advice: z.enum(QUALIFICATION_ADVICE), discardReason: z.enum(DISCARD_REASONS).nullable() })
      .refine((value) => (value.advice === "discard") === (value.discardReason !== null), "A discard names its reason, and only a discard."),
    // As many as the submission needs, in order (no cap: client, 2026-12-02).
    expertise: z
      .strictObject({ entries: z.array(z.strictObject({ code: codes, reason })) })
      .refine((value) => new Set(value.entries.map((entry) => entry.code)).size === value.entries.length, "Each expertise once."),
  };
}

type FieldSchemas = ReturnType<typeof fieldSchemas>;
export type FieldReply<Field extends QualificationField> = z.output<FieldSchemas[Field]>;
export type QualificationReply = { [Field in QualificationField]?: FieldReply<Field> };

/** The reply format of one request: the fields it asks, each required. */
export function replySchema(fields: readonly QualificationField[], context: ReplyContext) {
  const all = fieldSchemas(context);
  return z.strictObject(Object.fromEntries(fields.map((field) => [field, all[field]])) as Partial<FieldSchemas>);
}

/** The reply text as JSON, validated; null when it is not JSON or doesn't match (an invalid reply). */
export function parseReply(text: string, fields: readonly QualificationField[], context: ReplyContext): QualificationReply | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const result = replySchema(fields, context).safeParse(json);
  if (!result.success) return null;
  for (const field of fields) if (!(field in result.data)) return null;
  return result.data as QualificationReply;
}

/** 7.46 → 7.5: the score column keeps one decimal. */
export const oneDecimal = (score: number) => Math.round(score * 10) / 10;
