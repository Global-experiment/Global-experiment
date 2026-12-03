import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";

/**
 * Migrations 0023–0025 (OPS-20, OPS-21): one type property. The record's "Feedback type" or "Issue type" holds
 * several values (0023 + 0024), filled for the submissions sent before from the visitor's picks, only where empty
 * (0025). On a database carried over from 0022 with rows in it, through Drizzle's own migrator.
 */
const MIGRATIONS = fileURLToPath(new URL("../../../drizzle", import.meta.url));
const journal = JSON.parse(readFileSync(join(MIGRATIONS, "meta/_journal.json"), "utf8")) as { entries: { idx: number; tag: string }[] };
const AT_0022 = journal.entries.findIndex((entry) => entry.tag.startsWith("0023_"));
const FILL = journal.entries.find((entry) => entry.tag.startsWith("0025_"))!.tag;

const opened: PGlite[] = [];
const tempDirs: string[] = [];
afterEach(async () => {
  for (const client of opened.splice(0)) await client.close();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folder(count: number): string {
  const dir = mkdtempSync(join(tmpdir(), "ge-migrations-"));
  tempDirs.push(dir);
  cpSync(join(MIGRATIONS, "meta"), join(dir, "meta"), { recursive: true });
  const entries = journal.entries.slice(0, count);
  for (const { tag } of entries) cpSync(join(MIGRATIONS, `${tag}.sql`), join(dir, `${tag}.sql`));
  writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  return dir;
}

const rows = async <T = Record<string, unknown>>(client: PGlite, query: string) => (await client.query<T>(query)).rows;
const typesOf = (client: PGlite) =>
  rows(client, "select s.body, a.kind, a.type_key from submission_assigned_types a join submissions s on s.id = a.submission_id order by s.body, a.type_key");
const counts = (client: PGlite) =>
  rows(
    client,
    "select (select count(*)::int from submissions) as submissions, (select count(*)::int from submission_type_links) as picks, (select count(*)::int from submissions where type_key is not null) as typed",
  );

/** Made-up submissions as they were before 0023: picks as sent, an admin's single type on some. */
async function sentBefore(client: PGlite) {
  await client.exec(`
    INSERT INTO submissions (kind, submitted_kind, body) VALUES
      ('feedback', 'feedback', 'A: two picks'),
      ('issue', 'issue', 'B: an admin type'),
      ('issue', 'feedback', 'C: moved to issue'),
      ('feedback', 'feedback', 'D: no pick');
    INSERT INTO submission_type_links (submission_id, kind, type_key)
      SELECT id, 'feedback', k FROM submissions, unnest(array['enhancement', 'ux_friction']) k WHERE body = 'A: two picks';
    INSERT INTO submission_type_links (submission_id, kind, type_key)
      SELECT id, 'issue', k FROM submissions, unnest(array['crash', 'data_loss']) k WHERE body = 'B: an admin type';
    INSERT INTO submission_type_links (submission_id, kind, type_key) SELECT id, 'feedback', 'praise' FROM submissions WHERE body = 'C: moved to issue';
    UPDATE submissions SET type_key = 'functional_bug' WHERE body = 'B: an admin type';
  `);
}

describe("migrations 0023–0025 — one type property", () => {
  it("fills the record's types from the admin's type, else the visitor's picks of the current kind, and changes nothing else", async () => {
    expect(AT_0022).toBeGreaterThan(0);
    const client = new PGlite();
    opened.push(client);
    await migrate(drizzle(client), { migrationsFolder: folder(AT_0022) });
    await sentBefore(client);
    const before = await counts(client);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });

    expect(await typesOf(client)).toEqual([
      { body: "A: two picks", kind: "feedback", type_key: "enhancement" },
      { body: "A: two picks", kind: "feedback", type_key: "ux_friction" },
      { body: "B: an admin type", kind: "issue", type_key: "functional_bug" },
    ]);
    // Nothing deleted or cleared: the picks and the old column stay, unused.
    expect(await counts(client)).toEqual(before);
    expect(before).toEqual([{ submissions: 4, picks: 5, typed: 1 }]);
  });

  it("is idempotent: run again, it leaves every submission with types alone", async () => {
    const client = new PGlite();
    opened.push(client);
    await migrate(drizzle(client), { migrationsFolder: folder(AT_0022) });
    await sentBefore(client);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
    // An admin clears A's types and gives D one after the release.
    await client.exec(`
      DELETE FROM submission_assigned_types WHERE submission_id = (SELECT id FROM submissions WHERE body = 'A: two picks') AND type_key = 'ux_friction';
      INSERT INTO submission_assigned_types (submission_id, kind, type_key) SELECT id, 'feedback', 'praise' FROM submissions WHERE body = 'D: no pick';
    `);
    const after = await typesOf(client);
    await client.exec(readFileSync(join(MIGRATIONS, `${FILL}.sql`), "utf8").replaceAll("--> statement-breakpoint", ""));
    expect(await typesOf(client)).toEqual(after);
  });

  it("keeps each type with the submission's kind", async () => {
    const client = new PGlite();
    opened.push(client);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
    await client.exec(`INSERT INTO submissions (kind, submitted_kind, body) VALUES ('feedback', 'feedback', 'E')`);
    await expect(
      client.exec(`INSERT INTO submission_assigned_types (submission_id, kind, type_key) SELECT id, 'feedback', 'crash' FROM submissions WHERE body = 'E'`),
    ).rejects.toThrow(/submission_assigned_types_type_fk/);
    await client.exec(
      `INSERT INTO submission_assigned_types (submission_id, kind, type_key) SELECT id, 'feedback', 'praise' FROM submissions WHERE body = 'E'`,
    );
    await expect(client.exec(`UPDATE submissions SET kind = 'issue' WHERE body = 'E'`)).rejects.toThrow(/submission_assigned_types_submission_fk/);
  });
});
