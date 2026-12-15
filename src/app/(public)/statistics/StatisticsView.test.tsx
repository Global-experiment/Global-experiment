import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StatisticsPageData } from "@/shared/statistics/loadStatisticsPage";
import type { Stat, StatisticsOverview } from "@/shared/statistics/types";
import { StatisticsView } from "./StatisticsView";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => undefined, push: () => undefined }),
  usePathname: () => "/statistics",
  useSearchParams: () => new URLSearchParams(),
}));

// Test fixtures only (made-up figures).
const count = (value: number): Stat => ({ status: "ok", value, unit: "count" });
const overview: StatisticsOverview = {
  period: { kind: "month", from: "2026-12-01", to: "2026-12-15" },
  traffic: { visits: count(12400), pageViews: count(28520), pagesPerVisit: { status: "ok", value: 2.3, unit: "decimal" } },
  context: { topCountry: { status: "ok", key: "FR", label: "France" } },
  participation: { feedbacks: count(123), issues: { status: "no_data", value: null, unit: "count" } },
};
const data: StatisticsPageData = { period: "month", overview, details: {}, countries: null };
const render = (value: StatisticsPageData) => renderToStaticMarkup(<StatisticsView {...value} />);

describe("Statistics page", () => {
  it("shows the six shipped figures in their three sections", () => {
    const html = render(data);
    for (const text of ["Website traffic", "Visitor context", "Participation", "12,400", "28,520", "2.3", "France", "123"]) expect(html).toContain(text);
    expect(html).toContain("Top country");
    expect(html).toContain("Issues submitted");
    expect(html).toContain("Feedback submitted");
  });

  it("leaves out everything not shipped: Treasury, waitlist, footprint, map and country filter", () => {
    const html = render(data);
    for (const text of ["Treasury", "Waitlist", "Website footprint", "Unique visitors", "Returning visits", "Top language", "Filter by country", "Expenses"]) {
      expect(html, text).not.toContain(text);
    }
  });

  it("says No data and Not enough data per cell", () => {
    const html = render({
      ...data,
      overview: { ...overview, context: { topCountry: { status: "suppressed", key: null, label: null, reason: "below_threshold" } } },
    });
    expect(html).toContain("No data");
    expect(html).toContain("Not enough data to display");
  });

  it("shows the chosen period in its field, and says when the figures can't be read", () => {
    expect(render({ ...data, period: "all" })).toContain("All time");
    expect(render({ ...data, overview: null })).toContain("Statistics are not available right now.");
  });
});
