CREATE TYPE "public"."page_scope_mode" AS ENUM('inherit', 'none', 'scope');--> statement-breakpoint
CREATE TYPE "public"."publication_status" AS ENUM('draft', 'published', 'withdrawn');--> statement-breakpoint
CREATE TABLE "pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"layout_id" uuid NOT NULL,
	"parent_id" uuid,
	"slug" text NOT NULL,
	"path" text NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"publication_status" "publication_status" DEFAULT 'draft' NOT NULL,
	"publication_start_date" timestamp with time zone,
	"publication_end_date" timestamp with time zone,
	"scope_mode" "page_scope_mode" DEFAULT 'inherit' NOT NULL,
	"scope_id" uuid,
	"min_role" "min_role",
	"seo_title" text,
	"seo_description" text,
	"seo_image_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pages_layout_id_unique" UNIQUE("layout_id"),
	CONSTRAINT "pages_path_unique" UNIQUE("path"),
	CONSTRAINT "pages_parent_id_slug_unique" UNIQUE NULLS NOT DISTINCT("parent_id","slug"),
	CONSTRAINT "pages_position_non_negative" CHECK ("pages"."position" >= 0),
	CONSTRAINT "pages_version_positive" CHECK ("pages"."version" > 0),
	CONSTRAINT "pages_scope_id_matches_mode" CHECK (("pages"."scope_mode" = 'scope') = ("pages"."scope_id" IS NOT NULL)),
	CONSTRAINT "pages_publication_dates_ordered" CHECK ("pages"."publication_start_date" IS NULL OR "pages"."publication_end_date" IS NULL OR "pages"."publication_end_date" > "pages"."publication_start_date"),
	CONSTRAINT "pages_root_path_is_slug" CHECK ("pages"."parent_id" IS NOT NULL OR "pages"."path" = "pages"."slug"),
	CONSTRAINT "pages_empty_slug_only_at_root" CHECK ("pages"."slug" <> '' OR "pages"."parent_id" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "redirects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_path" text NOT NULL,
	"page_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "redirects_from_path_unique" UNIQUE("from_path")
);
--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_layout_id_layouts_id_fk" FOREIGN KEY ("layout_id") REFERENCES "public"."layouts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_parent_id_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_seo_image_id_images_id_fk" FOREIGN KEY ("seo_image_id") REFERENCES "public"."images"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redirects" ADD CONSTRAINT "redirects_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pages_parent_id_idx" ON "pages" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "pages_scope_id_idx" ON "pages" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "pages_seo_image_id_idx" ON "pages" USING btree ("seo_image_id");--> statement-breakpoint
CREATE INDEX "redirects_page_id_idx" ON "redirects" USING btree ("page_id");