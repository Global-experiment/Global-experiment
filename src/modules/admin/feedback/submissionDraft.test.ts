import { describe, expect, it } from "vitest";
import type { FeedbackOptions, Submission } from "../api/types";
import { formatScore, patchFor, submissionDraftErrors, toDraft, withKind } from "./submissionDraft";

// Test fixtures only.
const OPTIONS: FeedbackOptions = {
  kinds: [
    { key: "feedback", label: "Feedback" },
    { key: "issue", label: "Issue" },
  ],
  types: [
    { key: "enhancement", label: "Enhancement", kind: "feedback", description: "" },
    { key: "visual_bug", label: "Visual bug", kind: "issue", description: "" },
  ],
  statuses: [
    { key: "roadmap_item", label: "Roadmap item" },
    { key: "discarded", label: "Discarded" },
  ],
};

const submission = (extra: Partial<Submission> = {}): Submission => ({
  id: "11111111-1111-4111-8111-111111111111",
  number: 7,
  kind: "feedback",
  body: "Add a shortcut to search.",
  sourcePage: null,
  locale: null,
  submittedAt: "2026-11-30T10:00:00.000Z",
  externalSubmissionId: null,
  translation: null,
  botScore: null,
  aiSignificanceScore: null,
  aiComment: null,
  aiNote: null,
  types: [
    { key: "feature_request", label: "Feature request" },
    { key: "enhancement", label: "Enhancement" },
  ],
  status: null,
  expertise: [{ id: "e1", name: "UX research" }],
  significanceScore: 8.2,
  decisionComment: null,
  updatedAt: "2026-11-30T10:00:00.000Z",
  archivedAt: null,
  qualification: {
    status: "off",
    run: null,
    attempts: 0,
    finishedAt: null,
    lastError: null,
    promptVersion: null,
    model: null,
    advice: null,
    discardReason: null,
    expertise: [],
    significanceLevel: null,
  },
  ...extra,
});

describe("a submission's draft", () => {
  it("starts from the record and sends nothing while unchanged", () => {
    const base = toDraft(submission());
    expect(base).toEqual({
      kind: "feedback",
      typeKeys: ["feature_request", "enhancement"],
      statusKey: "",
      expertise: [{ id: "e1", label: "UX research" }],
      significanceScore: "8.2",
      decisionComment: "",
    });
    expect(patchFor(base, base)).toEqual({});
    // The same score typed differently is no change.
    expect(patchFor(base, { ...base, significanceScore: "8.20" })).toEqual({});
  });

  it("sends only what changed, empty values as null", () => {
    const base = toDraft(submission());
    const draft = { ...base, statusKey: "roadmap_item", significanceScore: "", decisionComment: "  Route to the roadmap.  ", expertise: [] };
    expect(patchFor(base, draft)).toEqual({ statusKey: "roadmap_item", significanceScore: null, decisionComment: "Route to the roadmap.", expertiseIds: [] });
    expect(patchFor({ ...base, statusKey: "discarded" }, base)).toEqual({ statusKey: null });
  });

  it("sends the whole set of types when one is added or removed, not when only the order differs", () => {
    const base = toDraft(submission());
    expect(patchFor(base, { ...base, typeKeys: ["enhancement", "feature_request"] })).toEqual({});
    expect(patchFor(base, { ...base, typeKeys: ["enhancement"] })).toEqual({ typeKeys: ["enhancement"] });
    expect(patchFor(base, { ...base, typeKeys: [] })).toEqual({ typeKeys: [] });
  });

  it("a new kind drops the types of the other kind, and sends both", () => {
    const base = toDraft(submission());
    const issue = withKind(base, "issue", OPTIONS);
    expect(issue).toMatchObject({ kind: "issue", typeKeys: [] });
    expect(patchFor(base, issue)).toEqual({ kind: "issue", typeKeys: [] });
    expect(withKind(base, "feedback", OPTIONS)).toBe(base);
  });

  it("checks the significance score with the API's rule", () => {
    for (const ok of ["", "0", "8.2", "10", "10.0", " 7 "]) expect(submissionDraftErrors({ significanceScore: ok }), ok).toEqual({});
    for (const bad of ["11", "8.25", "-1", "eight", "10.5"])
      expect(submissionDraftErrors({ significanceScore: bad }).significanceScore, bad).toMatch(/0 to 10/);
  });

  it("formats the scores as the Figma shows them", () => {
    expect(formatScore(8.2)).toBe("8.2");
    expect(formatScore(7)).toBe("7.0");
    expect(formatScore(null)).toBe("");
  });
});
