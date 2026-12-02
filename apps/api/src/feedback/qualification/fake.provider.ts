import type { ProviderFailure, ProviderRequest, QualificationProvider } from "./provider.js";
import type { QualificationReply } from "./reply.js";

/**
 * A scripted answer: a reply object (sent as JSON), raw text (e.g. an invalid reply), a failure to throw, or an
 * answer that comes only when a test releases it (a slow provider).
 */
export type FakeAnswer = { reply: QualificationReply } | { text: string } | { failure: ProviderFailure } | { held: Promise<FakeAnswer> };

/**
 * The provider of the tests and the browser tests (AI_QUALIFICATION_FIXTURE, NODE_ENV=test only): never calls
 * anyone. Unless a test scripts its next answers, it answers a valid reply built from the request: the first type
 * of the kind, a score of 6.5, a comment, "keep", and the first two expertise codes. It keeps the requests, so a
 * test can check what would have been sent.
 */
export class FakeQualificationProvider implements QualificationProvider {
  readonly requests: ProviderRequest[] = [];
  private readonly script: FakeAnswer[] = [];

  /** The next answers, in order; after them, the default valid reply. */
  answer(...answers: FakeAnswer[]): void {
    this.script.push(...answers);
  }

  reset(): void {
    this.requests.length = 0;
    this.script.length = 0;
  }

  async complete(request: ProviderRequest): Promise<string> {
    this.requests.push(request);
    let next = this.script.shift();
    while (next && "held" in next) next = await next.held;
    if (next && "failure" in next) throw next.failure;
    if (next && "text" in next) return next.text;
    const reply = next?.reply ?? defaultReply(request);
    return JSON.stringify(Object.fromEntries(request.fields.map((field) => [field, reply[field]])));
  }
}

export function defaultReply(request: Pick<ProviderRequest, "context">): Required<QualificationReply> {
  const [first] = request.context.typeKeys;
  return {
    translation: { result: "already_english", text: null },
    type: { key: first, reason: "The text describes this kind of submission." },
    significance: { score: 6.5, reason: "Good: a concrete point that helps a main task." },
    comment: { text: "A clear, genuine submission; worth a look by the team.", advice: "keep", discardReason: null, reason: "Sent as the right kind." },
    expertise: {
      entries: request.context.expertiseCodes.slice(0, 2).map((code) => ({ code, reason: "Needed to assess the point raised." })),
    },
  };
}
