CREATE TYPE "public"."menu_target_type" AS ENUM('none', 'page', 'url', 'route');--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"menu_id" uuid NOT NULL,
	"parent_id" uuid,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"target_type" "menu_target_type" DEFAULT 'none' NOT NULL,
	"page_id" uuid,
	"url" text,
	"route" text,
	CONSTRAINT "menu_items_position_non_negative" CHECK ("menu_items"."position" >= 0),
	CONSTRAINT "menu_items_label_length" CHECK (char_length("menu_items"."label") BETWEEN 1 AND 60),
	CONSTRAINT "menu_items_page_id_matches_type" CHECK ("menu_items"."page_id" IS NULL OR "menu_items"."target_type" = 'page'),
	CONSTRAINT "menu_items_url_matches_type" CHECK (("menu_items"."target_type" = 'url') = ("menu_items"."url" IS NOT NULL)),
	CONSTRAINT "menu_items_route_matches_type" CHECK (("menu_items"."target_type" = 'route') = ("menu_items"."route" IS NOT NULL)),
	CONSTRAINT "menu_items_route_known" CHECK ("menu_items"."route" IS NULL OR "menu_items"."route" IN ('login', 'account')),
	CONSTRAINT "menu_items_url_web_address" CHECK ("menu_items"."url" IS NULL OR ("menu_items"."url" ~ '^https?://' AND char_length("menu_items"."url") <= 2048))
);
--> statement-breakpoint
CREATE TABLE "menus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "menus_key_unique" UNIQUE("key"),
	CONSTRAINT "menus_key_known" CHECK ("menus"."key" IN ('main', 'footer')),
	CONSTRAINT "menus_version_positive" CHECK ("menus"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_menu_id_menus_id_fk" FOREIGN KEY ("menu_id") REFERENCES "public"."menus"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_parent_id_menu_items_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menus" ADD CONSTRAINT "menus_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_items_menu_id_idx" ON "menu_items" USING btree ("menu_id");--> statement-breakpoint
CREATE INDEX "menu_items_parent_id_idx" ON "menu_items" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "menu_items_page_id_idx" ON "menu_items" USING btree ("page_id");
--> statement-breakpoint
-- The two menus always exist, so a fresh install works and the application never creates one. The
-- values are written here and do not read the code: a migration must not change when the code does.
INSERT INTO "menus" ("key") VALUES ('main'), ('footer');
