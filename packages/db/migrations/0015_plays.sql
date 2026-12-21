CREATE TABLE "plays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"court" text NOT NULL,
	"extent" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"data" jsonb NOT NULL,
	"publication_status" "publication_status" DEFAULT 'draft' NOT NULL,
	"scope_id" uuid,
	"min_role" "min_role" DEFAULT 'public' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plays_version_positive" CHECK ("plays"."version" > 0),
	CONSTRAINT "plays_schema_version_positive" CHECK ("plays"."schema_version" > 0),
	CONSTRAINT "plays_court_valid" CHECK ("plays"."court" IN ('fiba', 'nba')),
	CONSTRAINT "plays_extent_valid" CHECK ("plays"."extent" IN ('full', 'half')),
	CONSTRAINT "plays_title_not_blank" CHECK (char_length(btrim("plays"."title")) > 0)
);
--> statement-breakpoint
ALTER TABLE "plays" ADD CONSTRAINT "plays_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plays" ADD CONSTRAINT "plays_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plays_scope_id_idx" ON "plays" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "plays_library_idx" ON "plays" USING btree ("updated_at" DESC NULLS LAST,"id");