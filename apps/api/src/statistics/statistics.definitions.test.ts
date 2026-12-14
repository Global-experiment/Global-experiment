import { describe, expect, it } from "vitest";
import { SOURCE_FIRST_DAY, STATISTICS_FIRST_DAY } from "./statistics.config.js";
import { firstDayOf } from "./statistics.definitions.js";

describe("first day of data", () => {
  it("is the earliest source's first day overall", () => {
    expect(STATISTICS_FIRST_DAY).toBe([...Object.values(SOURCE_FIRST_DAY)].sort()[0]);
  });

  it("follows each statistic's source", () => {
    expect(firstDayOf("visits")).toBe("2026-12-08");
    expect(firstDayOf("emissions")).toBe("2026-12-08");
    expect(firstDayOf("feedbacks")).toBe("2026-12-01");
    expect(firstDayOf("issues")).toBe("2026-12-01");
    expect(firstDayOf("median-expense")).toBe(STATISTICS_FIRST_DAY);
  });
});
