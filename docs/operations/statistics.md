# Public statistics: operations

How the public Statistics get their numbers, in general terms. The decision
and its rules are in [ADR 026](../architecture/decisions/026-public-statistics.md).
Server details and release records stay in the maintainer's private
operations folder ([README](README.md)).

## Settings (API, on the server only)

| Variable | What it is |
|---|---|
| `MATOMO_API_URL` | The Matomo address the API reads reports from (https in production). |
| `MATOMO_SITE_ID` | The Matomo site of the public website. |
| `MATOMO_TOKEN_AUTH` | The token of a **view-only** Matomo user. Entered by the maintainer on the server; never committed, printed or sent to the browser. |
| `STATS_MIN_GROUP` | The smallest group a breakdown shows (default 10). |

The three Matomo settings go together: all three or none. Without them the
API runs normally and every visitor figure answers that its source is
unavailable. Locally nothing is needed: tests use a fake Matomo.

## The view-only user and its token

- The token belongs to a Matomo user with **view** access to the public site
  only, never a super user. It is created in Matomo (Personal → Security,
  "Only allow secure requests") with an expiry date.
- **Before it expires**, the maintainer creates a new token the same way,
  puts it on the server, and restarts the API. Until then the old one keeps
  working; after expiry the visitor figures show "No data" and the API logs
  that Matomo refused the token (once).
- Rotating Matomo's own salt invalidates every token: do it before creating
  the view-only token, never after.

## When Matomo is unavailable

The API keeps the last good daily rows in memory and serves them as
**stale**; after a restart without Matomo, the visitor figures are
**unavailable**. It retries after 60 s. Feedbacks and issues don't depend on
Matomo.

## Archiving

Matomo's reports are built by its archiver on the server (hourly), not by
browsers. A new day's figures appear after the next run.
