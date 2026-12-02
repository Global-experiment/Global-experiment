-- Custom SQL migration file, put your code below! --
-- AI qualification of feedbacks and issues (ADR 025, OPS-20, OPS-21): a new permission to run a submission's
-- qualification again (each run is a paid call to the provider), granted to the roles that already handle
-- submissions (feedback.update): Rootadmin, Admin and Moderation (permissions.ts). No table changes.
INSERT INTO "admin_permissions" ("key", "module", "description") VALUES
  ('feedback.qualify', 'feedback', 'Run the AI qualification of feedbacks and issues again')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "admin_role_permissions" ("role_key", "permission_key") VALUES
  ('owner', 'feedback.qualify'),
  ('admin', 'feedback.qualify'),
  ('moderation', 'feedback.qualify')
ON CONFLICT ("role_key", "permission_key") DO NOTHING;
