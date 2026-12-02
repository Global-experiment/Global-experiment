import { describe, expect, it } from "vitest";
import { sourcePath, stripPersonalDetails } from "./personal-details.js";

describe("stripPersonalDetails", () => {
  it("removes email addresses and phone numbers", () => {
    expect(stripPersonalDetails("Write to jane.doe+site@example.co.uk or ANNA@mail.example.org.")).toBe("Write to [email removed] or [email removed].");
    expect(stripPersonalDetails("Call +41 79 123 45 67, 079 123 45 67, (044) 555-12-34 or 0041.79.123.45.67.")).toBe(
      "Call [phone removed], [phone removed], [phone removed] or [phone removed].",
    );
  });

  it("keeps dates, years, amounts, submission numbers and short numbers", () => {
    const text = "Since 2026-12-02 the total of 1,500.00 CHF on #484 shows 12 entries instead of 3; page 2 of 10.";
    expect(stripPersonalDetails(text)).toBe(text);
  });
});

describe("sourcePath", () => {
  it("keeps the path only", () => {
    expect(sourcePath("/treasury?year=2026&ref=mail#top")).toBe("/treasury");
    expect(sourcePath("/?q=1")).toBe("/");
    expect(sourcePath(null)).toBeNull();
  });
});
