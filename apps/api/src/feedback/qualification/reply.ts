import { z } from "zod";
import { DISCARD_REASONS, QUALIFICATION_ADVICE } from "../feedback.schema.js";

/**
 * The one reply format of every field (ADR 025). The provider's structured output follows it, and every reply is
 * validated again here: a reply that doesn't match is a failed attempt, and nothing of it is stored.
 */

export const QUALIFICATION_FIELDS = ["translation", "type", "significance", "comment", "expertise"] as const;
export type QualificationField = (typeof QUALIFICATION_FIELDS)[number];

/** The longest reason the note keeps per suggestion (5 fields × 300 stays well under the note's 5,000). */
export const REASON_LIMIT = 300;
export const COMMENT_LIMIT = 500;
export const EXPERTISE_SUGGESTIONS = 3;

const reason = z.string().trim().min(1).max(REASON_LIMIT);

export interface ReplyContext {
  /** The type keys of the submission's kind. */
  typeKeys: readonly [string, ...string[]];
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
      .refine((value) => (value.result === "translated") === (value.text !== null), "A translation comes with its text, and only then."),
    type: z.strictObject({ key: z.enum(context.typeKeys).nullable(), reason }),
    significance: z.strictObject({ score: z.number().min(0).max(10).nullable(), reason }),
    comment: z
      .strictObject({
        text: z.string().trim().min(1).max(COMMENT_LIMIT).nullable(),
        advice: z.enum(QUALIFICATION_ADVICE),
        discardReason: z.enum(DISCARD_REASONS).nullable(),
        reason,
      })
      .refine((value) => (value.advice === "discard") === (value.discardReason !== null), "A discard names its reason, and only a discard."),
    expertise: z
      .strictObject({ entries: z.array(z.strictObject({ code: codes, reason })).max(EXPERTISE_SUGGESTIONS) })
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
