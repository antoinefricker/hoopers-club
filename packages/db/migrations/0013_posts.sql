ALTER TYPE "public"."menu_target_type" ADD VALUE 'post' BEFORE 'url';--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "post_categories" (
	"post_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "post_categories_post_id_category_id_pk" PRIMARY KEY("post_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "post_tags" (
	"post_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "post_tags_post_id_tag_id_pk" PRIMARY KEY("post_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"layout_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text,
	"publication_status" "publication_status" DEFAULT 'draft' NOT NULL,
	"publication_start_date" timestamp with time zone,
	"publication_end_date" timestamp with time zone,
	"scope_id" uuid,
	"min_role" "min_role" DEFAULT 'public' NOT NULL,
	"seo_title" text,
	"seo_description" text,
	"seo_image_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "posts_layout_id_unique" UNIQUE("layout_id"),
	CONSTRAINT "posts_slug_unique" UNIQUE("slug"),
	CONSTRAINT "posts_version_positive" CHECK ("posts"."version" > 0),
	CONSTRAINT "posts_publication_dates_ordered" CHECK ("posts"."publication_start_date" IS NULL OR "posts"."publication_end_date" IS NULL OR "posts"."publication_end_date" > "posts"."publication_start_date"),
	CONSTRAINT "posts_published_has_start_date" CHECK ("posts"."publication_status" <> 'published' OR "posts"."publication_start_date" IS NOT NULL),
	CONSTRAINT "posts_excerpt_length" CHECK ("posts"."excerpt" IS NULL OR char_length("posts"."excerpt") <= 300)
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "menu_items" DROP CONSTRAINT "menu_items_route_known";--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "post_id" uuid;--> statement-breakpoint
ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_tags" ADD CONSTRAINT "post_tags_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_tags" ADD CONSTRAINT "post_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_layout_id_layouts_id_fk" FOREIGN KEY ("layout_id") REFERENCES "public"."layouts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_seo_image_id_images_id_fk" FOREIGN KEY ("seo_image_id") REFERENCES "public"."images"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_label_lower_unique" ON "categories" USING btree (lower("label"));--> statement-breakpoint
CREATE INDEX "post_categories_category_id_idx" ON "post_categories" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "post_tags_tag_id_idx" ON "post_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "posts_scope_id_idx" ON "posts" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "posts_seo_image_id_idx" ON "posts" USING btree ("seo_image_id");--> statement-breakpoint
CREATE INDEX "posts_feed_idx" ON "posts" USING btree ("publication_start_date" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_label_lower_unique" ON "tags" USING btree (lower("label"));--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_items_post_id_idx" ON "menu_items" USING btree ("post_id");--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_post_id_matches_type" CHECK ("menu_items"."post_id" IS NULL OR "menu_items"."target_type"::text = 'post');--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_route_known" CHECK ("menu_items"."route" IS NULL OR "menu_items"."route" IN ('login', 'account', 'blog'));