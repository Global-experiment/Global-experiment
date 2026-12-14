import { describe, expect, it } from "vitest";
import { formatChange, formatShare, statCell, topCell } from "./cells";

describe("statCell", () => {
  it("shows a count with thousands separators and a ratio with one decimal", () => {
    expect(statCell({ status: "ok", value: 12400, unit: "count" })).toEqual({ kind: "value", text: "12,400" });
    expect(statCell({ status: "ok", value: 0, unit: "count" })).toEqual({ kind: "value", text: "0" });
    expect(statCell({ status: "ok", value: 2.25, unit: "decimal" })).toEqual({ kind: "value", text: "2.3" });
    expect(statCell({ status: "ok", value: 3, unit: "decimal" })).toEqual({ kind: "value", text: "3.0" });
  });

  it("says Not enough data for a group below the threshold", () => {
    expect(statCell({ status: "suppressed", value: null, unit: "count", reason: "below_threshold" })).toEqual({ kind: "not_enough" });
  });

  it("says No data when nothing can be calculated or the source is down", () => {
    expect(statCell({ status: "no_data", value: null, unit: "count" })).toEqual({ kind: "no_data" });
    expect(statCell({ status: "unavailable", value: null, unit: "count", reason: "source_down" })).toEqual({ kind: "no_data" });
    expect(statCell({ status: "ok", value: null, unit: "count" })).toEqual({ kind: "no_data" });
  });
});

describe("topCell", () => {
  it("names the leader, or nobody", () => {
    expect(topCell({ status: "ok", key: "FR", label: "France" })).toEqual({ kind: "value", text: "France" });
    expect(topCell({ status: "no_data", key: null, label: null })).toEqual({ kind: "no_data" });
    expect(topCell({ status: "suppressed", key: null, label: null, reason: "below_threshold" })).toEqual({ kind: "not_enough" });
  });
});

describe("formatChange and formatShare", () => {
  it("signs the change, without a trailing .0", () => {
    expect(formatChange(2.1)).toBe("+2.1%");
    expect(formatChange(-12.4)).toBe("-12.4%");
    expect(formatChange(20)).toBe("+20%");
    expect(formatChange(0)).toBe("0%");
    expect(formatChange(null)).toBeNull();
  });

  it("rounds a share to a whole percent", () => {
    expect(formatShare(0.35)).toBe("35%");
    expect(formatShare(0.054)).toBe("5%");
  });
});
