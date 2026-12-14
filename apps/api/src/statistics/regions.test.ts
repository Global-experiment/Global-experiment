import { describe, expect, it } from "vitest";
import { countryLabel, REGION_LABELS, regionOf } from "./regions.js";

describe("UN M49 regions", () => {
  it("places countries in their region, in either case", () => {
    expect(regionOf("CH")).toBe("europe");
    expect(regionOf("ch")).toBe("europe");
    expect(regionOf("US")).toBe("americas");
    expect(regionOf("BR")).toBe("americas");
    expect(regionOf("JP")).toBe("asia");
    expect(regionOf("TR")).toBe("asia");
    expect(regionOf("ZA")).toBe("africa");
    expect(regionOf("AU")).toBe("oceania");
  });

  it("follows geography for Taiwan and Kosovo, absent from M49", () => {
    expect(regionOf("TW")).toBe("asia");
    expect(regionOf("XK")).toBe("europe");
  });

  it("has no region for Matomo's unknown code, Antarctica or an empty code", () => {
    expect(regionOf("XX")).toBeNull();
    expect(regionOf("AQ")).toBeNull();
    expect(regionOf("")).toBeNull();
  });

  it("names countries and regions in English", () => {
    expect(countryLabel("CH")).toBe("Switzerland");
    expect(countryLabel("DE")).toBe("Germany");
    expect(REGION_LABELS.americas).toBe("Americas");
  });
});
