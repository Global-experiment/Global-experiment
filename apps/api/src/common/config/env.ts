import { z } from "zod";

const booleanFromString = z.enum(["true", "false", "1", "0"]).transform((value) => value === "true" || value === "1");

/** A 5-field cron expression (minute hour day month weekday) or "off"; checked again by the job runner. */

const originList = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin)).min(1));

/**
 * Cloudflare's documented Turnstile test keys that always pass: local development works without real keys, with the
 * real check. Used only when NODE_ENV is development and neither key is set; never in production or in tests.
 */
export const TURNSTILE_TEST_KEYS = { siteKey: "1x00000000000000000000AA", secretKey: "1x0000000000000000000000000000000AA" } as const;

/**
 * Every Turnstile test key Cloudflare documents (always pass, always block, invisible, interactive; the secrets
 * that pass, fail or report a spent token). None of them checks anything: production refuses them at start-up.
 */
export const TURNSTILE_DOCUMENTED_TEST_KEYS = {
  siteKeys: ["1x00000000000000000000AA", "2x00000000000000000000AB", "1x00000000000000000000BB", "2x00000000000000000000BB", "3x00000000000000000000FF"],
  secretKeys: ["1x0000000000000000000000000000000AA", "2x0000000000000000000000000000000AA", "3x0000000000000000000000000000000AA"],
} as const;

function turnstileConfig(nodeEnv: string, secretKey: string | undefined, siteKey: string | undefined, fixture: boolean) {
  if (nodeEnv === "development" && !secretKey && !siteKey) return { secretKey: TURNSTILE_TEST_KEYS.secretKey, siteKey: TURNSTILE_TEST_KEYS.siteKey, fixture };
  return { secretKey, siteKey, fixture };
}

/** A Claude model id as Anthropic publishes it (e.g. claude-haiku-5-5). */
const modelId = z
  .string()
  .trim()
  .regex(/^claude-[a-z0-9.-]{1,60}$/, "must be a Claude model id, e.g. claude-haiku-5-5");

/** `pglite:<folder>`: the local development database (zero install), never production. */
export const PGLITE_URL = /^pglite:(.+)$/;

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    // Or `pglite:<folder>`: a local PGlite database for development (npm run setup), refused in production.
    DATABASE_URL: z.union([z.url({ protocol: /^postgres(ql)?$/ }), z.string().regex(PGLITE_URL)], {
      error: "DATABASE_URL must be a postgres:// connection string (or pglite:<folder> locally)",
    }),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
    /** Origins allowed to make state-changing admin requests (CSRF Origin check). */
    ADMIN_ALLOWED_ORIGINS: originList.optional(),
    ADMIN_SESSION_IDLE_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(24 * 60)
      .default(8 * 60),
    ADMIN_SESSION_MAX_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    /** Number of reverse-proxy hops to trust for the client IP (0 = none). */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Defaults to true in production; only ever false for plain-http local development. */
    COOKIE_SECURE: booleanFromString.optional(),

    /**
     * Stripe (donations). Server-side only. Test keys (sk_test_/rk_test_) are
     * the default; a live key is refused unless STRIPE_LIVE_ENABLED=true.
     */
    STRIPE_SECRET_KEY: z
      .string()
      .trim()
      .regex(/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/, "must be a Stripe secret or restricted key")
      .optional(),
    STRIPE_WEBHOOK_SECRET: z
      .string()
      .trim()
      .regex(/^whsec_[A-Za-z0-9]+$/, "must be a Stripe webhook signing secret")
      .optional(),
    /** Public by design (the browser loads Stripe with it): the embedded card form on the donate page. */
    STRIPE_PUBLISHABLE_KEY: z
      .string()
      .trim()
      .regex(/^pk_(test|live)_[A-Za-z0-9]+$/, "must be a Stripe publishable key")
      .optional(),
    STRIPE_LIVE_ENABLED: booleanFromString.default(false),
    /** NODE_ENV=test only: the Playwright API answers from scripted Checkout sessions instead of Stripe (stripe-fixture.gateway.ts). */
    STRIPE_FIXTURE: booleanFromString.default(false),
    /** Stripe's no-code customer-portal login link (monthly donors manage their donation there). */
    STRIPE_CUSTOMER_PORTAL_URL: z.url({ protocol: /^https$/ }).optional(),
    /** Minutes between fee fill-in runs for Stripe entries whose fee wasn't known yet (0 = off). */
    STRIPE_FEE_RECONCILE_MINUTES: z.coerce
      .number()
      .int()
      .min(0)
      .max(24 * 60)
      .default(15),
    /** The public site, for Checkout success/cancel URLs and the donation Origin check. */
    PUBLIC_SITE_URL: z.url({ protocol: /^https?$/ }).optional(),
    /** The Next.js server the API asks to revalidate public pages (internal address). */
    WEB_INTERNAL_URL: z.url({ protocol: /^https?$/ }).optional(),
    REVALIDATE_SECRET: z.string().min(32, "must be at least 32 characters").optional(),
    /** Environment defaults of the donation settings (data-model.md §1.1). */
    /** Default of the donations.enabled setting: Checkout is refused until donations open. */
    DONATIONS_ENABLED: booleanFromString.default(false),
    /** Environment defaults of the Treasury settings (pending client answers; data-model.md §1.1). */
    TREASURY_PUBLIC_RECIPIENT_NAMES: booleanFromString.default(false),
    TREASURY_PUBLISH_UNQUALIFIED: booleanFromString.default(false),
    TREASURY_WISE_CONNECTED: booleanFromString.default(false),
    TREASURY_DONATION_APPEAL: booleanFromString.default(false),
    TREASURY_SHOW_TEST_DONATIONS: booleanFromString.default(false),
    TREASURY_STATS_CURRENCY: z.enum(["EUR", "USD", "CHF"]).default("USD"),
    TREASURY_PUBLIC_TOOLBAR: booleanFromString.default(false),
    /**
     * Treasury supporting documents (overview §3.4): a private directory
     * outside every web root, owned by the API user, included in backups.
     * Defaults: production /var/lib/global-experiment/files, elsewhere
     * ./.data/files next to the API.
     */
    FILE_STORAGE_DIR: z.string().trim().min(1).optional(),
    /**
     * Background jobs (overview §3.3): "pgboss" (PostgreSQL queue, the
     * default) or "inprocess" (runs jobs at once in this process, no
     * durability — the default under NODE_ENV=test).
     */
    JOBS_DRIVER: z.enum(["pgboss", "inprocess"]).optional(),
    /** Private preview link (/donate?preview=<token>): a test checkout while donations are closed. */
    DONATIONS_PREVIEW_TOKEN: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{32,128}$/, "must be 32–128 letters, digits, - or _")
      .optional(),
    DONATIONS_MONTHLY: booleanFromString.default(false),
    DONATIONS_EXTRA_METHODS: booleanFromString.default(false),
    DONATIONS_PAYPAL_MONTHLY: booleanFromString.default(false),
    // Hosted Stripe Checkout for every donation (client review 2026-10-21); the embedded card form stays behind "embedded".
    DONATIONS_CHECKOUT: z.enum(["embedded", "hosted"]).default("hosted"),
    DONATIONS_DEFAULT_CURRENCY: z.enum(["EUR", "USD", "CHF"]).default("USD"),
    /**
     * The bot check of the public feedback and issue forms (Cloudflare Turnstile, ADR 023). The secret stays on the
     * server; the site key is public by design (the page shows the check with it). Without a secret in production,
     * submissions are refused (503), never accepted unchecked.
     */
    TURNSTILE_SECRET_KEY: z.string().trim().max(255).optional(),
    TURNSTILE_SITE_KEY: z.string().trim().max(255).optional(),
    /** NODE_ENV=test only: tokens are checked in-process ("fixture-pass" passes), with no call to Cloudflare. */
    TURNSTILE_FIXTURE: booleanFromString.default(false),
    /**
     * AI qualification of feedbacks and issues (ADR 025): off by default, so the API runs without a key. When on,
     * new submissions are queued for the provider (Anthropic) one at a time, within a daily cap. The key stays in
     * the API's environment on the server; it is never logged or sent to the site.
     */
    AI_QUALIFICATION_ENABLED: booleanFromString.default(false),
    ANTHROPIC_API_KEY: z.string().trim().max(500).optional(),
    AI_QUALIFICATION_MODEL: modelId.default("claude-haiku-5-5"),
    /** Optional: a field with a model of its own is asked in a request of its own. */
    AI_QUALIFICATION_MODEL_TRANSLATION: modelId.optional(),
    AI_QUALIFICATION_MODEL_ADVICE: modelId.optional(),
    AI_QUALIFICATION_MODEL_SIGNIFICANCE: modelId.optional(),
    AI_QUALIFICATION_MODEL_COMMENT: modelId.optional(),
    AI_QUALIFICATION_MODEL_EXPERTISE: modelId.optional(),
    /** Runs started per UTC day; beyond it, submissions wait for the next day. */
    AI_QUALIFICATION_DAILY_CAP: z.coerce.number().int().min(0).max(10_000).default(100),
    /** Attempts of one run, retries included, before it is marked failed. */
    AI_QUALIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    AI_QUALIFICATION_TIMEOUT_SECONDS: z.coerce.number().int().min(5).max(600).default(60),
    /** NODE_ENV=test only: a built-in fake provider answers (the browser tests); no call to Anthropic. */
    AI_QUALIFICATION_FIXTURE: booleanFromString.default(false),
    /**
     * Public Statistics: the small-number rule's smallest group. A breakdown row below it is pooled into Other, and a
     * count from 1 to one less is withheld, so no small group can be singled out.
     */
    STATS_MIN_GROUP: z.coerce.number().int().min(2).max(1_000).default(10),
    /**
     * Public Statistics: the Matomo the visitor figures are read from, server-side only. All three or none; without
     * them every Matomo figure is unavailable and the API runs as usual. The token is a view-only user's.
     */
    MATOMO_API_URL: z.url({ protocol: /^https?$/ }).optional(),
    MATOMO_SITE_ID: z.coerce.number().int().min(1).optional(),
    MATOMO_TOKEN_AUTH: z
      .string()
      .regex(/^[0-9a-f]{32}$/, "must be a Matomo token (32 hexadecimal characters)")
      .optional(),
  })
  .transform((env, context) => {
    const production = env.NODE_ENV === "production";
    const pglite = PGLITE_URL.test(env.DATABASE_URL);
    if (pglite && production) {
      context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "pglite: is for local development only" });
    }
    if (pglite && env.JOBS_DRIVER === "pgboss") {
      context.addIssue({ code: "custom", path: ["JOBS_DRIVER"], message: "pgboss needs a PostgreSQL server; leave it unset with pglite:" });
    }
    if (production && !env.ADMIN_ALLOWED_ORIGINS) {
      context.addIssue({ code: "custom", path: ["ADMIN_ALLOWED_ORIGINS"], message: "is required in production" });
    }
    if (production && env.COOKIE_SECURE === false) {
      context.addIssue({ code: "custom", path: ["COOKIE_SECURE"], message: "cannot be false in production" });
    }
    if (env.STRIPE_FIXTURE && env.NODE_ENV !== "test") {
      context.addIssue({ code: "custom", path: ["STRIPE_FIXTURE"], message: "is only allowed when NODE_ENV is test" });
    }
    if (env.TURNSTILE_FIXTURE && env.NODE_ENV !== "test") {
      context.addIssue({ code: "custom", path: ["TURNSTILE_FIXTURE"], message: "is only allowed when NODE_ENV is test" });
    }
    if (production && (TURNSTILE_DOCUMENTED_TEST_KEYS.secretKeys as readonly string[]).includes(env.TURNSTILE_SECRET_KEY ?? "")) {
      context.addIssue({
        code: "custom",
        path: ["TURNSTILE_SECRET_KEY"],
        message: "is one of Cloudflare's test keys, which check nothing; use the real secret in production",
      });
    }
    if (production && (TURNSTILE_DOCUMENTED_TEST_KEYS.siteKeys as readonly string[]).includes(env.TURNSTILE_SITE_KEY ?? "")) {
      context.addIssue({
        code: "custom",
        path: ["TURNSTILE_SITE_KEY"],
        message: "is one of Cloudflare's test keys, which check nothing; use the real site key in production",
      });
    }
    if (env.AI_QUALIFICATION_FIXTURE && env.NODE_ENV !== "test") {
      context.addIssue({ code: "custom", path: ["AI_QUALIFICATION_FIXTURE"], message: "is only allowed when NODE_ENV is test" });
    }
    if (env.AI_QUALIFICATION_ENABLED && !env.ANTHROPIC_API_KEY && !env.AI_QUALIFICATION_FIXTURE && env.NODE_ENV !== "test") {
      context.addIssue({ code: "custom", path: ["ANTHROPIC_API_KEY"], message: "is required when AI_QUALIFICATION_ENABLED is true" });
    }
    const stripeLive = Boolean(env.STRIPE_SECRET_KEY && /_live_/.test(env.STRIPE_SECRET_KEY));
    if (stripeLive && !env.STRIPE_LIVE_ENABLED) {
      context.addIssue({ code: "custom", path: ["STRIPE_SECRET_KEY"], message: "is a live key; set STRIPE_LIVE_ENABLED=true to allow it" });
    }
    if (env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY && /_live_/.test(env.STRIPE_PUBLISHABLE_KEY) !== stripeLive) {
      context.addIssue({ code: "custom", path: ["STRIPE_PUBLISHABLE_KEY"], message: "must be in the same mode (test or live) as STRIPE_SECRET_KEY" });
    }
    if (production && env.STRIPE_SECRET_KEY) {
      for (const key of ["STRIPE_WEBHOOK_SECRET", "PUBLIC_SITE_URL", "WEB_INTERNAL_URL", "REVALIDATE_SECRET"] as const) {
        if (!env[key]) context.addIssue({ code: "custom", path: [key], message: "is required in production when Stripe is configured" });
      }
    }
    const matomoSet = [env.MATOMO_API_URL, env.MATOMO_SITE_ID, env.MATOMO_TOKEN_AUTH].filter((value) => value !== undefined).length;
    if (matomoSet > 0 && matomoSet < 3) {
      context.addIssue({ code: "custom", path: ["MATOMO_API_URL"], message: "MATOMO_API_URL, MATOMO_SITE_ID and MATOMO_TOKEN_AUTH go together" });
    }
    if (production && env.MATOMO_API_URL && new URL(env.MATOMO_API_URL).protocol !== "https:") {
      context.addIssue({ code: "custom", path: ["MATOMO_API_URL"], message: "must be https in production (the token is sent to it)" });
    }
    const id = (value: string | undefined) => (value ? value : undefined);
    return {
      nodeEnv: env.NODE_ENV,
      host: env.API_HOST,
      port: env.API_PORT,
      databaseUrl: env.DATABASE_URL,
      logLevel: env.LOG_LEVEL ?? (production ? "info" : env.NODE_ENV === "test" ? "silent" : "debug"),
      adminAllowedOrigins: env.ADMIN_ALLOWED_ORIGINS ?? ["http://localhost:3000", "http://localhost:3100"],
      session: {
        idleMinutes: env.ADMIN_SESSION_IDLE_MINUTES,
        maxDays: env.ADMIN_SESSION_MAX_DAYS,
      },
      trustProxyHops: env.TRUST_PROXY_HOPS,
      cookieSecure: env.COOKIE_SECURE ?? production,
      stripe: {
        secretKey: id(env.STRIPE_SECRET_KEY),
        webhookSecret: id(env.STRIPE_WEBHOOK_SECRET),
        publishableKey: id(env.STRIPE_PUBLISHABLE_KEY),
        /** Events from the other mode (live vs test) are ignored. */
        livemode: stripeLive,
        customerPortalUrl: id(env.STRIPE_CUSTOMER_PORTAL_URL),
        feeReconcileMinutes: env.STRIPE_FEE_RECONCILE_MINUTES,
        fixture: env.STRIPE_FIXTURE,
      },
      publicSiteUrl: new URL(env.PUBLIC_SITE_URL ?? "http://localhost:3000").origin,
      revalidation: {
        webUrl: new URL(env.WEB_INTERNAL_URL ?? "http://127.0.0.1:3000").origin,
        secret: id(env.REVALIDATE_SECRET),
      },
      treasuryDefaults: {
        publicRecipientNames: env.TREASURY_PUBLIC_RECIPIENT_NAMES,
        publishUnqualified: env.TREASURY_PUBLISH_UNQUALIFIED,
        wiseConnected: env.TREASURY_WISE_CONNECTED,
        donationAppeal: env.TREASURY_DONATION_APPEAL,
        showTestDonations: env.TREASURY_SHOW_TEST_DONATIONS,
        statsCurrency: env.TREASURY_STATS_CURRENCY,
        publicToolbar: env.TREASURY_PUBLIC_TOOLBAR,
      },
      fileStorageDir: env.FILE_STORAGE_DIR ?? (production ? "/var/lib/global-experiment/files" : ".data/files"),
      jobsDriver: env.JOBS_DRIVER ?? (env.NODE_ENV === "test" || pglite ? "inprocess" : "pgboss"),
      turnstile: turnstileConfig(env.NODE_ENV, id(env.TURNSTILE_SECRET_KEY), id(env.TURNSTILE_SITE_KEY), env.TURNSTILE_FIXTURE),
      aiQualification: {
        enabled: env.AI_QUALIFICATION_ENABLED,
        apiKey: id(env.ANTHROPIC_API_KEY),
        model: env.AI_QUALIFICATION_MODEL,
        /** Per-field models; a field missing here uses `model`. */
        fieldModels: {
          translation: env.AI_QUALIFICATION_MODEL_TRANSLATION,
          significance: env.AI_QUALIFICATION_MODEL_SIGNIFICANCE,
          comment: env.AI_QUALIFICATION_MODEL_COMMENT,
          advice: env.AI_QUALIFICATION_MODEL_ADVICE,
          expertise: env.AI_QUALIFICATION_MODEL_EXPERTISE,
        },
        dailyCap: env.AI_QUALIFICATION_DAILY_CAP,
        maxAttempts: env.AI_QUALIFICATION_MAX_ATTEMPTS,
        timeoutSeconds: env.AI_QUALIFICATION_TIMEOUT_SECONDS,
        fixture: env.AI_QUALIFICATION_FIXTURE,
      },
      donationPreviewToken: id(env.DONATIONS_PREVIEW_TOKEN),
      donationDefaults: {
        enabled: env.DONATIONS_ENABLED,
        monthly: env.DONATIONS_MONTHLY,
        extraMethods: env.DONATIONS_EXTRA_METHODS,
        paypalMonthly: env.DONATIONS_PAYPAL_MONTHLY,
        checkout: env.DONATIONS_CHECKOUT,
        defaultCurrency: env.DONATIONS_DEFAULT_CURRENCY,
      },
      statistics: {
        minGroup: env.STATS_MIN_GROUP,
        /** Null when Matomo isn't configured: every Matomo figure is then unavailable. */
        matomo:
          env.MATOMO_API_URL && env.MATOMO_SITE_ID && env.MATOMO_TOKEN_AUTH
            ? { url: env.MATOMO_API_URL.replace(/\/+$/, ""), siteId: env.MATOMO_SITE_ID, tokenAuth: env.MATOMO_TOKEN_AUTH }
            : null,
      },
    };
  });

export type AppConfig = z.output<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(issues: z.core.$ZodIssue[]) {
    // Variable names and rule messages only — never the offending values.
    const lines = issues.map((issue) => `- ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    super(`Invalid API environment configuration:\n${lines.join("\n")}`);
    this.name = "EnvValidationError";
  }
}

export function parseConfig(source: NodeJS.ProcessEnv): AppConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) throw new EnvValidationError(result.error.issues);
  return result.data;
}
