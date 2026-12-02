CREATE TABLE "submission_expertise_suggestions" (
	"submission_id" uuid NOT NULL,
	"run" integer NOT NULL,
	"position" integer NOT NULL,
	"expertise_id" uuid NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submission_expertise_suggestions_pk" PRIMARY KEY("submission_id","run","position"),
	CONSTRAINT "submission_expertise_suggestions_once" UNIQUE("submission_id","run","expertise_id"),
	CONSTRAINT "submission_expertise_suggestions_run_positive" CHECK ("submission_expertise_suggestions"."run" > 0),
	CONSTRAINT "submission_expertise_suggestions_position_range" CHECK ("submission_expertise_suggestions"."position" between 1 and 3),
	CONSTRAINT "submission_expertise_suggestions_reason_length" CHECK ("submission_expertise_suggestions"."reason" is null or length("submission_expertise_suggestions"."reason") <= 300)
);
--> statement-breakpoint
CREATE TABLE "submission_qualifications" (
	"submission_id" uuid PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"run" integer DEFAULT 1 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"last_error" text,
	"prompt_version" text,
	"model" text,
	"suggested_type_key" text,
	"suggested_type_kind" text,
	"type_reason" text,
	"advice" text,
	"discard_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submission_qualifications_status_known" CHECK ("submission_qualifications"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "submission_qualifications_run_positive" CHECK ("submission_qualifications"."run" > 0),
	CONSTRAINT "submission_qualifications_attempts_range" CHECK ("submission_qualifications"."attempts" >= 0),
	CONSTRAINT "submission_qualifications_error_known" CHECK ("submission_qualifications"."last_error" is null or "submission_qualifications"."last_error" in ('timeout', 'rate_limited', 'provider_unavailable', 'provider_rejected', 'refused', 'invalid_reply', 'interrupted')),
	CONSTRAINT "submission_qualifications_prompt_version_length" CHECK ("submission_qualifications"."prompt_version" is null or length("submission_qualifications"."prompt_version") between 1 and 40),
	CONSTRAINT "submission_qualifications_model_length" CHECK ("submission_qualifications"."model" is null or length("submission_qualifications"."model") between 1 and 300),
	CONSTRAINT "submission_qualifications_type_pair" CHECK (("submission_qualifications"."suggested_type_key" is null) = ("submission_qualifications"."suggested_type_kind" is null)),
	CONSTRAINT "submission_qualifications_type_reason_length" CHECK ("submission_qualifications"."type_reason" is null or length("submission_qualifications"."type_reason") <= 300),
	CONSTRAINT "submission_qualifications_advice_known" CHECK ("submission_qualifications"."advice" is null or "submission_qualifications"."advice" in ('keep', 'feedback', 'issue', 'discard')),
	CONSTRAINT "submission_qualifications_discard_reason_known" CHECK ("submission_qualifications"."discard_reason" is null or ("submission_qualifications"."advice" = 'discard' and "submission_qualifications"."discard_reason" in ('spam', 'empty', 'abusive', 'other')))
);
--> statement-breakpoint
ALTER TABLE "submission_expertise_suggestions" ADD CONSTRAINT "submission_expertise_suggestions_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_expertise_suggestions" ADD CONSTRAINT "submission_expertise_suggestions_expertise_id_expertise_items_id_fk" FOREIGN KEY ("expertise_id") REFERENCES "public"."expertise_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_qualifications" ADD CONSTRAINT "submission_qualifications_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_qualifications" ADD CONSTRAINT "submission_qualifications_suggested_type_fk" FOREIGN KEY ("suggested_type_key","suggested_type_kind") REFERENCES "public"."submission_types"("key","kind") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "submission_expertise_suggestions_expertise_id_idx" ON "submission_expertise_suggestions" USING btree ("expertise_id");--> statement-breakpoint
CREATE INDEX "submission_qualifications_due_idx" ON "submission_qualifications" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "submission_qualifications_started_at_idx" ON "submission_qualifications" USING btree ("started_at");