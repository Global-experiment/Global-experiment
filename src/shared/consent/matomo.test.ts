import { describe, expect, it } from "vitest";
import { isTrackedPath, trackedReferrer, trackedUrl } from "./matomo";

const ORIGIN = "https://globalexperiment.org";

describe("what Matomo is told", () => {
  it("never tracks admin pages", () => {
    expect(isTrackedPath("/admin")).toBe(false);
    expect(isTrackedPath("/admin/feedback/3f0c")).toBe(false);
    expect(isTrackedPath("/")).toBe(true);
    expect(isTrackedPath("/treasury")).toBe(true);
    expect(isTrackedPath("/administration-notes")).toBe(true);
  });

  it("records the path only, never the query string or the anchor", () => {
    expect(trackedUrl(ORIGIN, "/issue")).toBe("https://globalexperiment.org/issue");
  });

  it("reduces the referrer: a public path here, the home page for an admin page, the origin elsewhere", () => {
    expect(trackedReferrer("https://globalexperiment.org/treasury?q=rent#entry", ORIGIN)).toBe("https://globalexperiment.org/treasury");
    expect(trackedReferrer("https://globalexperiment.org/admin/feedback/3f0c?view=archived", ORIGIN)).toBe("https://globalexperiment.org/");
    expect(trackedReferrer("https://news.example.org/story/42?utm_source=x", ORIGIN)).toBe("https://news.example.org/");
    expect(trackedReferrer("", ORIGIN)).toBeNull();
    expect(trackedReferrer("not a url", ORIGIN)).toBeNull();
  });
});
