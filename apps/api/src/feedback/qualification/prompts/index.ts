import type { SubmissionKind } from "../../feedback.schema.js";
import { LADDER_GUIDANCE, LEVELS, SCALE_NAMES } from "../levels.js";
import type { QualificationField } from "../reply.js";
import { ADVICE } from "./v1/advice.js";
import { COMMENT } from "./v1/comment.js";
import { EXPERTISE } from "./v1/expertise.js";
import { SHARED_RULES } from "./v1/shared.js";
import { SIGNIFICANCE } from "./v1/significance.js";
import { TRANSLATION } from "./v1/translation.js";

/**
 * The prompts of the AI qualification (ADR 025). A change of wording, of the levels (levels.ts) or of the examples
 * is a new version: copy v1/ to v2/, edit, and point this file at it. Every result records the version it used.
 */
export const PROMPT_VERSION = "v1";

const SECTIONS: Record<QualificationField, string> = {
  translation: TRANSLATION,
  significance: SIGNIFICANCE,
  comment: COMMENT,
  advice: ADVICE,
  expertise: EXPERTISE,
};

export interface PromptInput {
  fields: readonly QualificationField[];
  kind: SubmissionKind;
  /** The types of the submission's kind. */
  types: readonly { key: string; label: string; description: string }[];
  /** The active expertise entries, each under a short code ("E1"). */
  expertise: readonly { code: string; label: string }[];
  /** The submission text, personal details already removed. */
  text: string;
  /** The labels of the record's types: the visitor's picks until an admin changes them (OPS-20/21). */
  recordTypes: readonly string[];
  sourcePath: string | null;
  locale: string | null;
}

export function buildPrompt(input: PromptInput): { system: string; user: string } {
  const kindName = input.kind === "issue" ? "Issue" : "Feedback";
  const parts = [SHARED_RULES, ...input.fields.map((field) => SECTIONS[field])];
  // The comment gives the AI's opinion on the type: it reads the kind's list.
  if (input.fields.includes("comment")) {
    parts.push(
      `## ${kindName} types (key: label — description)\n${input.types.map((type) => `- ${type.key}: ${type.label} — ${type.description}`).join("\n")}`,
    );
  }
  if (input.fields.includes("significance")) {
    const levels = LEVELS[input.kind].map((level) => `- ${level.score} ${level.name}: ${level.description}`).join("\n");
    parts.push(`## Scale: ${SCALE_NAMES[input.kind]} (0–10)\n${LADDER_GUIDANCE}\n${levels}`);
  }
  if (input.fields.includes("expertise")) {
    parts.push(`## Expertise list (code: domain › field › expertise)\n${input.expertise.map((entry) => `- ${entry.code}: ${entry.label}`).join("\n")}`);
  }
  const context = [
    `Sent as: ${kindName}`,
    `${kindName} types: ${input.recordTypes.length > 0 ? input.recordTypes.join(", ") : "none"}`,
    `Source page: ${input.sourcePath ?? "unknown"}`,
    `Locale: ${input.locale ?? "unknown"}`,
  ];
  return {
    system: parts.join("\n\n"),
    // The text can't close the tag it sits in.
    user: `${context.join("\n")}\n\n<submission>\n${input.text.replace(/<\/?submission>/gi, "[tag removed]")}\n</submission>`,
  };
}
