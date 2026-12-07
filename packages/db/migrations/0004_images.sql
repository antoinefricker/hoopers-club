CREATE TYPE "public"."min_role" AS ENUM('admin', 'manager', 'editor', 'member', 'viewer', 'public');--> statement-breakpoint
CREATE TABLE "images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" text NOT NULL,
	"alt_text" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"min_role" "min_role" DEFAULT 'viewer' NOT NULL,
	"scope_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "images_mime_type_allowed" CHECK ("images"."mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "images_size_bytes_positive" CHECK ("images"."size_bytes" > 0),
	CONSTRAINT "images_width_positive" CHECK ("images"."width" > 0),
	CONSTRAINT "images_height_positive" CHECK ("images"."height" > 0)
);
--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "images_scope_id_idx" ON "images" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "images_created_at_idx" ON "images" USING btree ("created_at");