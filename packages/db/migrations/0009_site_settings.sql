CREATE TABLE "site_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"header_color" text NOT NULL,
	"header_image_id" uuid,
	"header_logo_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "site_settings_singleton" CHECK ("site_settings"."id" = 1),
	CONSTRAINT "site_settings_title_length" CHECK (char_length("site_settings"."title") BETWEEN 1 AND 80),
	CONSTRAINT "site_settings_header_color_hex" CHECK ("site_settings"."header_color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_header_image_id_images_id_fk" FOREIGN KEY ("header_image_id") REFERENCES "public"."images"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_header_logo_id_images_id_fk" FOREIGN KEY ("header_logo_id") REFERENCES "public"."images"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- The table always has its one row, so a fresh install works. The values are written here and do
-- not read the code: a migration must not change when the code does.
INSERT INTO "site_settings" ("id", "title", "header_color") VALUES (1, 'HoopersClub', '#18181b');
