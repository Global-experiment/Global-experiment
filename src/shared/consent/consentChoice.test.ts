import { describe, expect, it } from "vitest";
import { CONSENT_VERSION, consentExpiry, parseConsent, serializeConsent } from "./consentChoice";

const decided = new Date("2026-12-09T08:00:00.000Z");
const stored = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({ choice: "accepted", decidedAt: decided.toISOString(), version: CONSENT_VERSION, ...overrides });

describe("the stored data-collection choice", () => {
  it("round-trips the choice with its date and version", () => {
    expect(JSON.parse(serializeConsent("declined", decided))).toEqual({ choice: "declined", decidedAt: "2026-12-09T08:00:00.000Z", version: CONSENT_VERSION });
    expect(parseConsent(serializeConsent("accepted", decided), decided)).toBe("accepted");
    expect(parseConsent(serializeConsent("declined", decided), decided)).toBe("declined");
  });

  it("counts for 6 calendar months, then asks again", () => {
    expect(consentExpiry(decided).toISOString()).toBe("2027-06-09T08:00:00.000Z");
    expect(parseConsent(stored(), new Date("2027-06-09T07:59:59.999Z"))).toBe("accepted");
    expect(parseConsent(stored(), new Date("2027-06-09T08:00:00.000Z"))).toBeNull();
  });

  it("keeps month ends sensible (31 August + 6 months is early March)", () => {
    expect(consentExpiry(new Date("2026-08-31T12:00:00.000Z")).toISOString()).toBe("2027-03-03T12:00:00.000Z");
  });

  it("asks again with no answer, an unreadable one, an older banner version, or a date in the future", () => {
    expect(parseConsent(null, decided)).toBeNull();
    expect(parseConsent("", decided)).toBeNull();
    expect(parseConsent("not json", decided)).toBeNull();
    expect(parseConsent(stored({ choice: "maybe" }), decided)).toBeNull();
    expect(parseConsent(stored({ version: CONSENT_VERSION - 1 }), decided)).toBeNull();
    expect(parseConsent(stored({ decidedAt: "yesterday" }), decided)).toBeNull();
    expect(parseConsent(stored({ decidedAt: "2026-12-10T08:00:00.000Z" }), decided)).toBeNull();
  });
});
