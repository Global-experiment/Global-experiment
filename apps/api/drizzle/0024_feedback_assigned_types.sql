CREATE TABLE "submission_assigned_types" (
	"submission_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"type_key" text NOT NULL,
	CONSTRAINT "submission_assigned_types_pk" PRIMARY KEY("submission_id","type_key")
);
--> statement-breakpoint
ALTER TABLE "submission_assigned_types" ADD CONSTRAINT "submission_assigned_types_submission_fk" FOREIGN KEY ("submission_id","kind") REFERENCES "public"."submissions"("id","kind") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_assigned_types" ADD CONSTRAINT "submission_assigned_types_type_fk" FOREIGN KEY ("type_key","kind") REFERENCES "public"."submission_types"("key","kind") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "submission_assigned_types_type_key_idx" ON "submission_assigned_types" USING btree ("type_key");