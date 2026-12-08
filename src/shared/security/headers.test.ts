import { describe, expect, it } from "vitest";
import { getSecurityHeaders } from "./headers";

const csp = (options?: { stripe?: boolean; turnstile?: boolean; analytics?: boolean }) =>
  getSecurityHeaders(options).find((header) => header.key === "Content-Security-Policy")!.value;
const directive = (policy: string, name: string) => policy.split("; ").find((part) => part.startsWith(`${name} `)) ?? "";

describe("Content-Security-Policy", () => {
  it("is strict by default: no third-party script, frame or connection", () => {
    const policy = csp();
    expect(policy).not.toMatch(/stripe/);
    expect(policy).not.toMatch(/frame-src/);
    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("frame-ancestors 'none'");
  });

  it("allows Stripe.js and its card iframe on the donate pages only (embedded card form, 2026-10-19)", () => {
    const policy = csp({ stripe: true });
    expect(policy).toMatch(/script-src [^;]*https:\/\/js\.stripe\.com/);
    expect(policy).toMatch(/frame-src https:\/\/js\.stripe\.com [^;]*https:\/\/hooks\.stripe\.com/);
    expect(policy).toMatch(/connect-src 'self' https:\/\/api\.stripe\.com/);
    // Embedding our pages elsewhere stays forbidden.
    expect(policy).toContain("frame-ancestors 'none'");
  });

  it("allows Matomo (stats.globalexperiment.org) for its script, requests and image fallback only, when asked", () => {
    expect(csp()).not.toMatch(/stats\.globalexperiment\.org/);
    const policy = csp({ analytics: true });
    for (const name of ["script-src", "connect-src", "img-src"]) expect(directive(policy, name), name).toContain("https://stats.globalexperiment.org");
    for (const name of ["default-src", "style-src", "font-src", "frame-ancestors", "base-uri", "form-action"])
      expect(directive(policy, name), name).not.toContain("stats.globalexperiment.org");
    expect(policy).not.toMatch(/frame-src/);
    // Together with the pages' own additions.
    expect(directive(csp({ analytics: true, turnstile: true }), "script-src")).toMatch(/challenges\.cloudflare\.com.*stats\.globalexperiment\.org/);
    expect(directive(csp({ analytics: true, stripe: true }), "connect-src")).toMatch(/api\.stripe\.com.*stats\.globalexperiment\.org/);
  });
});
