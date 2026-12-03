-- Custom SQL migration file, put your code below! --
-- One type property (OPS-20, OPS-21): the record's "Feedback type" or "Issue type" now holds several values, in
-- submission_assigned_types (0024). This fills it for the submissions sent before, only where it is empty:
--   1. the type an admin already set (submissions.type_key), as it is the record's current value;
--   2. otherwise the visitor's picks (submission_type_links) of the submission's current kind (picks of a kind the
--      submission was moved away from don't belong to the new kind, and stay where they are).
-- Idempotent (a submission with any type is left alone), and nothing is deleted or changed: type_key and the picks
-- stay as they are, unused.
INSERT INTO "submission_assigned_types" ("submission_id", "kind", "type_key")
SELECT "s"."id", "s"."kind", "s"."type_key"
FROM "submissions" "s"
WHERE "s"."type_key" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "submission_assigned_types" "a" WHERE "a"."submission_id" = "s"."id")
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "submission_assigned_types" ("submission_id", "kind", "type_key")
SELECT "s"."id", "s"."kind", "l"."type_key"
FROM "submissions" "s"
JOIN "submission_type_links" "l" ON "l"."submission_id" = "s"."id" AND "l"."kind" = "s"."kind"
WHERE "s"."type_key" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "submission_assigned_types" "a" WHERE "a"."submission_id" = "s"."id")
ON CONFLICT DO NOTHING;
