import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ProviderFailure, type ProviderRequest, type QualificationProvider } from "./provider.js";

/** Enough for a 5,000-character translation and every other field's reply, with room to think briefly. */
const MAX_OUTPUT_TOKENS = 8000;

/**
 * Anthropic's Messages API through the official SDK (ADR 025). The key comes from the API's environment only.
 * The SDK's own retries are off: the qualification worker retries with its own backoff and records each attempt.
 */
export class AnthropicQualificationProvider implements QualificationProvider {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 0 });
  }

  async complete(request: ProviderRequest): Promise<string> {
    let message: Anthropic.Message;
    try {
      message = await this.client.messages.create(
        {
          model: request.model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: request.system,
          messages: [{ role: "user", content: request.user }],
          // A short classification: little thinking needed. The format constrains the reply to the schema.
          output_config: { effort: "low", format: zodOutputFormat(request.schema) },
        },
        { timeout: request.timeoutMs },
      );
    } catch (error) {
      throw new ProviderFailure(failureCode(error));
    }
    if (message.stop_reason === "refusal") throw new ProviderFailure("refused");
    // Cut short: the JSON is incomplete.
    if (message.stop_reason === "max_tokens") throw new ProviderFailure("invalid_reply");
    return message.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
  }
}

/** The SDK's error classes, most specific first; never their messages (they may echo the request). */
function failureCode(error: unknown): ProviderFailure["code"] {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (error instanceof Anthropic.APIConnectionError) return "provider_unavailable";
  if (error instanceof Anthropic.RateLimitError) return "rate_limited";
  if (error instanceof Anthropic.InternalServerError) return "provider_unavailable";
  if (error instanceof Anthropic.APIError) {
    const status = error.status ?? 0;
    return status === 408 || status === 409 || status >= 500 ? "provider_unavailable" : "provider_rejected";
  }
  return "provider_unavailable";
}
