import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HistoryItem } from "../api/types";
import { HistoryEvent } from "./HistoryFeed";

// Test fixtures only.
const comment = (picture: HistoryItem["actor"]["picture"]): HistoryItem => ({
  id: "event:3",
  kind: "event",
  action: "comment_added",
  occurredAt: "2026-12-03T10:00:00.000Z",
  actor: { type: "admin", label: "Ada", picture },
  changes: [],
  meta: {},
  comment: { id: "c1", body: "Seen.", current: "Seen.", mine: false, archived: false },
});

describe("profile pictures in History and comments (OPS-166)", () => {
  it("shows the account's photo, revalidated when it changes", () => {
    const html = renderToStaticMarkup(
      <HistoryEvent entity="person" onChanged={() => {}} item={comment({ accountId: "11111111-1111-4111-8111-111111111111", version: "a1b2c3d4e5f6" })} />,
    );
    expect(html).toContain('src="/api/admin/accounts/11111111-1111-4111-8111-111111111111/picture?v=a1b2c3d4e5f6"');
    expect(html).not.toContain("data-avatar-initial");
  });

  it("falls back to the name's first letter without one", () => {
    const html = renderToStaticMarkup(<HistoryEvent entity="person" onChanged={() => {}} item={comment(null)} />);
    expect(html).toContain('data-avatar-initial="A"');
    expect(html).not.toContain("<img");
  });
});
