import { describe, expect, it } from "vitest";
import { AI_COMMENT_LIMIT } from "../feedback.schema.js";
import { oneDecimal, parseReply, type QualificationField, type ReplyContext } from "./reply.js";

const context: ReplyContext = { expertiseCodes: ["E1", "E2", "E3", "E4", "E5"] };
const all: QualificationField[] = ["translation", "significance", "comment", "advice", "expertise"];
const valid = {
  translation: { result: "translated", text: "Translated from French: The menu doesn't open." },
  significance: { score: 6.5 },
  comment: { text: "A broken menu: an issue, best typed as a functional bug." },
  advice: { advice: "keep", discardReason: null },
  expertise: { entries: [{ code: "E2", reason: "Front-end work." }] },
};
const parse = (reply: object, fields = all) => parseReply(JSON.stringify(reply), fields, context);

describe("parseReply", () => {
  it("accepts a reply in the format, with every field asked", () => {
    expect(parse(valid)).toEqual(valid);
    expect(parse({ translation: valid.translation }, ["translation"])).toEqual({ translation: valid.translation });
  });

  it("refuses text that isn't JSON, a missing field, or an extra one (no type suggestion)", () => {
    expect(parseReply("Sure! Here is the JSON: {}", all, context)).toBeNull();
    expect(parse({ ...valid, expertise: undefined })).toBeNull();
    expect(parse({ ...valid, type: { key: "crash" } })).toBeNull();
  });

  it("keeps the comment within the one limit, and accepts any number of expertise", () => {
    expect(AI_COMMENT_LIMIT).toBe(3000);
    expect(parse({ ...valid, comment: { text: "x".repeat(AI_COMMENT_LIMIT) } })).not.toBeNull();
    expect(parse({ ...valid, comment: { text: "x".repeat(AI_COMMENT_LIMIT + 1) } })).toBeNull();
    const five = { entries: ["E5", "E4", "E3", "E2", "E1"].map((code) => ({ code, reason: "x" })) };
    expect(parse({ ...valid, expertise: five })?.expertise).toEqual(five);
  });

  it.each([
    ["a score over 10", { significance: { score: 10.5 } }],
    ["a negative score", { significance: { score: -1 } }],
    ["an expertise reason over 300 characters", { expertise: { entries: [{ code: "E1", reason: "x".repeat(301) }] } }],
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
    ["a translation that doesn't name its language", { translation: { result: "translated", text: "The menu doesn't open." } }],
    ["a text with 'already English'", { translation: { result: "already_english", text: "Hello" } }],
  ])("refuses %s", (_name, change) => {
    expect(parse({ ...valid, ...change })).toBeNull();
  });

  it("accepts the unavailable answers: no translation, no score, no comment, no expertise", () => {
    const empty = {
      translation: { result: "unavailable", text: null },
      significance: { score: null },
      comment: { text: null },
      advice: { advice: "discard", discardReason: "spam" },
      expertise: { entries: [] },
    };
    expect(parse(empty)).toEqual(empty);
  });
});

describe("parseReply — advice (pending the client)", () => {
  it.each([
    ["a discard without its reason", { advice: "discard", discardReason: null }],
    ["a discard reason without a discard", { advice: "keep", discardReason: "spam" }],
    ["an unknown advice", { advice: "delete", discardReason: null }],
  ])("refuses %s", (_name, advice) => {
    expect(parse({ ...valid, advice })).toBeNull();
  });
});

describe("oneDecimal", () => {
  it("keeps one decimal", () => {
    expect([oneDecimal(7.46), oneDecimal(7.44), oneDecimal(10), oneDecimal(0.05)]).toEqual([7.5, 7.4, 10, 0.1]);
  });
});
