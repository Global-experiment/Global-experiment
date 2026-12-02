import type { z } from "zod";
import type { QualificationError } from "../feedback.schema.js";
import type { QualificationField, ReplyContext } from "./reply.js";

/**
 * The AI provider behind the qualification (ADR 025, overview §3.5): one request in, the reply's text out.
 * Validating the reply is the caller's job, so every provider (and the tests' fake) goes through the same check.
 */
export const QUALIFICATION_PROVIDER = Symbol("QUALIFICATION_PROVIDER");

export interface ProviderRequest {
  model: string;
  system: string;
  /** The submission and its context, as the user message. */
  user: string;
  /** The reply format, for the provider's structured output. */
  schema: z.ZodType;
  /** What the format asks, and the keys and codes it allows (the fake provider answers from these). */
  fields: readonly QualificationField[];
  context: ReplyContext;
  timeoutMs: number;
}

export interface QualificationProvider {
  /** The reply's text. Throws a ProviderFailure (never with the submission's text or the reply in its message). */
  complete(request: ProviderRequest): Promise<string>;
}

/** Errors worth another attempt; the others fail the run at once (a bad key, a refused or rejected request). */
const RETRYABLE: ReadonlySet<QualificationError> = new Set(["timeout", "rate_limited", "provider_unavailable", "invalid_reply", "interrupted"]);

export class ProviderFailure extends Error {
  readonly retryable: boolean;

  constructor(readonly code: QualificationError) {
    super(`AI qualification failed: ${code}`);
    this.name = "ProviderFailure";
    this.retryable = RETRYABLE.has(code);
  }
}
