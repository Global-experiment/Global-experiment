import { describe, expect, it } from "vitest";
import { EnvValidationError, parseConfig, TURNSTILE_DOCUMENTED_TEST_KEYS, TURNSTILE_TEST_KEYS } from "./env.js";

const base = { DATABASE_URL: "postgres://fake_user@localhost:5432/fake_db" };

describe("parseConfig", () => {
  it("applies safe development defaults", () => {
    const config = parseConfig({ ...base });
    expect(config).toMatchObject({
      nodeEnv: "development",
      host: "127.0.0.1",
      port: 4000,
      cookieSecure: false,
      session: { idleMinutes: 480, maxDays: 7 },
      trustProxyHops: 0,
    });
  });

  it("requires DATABASE_URL and never echoes values in the error", () => {
    expect(() => parseConfig({ DATABASE_URL: "not-a-url-with-secret-xyz" })).toThrow(EnvValidationError);
    try {
      parseConfig({ DATABASE_URL: "not-a-url-with-secret-xyz" });
    } catch (error) {
      expect(String((error as Error).message)).toContain("DATABASE_URL");
      expect(String((error as Error).message)).not.toContain("secret-xyz");
    }
  });

  it("rejects non-postgres connection strings", () => {
    expect(() => parseConfig({ DATABASE_URL: "mysql://localhost/db" })).toThrow(EnvValidationError);
  });

  it("accepts a local PGlite database outside production only, with in-process jobs", () => {
    expect(parseConfig({ DATABASE_URL: "pglite:.data/pglite" })).toMatchObject({ databaseUrl: "pglite:.data/pglite", jobsDriver: "inprocess" });
    expect(() => parseConfig({ DATABASE_URL: "pglite:.data/pglite", NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://globalexperiment.org" })).toThrow(
      /local development only/,
    );
    expect(() => parseConfig({ DATABASE_URL: "pglite:.data/pglite", JOBS_DRIVER: "pgboss" })).toThrow(/JOBS_DRIVER/);
    expect(() => parseConfig({ DATABASE_URL: "pglite:" })).toThrow(EnvValidationError);
  });

  it("requires an explicit admin origin allow-list in production and forces secure cookies", () => {
    expect(() => parseConfig({ ...base, NODE_ENV: "production" })).toThrow(/ADMIN_ALLOWED_ORIGINS/);
    expect(() => parseConfig({ ...base, NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://globalexperiment.org", COOKIE_SECURE: "false" })).toThrow(
      /COOKIE_SECURE/,
    );
    const config = parseConfig({ ...base, NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://globalexperiment.org/" });
    expect(config.cookieSecure).toBe(true);
    expect(config.adminAllowedOrigins).toEqual(["https://globalexperiment.org"]);
  });
});

describe("parseConfig — Stripe and donations", () => {
  // Shape-valid fakes: never real keys.
  const TEST_KEY = "sk_test_FAKEKEYFORTESTS0000";
  const LIVE_KEY = "sk_live_FAKEKEYFORTESTS0000";
  const production = { ...base, NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://globalexperiment.org" };

  it("defaults to donations off-flags, USD, no Stripe, local site and web origins", () => {
    const config = parseConfig({ ...base });
    expect(config.stripe).toEqual({
      secretKey: undefined,
      webhookSecret: undefined,
      livemode: false,
      customerPortalUrl: undefined,
      feeReconcileMinutes: 15,
      fixture: false,
    });
    expect(config.donationDefaults).toEqual({
      enabled: false,
      monthly: false,
      extraMethods: false,
      defaultCurrency: "USD",
      paypalMonthly: false,
      checkout: "hosted",
    });
    expect(config.donationPreviewToken).toBeUndefined();
    expect(config.publicSiteUrl).toBe("http://localhost:3000");
    expect(config.revalidation).toEqual({ webUrl: "http://127.0.0.1:3000", secret: undefined });
  });

  it("reads the donation defaults from the environment", () => {
    const config = parseConfig({
      ...base,
      DONATIONS_MONTHLY: "true",
      DONATIONS_EXTRA_METHODS: "true",
      DONATIONS_DEFAULT_CURRENCY: "CHF",
      DONATIONS_PAYPAL_MONTHLY: "true",
      DONATIONS_CHECKOUT: "embedded",
    });
    expect(config.donationDefaults).toEqual({
      enabled: false,
      monthly: true,
      extraMethods: true,
      defaultCurrency: "CHF",
      paypalMonthly: true,
      checkout: "embedded",
    });
    expect(() => parseConfig({ ...base, DONATIONS_CHECKOUT: "popup" })).toThrow(/DONATIONS_CHECKOUT/);
    expect(() => parseConfig({ ...base, DONATIONS_DEFAULT_CURRENCY: "GBP" })).toThrow(/DONATIONS_DEFAULT_CURRENCY/);
  });

  it("accepts test keys, refuses live keys unless explicitly enabled, never echoing them", () => {
    expect(parseConfig({ ...base, STRIPE_SECRET_KEY: TEST_KEY }).stripe.livemode).toBe(false);
    // The publishable key (embedded card form): a pk_ key in the same mode as the secret key.
    expect(parseConfig({ ...base, STRIPE_SECRET_KEY: TEST_KEY, STRIPE_PUBLISHABLE_KEY: "pk_test_FAKEKEYFORTESTS0000" }).stripe.publishableKey).toBe(
      "pk_test_FAKEKEYFORTESTS0000",
    );
    expect(() => parseConfig({ ...base, STRIPE_SECRET_KEY: TEST_KEY, STRIPE_PUBLISHABLE_KEY: "pk_live_FAKEKEYFORTESTS0000" })).toThrow(
      /STRIPE_PUBLISHABLE_KEY/,
    );
    expect(() => parseConfig({ ...base, STRIPE_PUBLISHABLE_KEY: TEST_KEY })).toThrow(/STRIPE_PUBLISHABLE_KEY/);
    expect(() => parseConfig({ ...base, STRIPE_SECRET_KEY: LIVE_KEY })).toThrow(/STRIPE_LIVE_ENABLED/);
    try {
      parseConfig({ ...base, STRIPE_SECRET_KEY: LIVE_KEY });
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("FAKEKEY");
    }
    expect(parseConfig({ ...base, STRIPE_SECRET_KEY: LIVE_KEY, STRIPE_LIVE_ENABLED: "true" }).stripe.livemode).toBe(true);
    expect(() => parseConfig({ ...base, STRIPE_SECRET_KEY: "pk_test_publishable" })).toThrow(/STRIPE_SECRET_KEY/);
    expect(() => parseConfig({ ...base, STRIPE_WEBHOOK_SECRET: "not-a-secret" })).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });

  it("requires the webhook secret, site and revalidation settings in production when Stripe is on", () => {
    expect(() => parseConfig({ ...production, STRIPE_SECRET_KEY: TEST_KEY })).toThrow(
      /STRIPE_WEBHOOK_SECRET[\s\S]*PUBLIC_SITE_URL[\s\S]*WEB_INTERNAL_URL[\s\S]*REVALIDATE_SECRET/,
    );
    expect(() => parseConfig({ ...base, REVALIDATE_SECRET: "too-short" })).toThrow(/REVALIDATE_SECRET/);
    const config = parseConfig({
      ...production,
      STRIPE_SECRET_KEY: TEST_KEY,
      STRIPE_WEBHOOK_SECRET: "whsec_FAKESECRET",
      PUBLIC_SITE_URL: "https://globalexperiment.org/",
      WEB_INTERNAL_URL: "http://127.0.0.1:3000",
      REVALIDATE_SECRET: "x".repeat(32),
    });
    expect(config.publicSiteUrl).toBe("https://globalexperiment.org");
    // Without Stripe, production needs none of them.
    expect(() => parseConfig(production)).not.toThrow();
  });

  it("accepts only an https customer portal link", () => {
    expect(parseConfig({ ...base, STRIPE_CUSTOMER_PORTAL_URL: "https://billing.stripe.com/p/login/test_123" }).stripe.customerPortalUrl).toBe(
      "https://billing.stripe.com/p/login/test_123",
    );
    expect(() => parseConfig({ ...base, STRIPE_CUSTOMER_PORTAL_URL: "http://billing.stripe.com/p/login/x" })).toThrow(/STRIPE_CUSTOMER_PORTAL_URL/);
  });
});

describe("parseConfig — Stripe fixture", () => {
  it("is accepted only under NODE_ENV=test", () => {
    expect(parseConfig({ ...base, NODE_ENV: "test", STRIPE_FIXTURE: "1" }).stripe.fixture).toBe(true);
    expect(() => parseConfig({ ...base, STRIPE_FIXTURE: "1" })).toThrow(/STRIPE_FIXTURE/);
    expect(parseConfig({ ...base }).stripe.fixture).toBe(false);
  });
});

describe("parseConfig — donations opening", () => {
  it("keeps donations closed by default and takes a well-formed preview token", () => {
    expect(parseConfig({ ...base, DONATIONS_ENABLED: "true" }).donationDefaults.enabled).toBe(true);
    const token = "a".repeat(40);
    expect(parseConfig({ ...base, DONATIONS_PREVIEW_TOKEN: token }).donationPreviewToken).toBe(token);
    expect(() => parseConfig({ ...base, DONATIONS_PREVIEW_TOKEN: "short" })).toThrow(/DONATIONS_PREVIEW_TOKEN/);
    expect(() => parseConfig({ ...base, DONATIONS_PREVIEW_TOKEN: "x".repeat(31) + "!" })).toThrow(/DONATIONS_PREVIEW_TOKEN/);
  });
});

describe("parseConfig — feedback bot check (Turnstile)", () => {
  const production = { ...base, NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://example.org" };

  it("uses Cloudflare's always-pass test keys in development only, when no key is set", () => {
    expect(parseConfig({ ...base }).turnstile).toEqual({ ...TURNSTILE_TEST_KEYS, fixture: false });
    expect(parseConfig({ ...base, NODE_ENV: "test" }).turnstile).toEqual({ secretKey: undefined, siteKey: undefined, fixture: false });
    expect(parseConfig(production).turnstile).toEqual({ secretKey: undefined, siteKey: undefined, fixture: false });
  });

  it("takes the keys from the environment, an empty value counting as unset", () => {
    const keys = { TURNSTILE_SECRET_KEY: "secret-from-the-server", TURNSTILE_SITE_KEY: "site-key-from-the-server" };
    expect(parseConfig({ ...production, ...keys }).turnstile).toEqual({
      secretKey: keys.TURNSTILE_SECRET_KEY,
      siteKey: keys.TURNSTILE_SITE_KEY,
      fixture: false,
    });
    expect(parseConfig({ ...production, TURNSTILE_SECRET_KEY: "", TURNSTILE_SITE_KEY: "" }).turnstile.secretKey).toBeUndefined();
  });

  it("accepts the in-process fixture under NODE_ENV=test only", () => {
    expect(parseConfig({ ...base, NODE_ENV: "test", TURNSTILE_FIXTURE: "1" }).turnstile.fixture).toBe(true);
    expect(() => parseConfig({ ...base, TURNSTILE_FIXTURE: "1" })).toThrow(/TURNSTILE_FIXTURE/);
    expect(() => parseConfig({ ...production, TURNSTILE_FIXTURE: "1" })).toThrow(/TURNSTILE_FIXTURE/);
  });
});

describe("parseConfig — no Turnstile test keys in production", () => {
  const production = { ...base, NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://example.org" };

  it.each(TURNSTILE_DOCUMENTED_TEST_KEYS.secretKeys)("refuses the test secret %s at start-up, without echoing it", (secret) => {
    const parse = () => parseConfig({ ...production, TURNSTILE_SECRET_KEY: secret, TURNSTILE_SITE_KEY: "real-looking-site-key" });
    expect(parse).toThrow(EnvValidationError);
    expect(parse).toThrow(/TURNSTILE_SECRET_KEY: is one of Cloudflare's test keys/);
    expect(parse).not.toThrow(new RegExp(secret));
  });

  it.each(TURNSTILE_DOCUMENTED_TEST_KEYS.siteKeys)("refuses the test site key %s at start-up", (siteKey) => {
    expect(() => parseConfig({ ...production, TURNSTILE_SECRET_KEY: "real-looking-secret", TURNSTILE_SITE_KEY: siteKey })).toThrow(
      /TURNSTILE_SITE_KEY: is one of Cloudflare's test keys/,
    );
  });

  it("accepts them outside production, where development uses them by default", () => {
    const keys = { TURNSTILE_SECRET_KEY: "2x0000000000000000000000000000000AA", TURNSTILE_SITE_KEY: "2x00000000000000000000AB" };
    expect(parseConfig({ ...base, ...keys }).turnstile.secretKey).toBe(keys.TURNSTILE_SECRET_KEY);
    expect(parseConfig({ ...base, NODE_ENV: "test", ...keys }).turnstile.siteKey).toBe(keys.TURNSTILE_SITE_KEY);
    expect(parseConfig({ ...production, TURNSTILE_SECRET_KEY: "real-looking-secret", TURNSTILE_SITE_KEY: "real-looking-site-key" }).turnstile.secretKey).toBe(
      "real-looking-secret",
    );
  });
});

describe("parseConfig — public Statistics", () => {
  it("withholds groups below 10 by default, and takes another size from the environment", () => {
    expect(parseConfig({ ...base }).statistics).toEqual({ minGroup: 10, matomo: null });
    expect(parseConfig({ ...base, STATS_MIN_GROUP: "20" }).statistics).toEqual({ minGroup: 20, matomo: null });
  });

  it("refuses a size that would show every group", () => {
    expect(() => parseConfig({ ...base, STATS_MIN_GROUP: "1" })).toThrow(/STATS_MIN_GROUP/);
    expect(() => parseConfig({ ...base, STATS_MIN_GROUP: "ten" })).toThrow(/STATS_MIN_GROUP/);
  });
});

describe("parseConfig — public Statistics' Matomo", () => {
  const production = { ...base, NODE_ENV: "production", ADMIN_ALLOWED_ORIGINS: "https://example.org" };
  const TOKEN = "0123456789abcdef0123456789abcdef"; // made up
  const matomo = { MATOMO_API_URL: "https://stats.example.org/", MATOMO_SITE_ID: "1", MATOMO_TOKEN_AUTH: TOKEN };

  it("is off without the three settings: the API starts and the Matomo figures are unavailable", () => {
    expect(parseConfig({ ...production }).statistics.matomo).toBeNull();
  });

  it("reads the address (without a trailing slash), the site and the token", () => {
    expect(parseConfig({ ...production, ...matomo }).statistics.matomo).toEqual({ url: "https://stats.example.org", siteId: 1, tokenAuth: TOKEN });
  });

  it("refuses a partial setup", () => {
    expect(() => parseConfig({ ...production, MATOMO_API_URL: matomo.MATOMO_API_URL })).toThrow(
      /MATOMO_API_URL: MATOMO_API_URL, MATOMO_SITE_ID and MATOMO_TOKEN_AUTH go together/,
    );
  });

  it("refuses plain http in production, where the token travels to it, and allows it elsewhere", () => {
    expect(() => parseConfig({ ...production, ...matomo, MATOMO_API_URL: "http://stats.example.org" })).toThrow(/MATOMO_API_URL: must be https in production/);
    expect(parseConfig({ ...base, ...matomo, MATOMO_API_URL: "http://127.0.0.1:8081" }).statistics.matomo?.url).toBe("http://127.0.0.1:8081");
  });

  it("refuses a token that isn't a Matomo token, without ever printing it", () => {
    const wrong = "not-a-token-but-a-secret-value";
    const parse = () => parseConfig({ ...production, ...matomo, MATOMO_TOKEN_AUTH: wrong });
    expect(parse).toThrow(/MATOMO_TOKEN_AUTH: must be a Matomo token/);
    expect(parse).not.toThrow(new RegExp(wrong));
    expect(() => parseConfig({ ...production, ...matomo, MATOMO_SITE_ID: "0" })).toThrow(/MATOMO_SITE_ID/);
  });
});

describe("parseConfig — AI qualification (ADR 025)", () => {
  it("is off by default, with Haiku, a cap of 100 a day and 3 attempts", () => {
    expect(parseConfig({ ...base }).aiQualification).toEqual({
      enabled: false,
      apiKey: undefined,
      model: "claude-haiku-5-5",
      fieldModels: { translation: undefined, significance: undefined, comment: undefined, advice: undefined, expertise: undefined },
      dailyCap: 100,
      maxAttempts: 3,
      timeoutSeconds: 60,
      fixture: false,
    });
  });

  it("needs a key to be turned on, and never echoes it", () => {
    expect(() => parseConfig({ ...base, AI_QUALIFICATION_ENABLED: "true" })).toThrow(/ANTHROPIC_API_KEY: is required when AI_QUALIFICATION_ENABLED is true/);
    const config = parseConfig({
      ...base,
      AI_QUALIFICATION_ENABLED: "true",
      ANTHROPIC_API_KEY: "made-up-key-for-tests",
      AI_QUALIFICATION_MODEL_TRANSLATION: "claude-sonnet-5-5",
    });
    expect(config.aiQualification).toMatchObject({ enabled: true, apiKey: "made-up-key-for-tests", fieldModels: { translation: "claude-sonnet-5-5" } });
    const parse = () => parseConfig({ ...base, ANTHROPIC_API_KEY: "made-up-secret-xyz", AI_QUALIFICATION_MODEL: "gpt-4" });
    expect(parse).toThrow(/AI_QUALIFICATION_MODEL: must be a Claude model id/);
    expect(parse).not.toThrow(/secret-xyz/);
  });

  it("allows the fake provider in tests only", () => {
    expect(() => parseConfig({ ...base, AI_QUALIFICATION_FIXTURE: "1" })).toThrow(/AI_QUALIFICATION_FIXTURE/);
    expect(parseConfig({ ...base, NODE_ENV: "test", AI_QUALIFICATION_ENABLED: "1", AI_QUALIFICATION_FIXTURE: "1" }).aiQualification).toMatchObject({
      enabled: true,
      fixture: true,
    });
  });
});
