# 026 — Public statistics

## Status

Accepted — 2026-12-15 (public Statistics, first release). Applies to the
public `GET /api/statistics` routes, the consent banner on public pages and
the Matomo instance the visitor figures come from.

Amended 2026-12-16: archived submissions count; feedbacks and issues start on
18 December 2026.

## Context

The association publishes statistics about the experiment: visits, page
views, where visitors come from, and participation (feedbacks and issues).
Visitor figures need web analytics; participation figures come from our own
database. Both must be published without exposing any individual visitor or
participant, and without tracking anyone who hasn't agreed to it.

## Decision

### Data path

- **Visitor figures** come from **Matomo, self-hosted** at
  `stats.globalexperiment.org` on the experiment's own server. No analytics
  data goes to a third party.
- The **API** reads Matomo's **daily reports** with one bulk request
  (`API.getBulkRequest`), as a **view-only** Matomo user. Its token lives only
  in the API's environment on the server (`MATOMO_TOKEN_AUTH`, ADR 004), is
  sent only in the request body, and is never logged or returned.
- The API keeps the daily rows **in memory**: finished days are fetched once;
  today and yesterday are fetched again every 15 minutes and after midnight.
  When Matomo fails, the API serves the last good rows marked **stale**, or
  marks the figures **unavailable**, and waits 60 s before asking again. The
  public routes never fail because of Matomo.
- **Participation figures** (feedbacks and issues submitted) are counted from
  the submissions table, per Zurich calendar day, by the kind the visitor sent
  (an admin's reclassification doesn't move them). **Archived submissions
  count too:** records are archived, never deleted (ADR 017), and a
  submission stays submitted. Separating ongoing from archived submissions
  comes later.
- The **public routes** return aggregates only: no row-level data, no
  personal data. They are rate-limited per client.
- Every statistic of the full list is in the answer from the start. One that
  isn't built yet answers `unavailable` with the reason `not_yet_available`;
  the page leaves it out. Building it later changes the value, not the shape.

### Consent-only analytics

- Public pages show a **"Data collection" banner** with Accept and Decline.
  The choice is stored in the visitor's browser (localStorage), not in a
  cookie, and asked again after 6 months. "Change data collection consent" at
  the bottom of the home page reopens it.
- **Before Accept, nothing from Matomo is requested**: no script, no tracking
  request, no cookie. After Accept, Matomo's tracker runs with its consent API
  (`requireConsent`, then `setConsentGiven`); Decline removes its cookies at
  once and nothing more is sent.
- **What is sent:** the page address without its query string or anchor, its
  title, and a referrer reduced to a public path or another site's origin.
  **Admin pages are never tracked**, and their content security policy doesn't
  allow Matomo (only public pages do, `src/shared/security/headers.ts`).
- **On the Matomo side:** the visitor's IP address is shortened by 2 bytes
  before it is stored or located; the country comes from **DB-IP Lite**
  (CC BY 4.0; the Statistics page links to db-ip.com); raw visit data is
  deleted after 180 days and reports after 25 months. Matomo ignores robots,
  automated browsers included.

### The small-number rule

- **`STATS_MIN_GROUP`** (default **10**): no group smaller than this is shown
  on its own.
- It applies to **breakdowns** (countries, regions, pages, top tiles). Headline
  **totals are always shown** (the association's decision of 2026-12-14). The
  scope is one code constant (`THRESHOLD_SCOPE`); set to `"all"` it withholds
  small totals too.
- In a breakdown, rows below the threshold are **pooled into "Other"**. If
  Other is still small, the smallest shown rows join it, and Unknown when no
  row is left, so that "total − shown rows" never reveals a small group.
  Countries are pooled within their region the same way. A top tile names a
  leader only when its row is shown and isn't tied.
- **With a location filter**, the visitor totals become breakdowns (a
  country's visits are a group) and follow the rule.
- The rule runs on the server, before anything is cached or sent.

### Start dates per source

- Each source has its own first day of data: **Matomo on 8 December 2026**
  (installed), **feedbacks and issues on 18 December 2026** (the public
  statistics release; the submissions before it are release tests).
- "All time" for a statistic starts at its own source's first day; the
  overview, and a custom period, start at the earliest one (8 December 2026).
- A period that ends before a source's first day answers **no data**, not 0:
  nothing was recorded then.
- Periods are Zurich calendar days. The change % compares the same elapsed
  days of the previous period.

## Consequences

- Visitor figures start from visitors who accepted. They are lower than the
  real traffic and shouldn't be read as a full count.
- Matomo runs on the production server. Its archiving runs hourly, outside
  release and staging runs.
- The view-only token expires. Renewing it is a maintainer task on the server
  ([operations/statistics.md](../../operations/statistics.md)).
- A restart of the API fetches every day since the first one again. That is
  cheap now; as the days grow, the first fetch should go month by month.
- Changing the threshold is a setting; changing its scope is a code change
  with tests.
