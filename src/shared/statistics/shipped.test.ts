import { describe, expect, it } from "vitest";
import { isShipped, parsePeriod, SHIPPED_STATISTICS, statisticsHref } from "./shipped";

describe("shipped statistics", () => {
  it("lists exactly the six figures of the 18 December release", () => {
    expect([...SHIPPED_STATISTICS].sort()).toEqual(["countries", "feedbacks", "issues", "page-views", "pages-per-visit", "visits"]);
  });

  it("leaves out everything else", () => {
    for (const key of ["unique-visitors", "languages", "waitlist", "expenses", "expenses-sum", "median-expense", "balance", "emissions"]) {
      expect(isShipped(key), key).toBe(false);
    }
  });
});

describe("the period in the URL", () => {
  it("takes a chip, and defaults to this month", () => {
    expect(parsePeriod("week")).toBe("week");
    expect(parsePeriod(["6months", "year"])).toBe("6months");
    expect(parsePeriod(undefined)).toBe("month");
    expect(parsePeriod("today")).toBe("month");
    expect(parsePeriod("custom")).toBe("month");
    expect(parsePeriod("decade")).toBe("month");
  });

  it("leaves the default out of the address", () => {
    expect(statisticsHref("month")).toBe("/statistics");
    expect(statisticsHref("all")).toBe("/statistics?period=all");
  });
});
