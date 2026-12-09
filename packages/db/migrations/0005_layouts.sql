CREATE TYPE "public"."layout_content_type" AS ENUM('page', 'post');--> statement-breakpoint
CREATE TABLE "layout_block_images" (
	"block_id" uuid NOT NULL,
	"image_id" uuid NOT NULL,
	CONSTRAINT "layout_block_images_block_id_image_id_pk" PRIMARY KEY("block_id","image_id")
);
--> statement-breakpoint
CREATE TABLE "layout_block_types" (
	"content_type" "layout_content_type" NOT NULL,
	"block_type" text NOT NULL,
	CONSTRAINT "layout_block_types_content_type_block_type_pk" PRIMARY KEY("content_type","block_type")
);
--> statement-breakpoint
CREATE TABLE "layout_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"layout_id" uuid NOT NULL,
	"type" text NOT NULL,
	"position" integer NOT NULL,
	"min_role" "min_role" DEFAULT 'public' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "layout_blocks_position_non_negative" CHECK ("layout_blocks"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "layouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_type" "layout_content_type" NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "layouts_version_positive" CHECK ("layouts"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "layout_block_images" ADD CONSTRAINT "layout_block_images_block_id_layout_blocks_id_fk" FOREIGN KEY ("block_id") REFERENCES "public"."layout_blocks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "layout_block_images" ADD CONSTRAINT "layout_block_images_image_id_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."images"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "layout_blocks" ADD CONSTRAINT "layout_blocks_layout_id_layouts_id_fk" FOREIGN KEY ("layout_id") REFERENCES "public"."layouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "layouts" ADD CONSTRAINT "layouts_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "layout_block_images_image_id_idx" ON "layout_block_images" USING btree ("image_id");--> statement-breakpoint
CREATE INDEX "layout_blocks_layout_id_position_idx" ON "layout_blocks" USING btree ("layout_id","position");--> statement-breakpoint
-- Reference data, not demo data: every environment needs the built-in block types enabled.
INSERT INTO "layout_block_types" ("content_type", "block_type")
SELECT c.content_type, b.block_type
FROM unnest(enum_range(NULL::"public"."layout_content_type")) AS c(content_type),
     unnest(ARRAY['markdown', 'separator', 'gallery']) AS b(block_type)
ON CONFLICT DO NOTHING;
