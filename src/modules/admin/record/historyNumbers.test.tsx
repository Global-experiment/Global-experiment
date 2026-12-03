import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HistoryItem } from "../api/types";
import { HistoryEvent } from "./HistoryFeed";

// Test fixtures only.
const scored = (before: number | null, after: number): HistoryItem => ({
  id: "event:2",
  kind: "event",
  action: "updated",
  occurredAt: "2026-12-01T10:00:00.000Z",
  actor: { type: "admin", label: "Rootadmin", picture: null },
  changes: [{ field: "significanceScore", label: "Significance score", kind: "number", before, after }],
  meta: {},
});

describe("a number in the history", () => {
  it("keeps a significance score's decimal (8.2, not 8)", () => {
    const html = renderToStaticMarkup(<HistoryEvent entity="submission" onChanged={() => {}} item={scored(7.4, 8.2)} />);
    expect(html).toContain(">7.4<");
    expect(html).toContain(">8.2<");
  });

  it("shows a whole number as it is", () => {
    const html = renderToStaticMarkup(<HistoryEvent entity="person" onChanged={() => {}} item={scored(null, 8)} />);
    expect(html).toContain(">8<");
  });
});
