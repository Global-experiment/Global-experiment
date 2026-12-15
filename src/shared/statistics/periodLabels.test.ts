import { describe, expect, it } from "vitest";
import { currentLabel, listHeading, previousLabel, topLabel } from "./periodLabels";

describe("period labels", () => {
  it("names the current and previous periods (Statistics.pdf p11–p13)", () => {
    expect([currentLabel("month"), previousLabel("month")]).toEqual(["This month", "Last month"]);
    expect([currentLabel("week"), previousLabel("week")]).toEqual(["This week", "Last week"]);
    expect([currentLabel("6months"), previousLabel("6months")]).toEqual(["Last 6 months", "Previous 6 months"]);
    expect(currentLabel("all")).toBe("All time");
  });

  it("names the best period after its kind", () => {
    expect(topLabel("month", { from: "2025-12-01", to: "2025-12-31" })).toBe("December 2025");
    expect(topLabel("week", { from: "2025-12-08", to: "2025-12-14" })).toBe("8–14 Dec 2025");
    expect(topLabel("week", { from: "2025-11-28", to: "2025-12-04" })).toBe("28 Nov–4 Dec 2025");
    expect(topLabel("week", { from: "2025-12-29", to: "2026-01-04" })).toBe("29 Dec 2025–4 Jan 2026");
    expect(topLabel("today", { from: "2025-12-12", to: "2025-12-12" })).toBe("12 Dec 2025");
    expect(topLabel("year", { from: "2026-01-01", to: "2026-12-31" })).toBe("2026");
    expect(topLabel("6months", { from: "2026-07-01", to: "2026-12-31" })).toBe("Jul–Dec 2026");
    expect(topLabel("6months", { from: "2025-10-01", to: "2026-03-31" })).toBe("Oct 2025–Mar 2026");
  });

  it("puts the period in a list heading (p32)", () => {
    expect(listHeading("Visits by country", "month")).toBe("Visits by country this month");
    expect(listHeading("Visits by country", "6months")).toBe("Visits by country in the last 6 months");
    expect(listHeading("Visits by country", "all")).toBe("Visits by country, all time");
  });
});
