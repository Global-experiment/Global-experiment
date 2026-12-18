# 004. Server-Side Secrets and Baseline Security Headers

## Status

Accepted

**Amended (2026-12-18):** `src/shared/config/env.ts` no longer exists. The API validates its settings at start-up with one Zod schema in `apps/api/src/common/config/env.ts`; the website reads its few server-only variables where it uses them (`src/shared/config/adminApi.ts`, `src/app/api/revalidate/route.ts`). The rule is unchanged: no secret reaches the browser or the repository. The text below is kept as the record.

## Context

The Global Experiment repository is public. No credential (Notion token,
database connection string, future Stripe/Wise/AI/email keys) may ever
reach the browser or be committed to source control.

## Decision

- All secrets are read from environment variables, validated at first use
  through a single Zod schema (`src/shared/config/env.ts`), which fails
  fast with a descriptive error rather than allowing a partially-configured
  app to run.
- `.env.local` is gitignored; `.env.example` (committed) documents every
  variable with no real values. `npm run setup` writes a contributor's
  `.env.local` with local-only values and generated secrets; no production
  secret is ever needed to develop (2026-11-03).
- Any variable intentionally exposed to the browser must use Next.js's
  `NEXT_PUBLIC_` prefix and must be individually justified — none exist in
  v0.1 today (Documentation is server-rendered; no integration needs
  client-side exposure yet).
- A baseline set of security response headers
  (`src/shared/security/headers.ts`) is applied to every response via
  `next.config.ts`: `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, a `Content-Security-Policy`, and
  `Strict-Transport-Security` in production. See
  [010-nonce-based-csp](./010-nonce-based-csp.md) for why the CSP allows
  `'unsafe-inline'` for scripts rather than using a nonce — a nonce was
  tried first and found to require force-dynamic rendering on every page.
- Errors surfaced to end users go through `src/shared/errors/`
  (`AppError` and subclasses), which never expose stack traces or provider
  error bodies; `toSafeErrorResponse()` maps internal/provider failures to
  a generic user-facing message while the original error is still logged
  server-side.

## Why Chosen

- Fail-fast env validation catches misconfiguration in development/CI
  before it reaches production, rather than surfacing as a confusing
  runtime error mid-request.
- A single source of truth for parsed config prevents ad hoc
  `process.env` reads scattered through the codebase, which are easy to
  accidentally expose or forget to validate.
- The CSP/security headers give a meaningful baseline immediately, before
  any third-party script or analytics tool is introduced — those will
  require explicit, documented CSP source additions when they arrive (see
  "Open decisions" in `overview.md`).

## Alternatives Considered

- **Validate env vars ad hoc where used** — rejected: inconsistent, easy to
  miss a case, no single place to see the full configuration surface.
- **No CSP for v0.1, add later when third-party scripts arrive** —
  rejected: cheap to establish a strict baseline now and loosen it
  deliberately later; starting strict is safer than starting open.

## Trade-offs

- The current CSP allows `'unsafe-inline'` for styles, a pragmatic
  accommodation for Next.js/Tailwind's current output.
- Env validation is lazy (triggered on first use by the module that needs
  it, e.g. the future Notion client or DB client) rather than eager at
  process start, so that commands not touching those integrations (e.g.
  `next build` for pages with no external dependency yet) don't require
  every secret to be present. This trades a small amount of "fail fast at
  boot" guarantee for not blocking unrelated work during incremental
  development.

## Future Migration Implications

As Stripe, Wise, AI, and email integrations are added, each introduces its
own env vars validated through the same schema, and its own narrow CSP
additions. The pattern established here should be reused, not reinvented,
per integration.
