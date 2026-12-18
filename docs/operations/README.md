# Operations

How the site goes live, in general terms. Only the maintainer deploys and
has access to the production server and its data; contributors never need
either (see [CONTRIBUTING.md](../../CONTRIBUTING.md)).

**Release records and server notes are never kept in this repository**,
which is public. They live only in the maintainer's private operations
folder, outside any git working copy. Only the generic process below and the
client-facing note of each delivery ([docs/releases](../releases)) are here.

## A release

1. **Merged and green.** The change is merged into `develop` and the CI run
   on that commit passes (lint, types, tests on PGlite and on PostgreSQL 17,
   builds, commit messages, formatting).
2. **Security pre-flight.** An automatic check on the production server must
   pass, or the release stops: access by key only, a firewall that lets
   through nothing but web traffic and the maintainer's access, and
   protection against repeated sign-in attempts. The same check also runs on
   a schedule.
3. **Backup.** The database and the server's configuration are backed up
   just before the release. The backup is copied off the server and both
   copies' checksums must match.
4. **Migrations, rehearsed.** A release that changes the database is first
   rehearsed on a copy of production restored on the maintainer's machine.
   Before a migration removes a column or a link, the values it holds are
   counted; if any are real data, the client decides what happens to them
   before the migration is written.
5. **Deploy.** The services stop, the server moves to the released commit,
   installs, builds, applies the migrations and starts again; the health
   checks must answer. The site is offline for well under a minute.
6. **Checks without writing data.** Counts are compared with the rehearsal,
   the public pages and the admin sign-in page are opened, unsigned API
   requests must be refused, and the logs must show no error. Nothing is
   imported and no test data is created on production.
7. **Records.** The maintainer writes the release record (the commit, the CI
   run, the backup's checksum, the counts, the checks) in the private
   operations folder, never in the repository; the client gets a
   plain-language note in `docs/releases`.

## Rollback

Without a migration: the previous commit is deployed again. With a
migration that removed data: the backup taken in step 3 is restored, then
the previous commit is deployed; anything written after the release is lost,
which is why releases are checked right away.

## Daily backups

Besides the backup taken before each release, a scheduled job on the
production server backs up the database every day at 03:00 UTC:

- **What:** a `pg_dump` of the database in PostgreSQL's custom format, with
  a SHA-256 checksum file beside it. Settings and keys are never part of it.
- **Checked:** the job reads the dump back with `pg_restore --list` and
  fails if it can't.
- **Kept:** the newest dump of each of the last 14 days, 8 weeks and 12
  months. The job only ever deletes its own daily dumps and their checksum
  files; release backups and every other file are left alone.
- **Visible:** every run writes its result (OK, FAILED or SKIPPED), the
  file, its size and its checksum to a status file and one log line. The
  weekly server check also reports whether the last run was OK and how old
  the newest dump is, and fails if it is 26 hours old or more.
- **No clash with a release:** while a release runs, the job waits for it to
  finish (up to 90 minutes, then it skips that day and says so).

## Restoring a backup

Always restore into a new, empty database first, never straight over
production.

1. **Check the file.** In the backup folder, `sha256sum -c <dump>.sha256`
   must print `OK`, and `pg_restore --list <dump>` must list the tables.
2. **Restore into a throwaway database.**
   ```bash
   createdb <scratch-db>
   pg_restore --no-owner --no-acl --exit-on-error --dbname=<scratch-db> <dump>
   ```
3. **Compare.** Count the rows of every table in the throwaway database and
   compare them with production (or with the counts in the backup's record).
   Then `dropdb <scratch-db>`.
4. **Only if production itself must go back** (the client decides): stop
   the services, rename the current database aside with `ALTER DATABASE`
   (kept until the restore is checked, never dropped), create an empty
   database owned by the application's database user, restore the
   dump into it as that user, deploy the commit that matches the backup,
   start the services and run the release checks (step 6). Anything written
   after the backup was taken is lost.

To check that backups work without restoring anything, read the latest
status and log line, or run the same check the weekly server check runs. A
full restore test (steps 1–3) is worth doing every month and after any
change to the database or to the backup job.

## Secrets and settings

Production settings and keys live only on the server, outside the
repository, readable only by the services that need them. They are never
committed, never printed in logs or records, and never needed by a
contributor: `npm run setup` gives every machine its own local values
(see [.env.example](../../.env.example)).

## Also here

- [stripe.md](stripe.md) — how donations connect to Stripe
- [statistics.md](statistics.md) — the public statistics' settings, Matomo
  token and archiving
- [github-collaboration.md](github-collaboration.md) — the rules GitHub
  enforces on `main` and `develop` (ruleset "Secu", applied 2026-11-09)
