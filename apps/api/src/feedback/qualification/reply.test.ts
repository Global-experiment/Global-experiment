import { describe, expect, it } from "vitest";
import { oneDecimal, parseReply, type QualificationField, type ReplyContext } from "./reply.js";

const context: ReplyContext = { typeKeys: ["functional_bug", "crash"], expertiseCodes: ["E1", "E2", "E3", "E4"] };
const all: QualificationField[] = ["translation", "type", "significance", "comment", "expertise"];
const valid = {
  translation: { result: "translated", text: "The menu doesn't open." },
  type: { key: "functional_bug", reason: "A control doesn't respond." },
  significance: { score: 6.5, reason: "Major for the visitors who use the menu." },
  comment: { text: "A broken menu; worth reproducing.", advice: "keep", discardReason: null, reason: "A genuine issue." },
  expertise: { entries: [{ code: "E2", reason: "Front-end work." }] },
};
const parse = (reply: object, fields = all) => parseReply(JSON.stringify(reply), fields, context);

describe("parseReply", () => {
  it("accepts a reply in the format, with every field asked", () => {
    expect(parse(valid)).toEqual(valid);
    expect(parse({ translation: valid.translation }, ["translation"])).toEqual({ translation: valid.translation });
  });

  it("refuses text that isn't JSON, a missing field, or an extra one", () => {
    expect(parseReply("Sure! Here is the JSON: {}", all, context)).toBeNull();
    expect(parse({ ...valid, expertise: undefined })).toBeNull();
    expect(parse({ ...valid, mood: "happy" })).toBeNull();
  });

  it.each([
    ["a score over 10", { significance: { score: 10.5, reason: "x" } }],
    ["a negative score", { significance: { score: -1, reason: "x" } }],
    ["a comment over 500 characters", { comment: { ...valid.comment, text: "x".repeat(501) } }],
    ["a reason over 300 characters", { type: { key: "crash", reason: "x".repeat(301) } }],
    ["a type of another kind", { type: { key: "feature_request", reason: "x" } }],
    ["an unknown advice", { comment: { ...valid.comment, advice: "delete" } }],
    ["a discard without its reason", { comment: { ...valid.comment, advice: "discard", discardReason: null } }],
    ["a discard reason without a discard", { comment: { ...valid.comment, discardReason: "spam" } }],
    ["four expertise", { expertise: { entries: ["E1", "E2", "E3", "E4"].map((code) => ({ code, reason: "x" })) } }],
    ["an expertise code that wasn't sent", { expertise: { entries: [{ code: "E9", reason: "x" }] } }],
    [
      "the same expertise twice",
      {
        expertise: {
          entries: [
            { code: "E1", reason: "x" },
            { code: "E1", reason: "y" },
          ],
        },
      },
    ],
    ["a translation without its text", { translation: { result: "translated", text: null } }],
    ["a text with 'already English'", { translation: { result: "already_english", text: "Hello" } }],
  ])("refuses %s", (_name, change) => {
    expect(parse({ ...valid, ...change })).toBeNull();
  });

  it("accepts the unavailable answers: no type, no score, no comment, no expertise", () => {
    const empty = {
      translation: { result: "unavailable", text: null },
      type: { key: null, reason: "Spam." },
      significance: { score: null, reason: "Nothing to assess." },
      comment: { text: null, advice: "discard", discardReason: "spam", reason: "Advertising." },
      expertise: { entries: [] },
    };
    expect(parse(empty)).toEqual(empty);
  });
});

describe("oneDecimal", () => {
  it("keeps one decimal", () => {
    expect([oneDecimal(7.46), oneDecimal(7.44), oneDecimal(10), oneDecimal(0.05)]).toEqual([7.5, 7.4, 10, 0.1]);
  });
});
