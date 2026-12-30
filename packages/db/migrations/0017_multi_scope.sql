CREATE TABLE "image_scopes" (
	"image_id" uuid NOT NULL,
	"scope_id" uuid NOT NULL,
	CONSTRAINT "image_scopes_image_id_scope_id_pk" PRIMARY KEY("image_id","scope_id")
);
--> statement-breakpoint
CREATE TABLE "page_scopes" (
	"page_id" uuid NOT NULL,
	"scope_id" uuid NOT NULL,
	CONSTRAINT "page_scopes_page_id_scope_id_pk" PRIMARY KEY("page_id","scope_id")
);
--> statement-breakpoint
CREATE TABLE "play_scopes" (
	"play_id" uuid NOT NULL,
	"scope_id" uuid NOT NULL,
	CONSTRAINT "play_scopes_play_id_scope_id_pk" PRIMARY KEY("play_id","scope_id")
);
--> statement-breakpoint
CREATE TABLE "post_scopes" (
	"post_id" uuid NOT NULL,
	"scope_id" uuid NOT NULL,
	CONSTRAINT "post_scopes_post_id_scope_id_pk" PRIMARY KEY("post_id","scope_id")
);
--> statement-breakpoint
ALTER TABLE "pages" DROP CONSTRAINT "pages_scope_id_matches_mode";--> statement-breakpoint
-- Keep the access of existing content: each single scope becomes one link row.
INSERT INTO "page_scopes" ("page_id", "scope_id") SELECT "id", "scope_id" FROM "pages" WHERE "scope_id" IS NOT NULL;--> statement-breakpoint
INSERT INTO "post_scopes" ("post_id", "scope_id") SELECT "id", "scope_id" FROM "posts" WHERE "scope_id" IS NOT NULL;--> statement-breakpoint
INSERT INTO "play_scopes" ("play_id", "scope_id") SELECT "id", "scope_id" FROM "plays" WHERE "scope_id" IS NOT NULL;--> statement-breakpoint
INSERT INTO "image_scopes" ("image_id", "scope_id") SELECT "id", "scope_id" FROM "images" WHERE "scope_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "images" DROP CONSTRAINT "images_scope_id_scopes_id_fk";
--> statement-breakpoint
ALTER TABLE "pages" DROP CONSTRAINT "pages_scope_id_scopes_id_fk";
--> statement-breakpoint
ALTER TABLE "plays" DROP CONSTRAINT "plays_scope_id_scopes_id_fk";
--> statement-breakpoint
ALTER TABLE "posts" DROP CONSTRAINT "posts_scope_id_scopes_id_fk";
--> statement-breakpoint
ALTER TABLE "pages" ALTER COLUMN "scope_mode" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "pages" ALTER COLUMN "scope_mode" SET DEFAULT 'inherit'::text;--> statement-breakpoint
-- `scope` (one scope) and `none` (no scope) both become `own`; `none` has no link row.
UPDATE "pages" SET "scope_mode" = 'own' WHERE "scope_mode" IN ('none', 'scope');--> statement-breakpoint
DROP TYPE "public"."page_scope_mode";--> statement-breakpoint
CREATE TYPE "public"."page_scope_mode" AS ENUM('inherit', 'own');--> statement-breakpoint
ALTER TABLE "pages" ALTER COLUMN "scope_mode" SET DEFAULT 'inherit'::"public"."page_scope_mode";--> statement-breakpoint
ALTER TABLE "pages" ALTER COLUMN "scope_mode" SET DATA TYPE "public"."page_scope_mode" USING "scope_mode"::"public"."page_scope_mode";--> statement-breakpoint
DROP INDEX "images_scope_id_idx";--> statement-breakpoint
DROP INDEX "pages_scope_id_idx";--> statement-breakpoint
DROP INDEX "plays_scope_id_idx";--> statement-breakpoint
DROP INDEX "posts_scope_id_idx";--> statement-breakpoint
ALTER TABLE "image_scopes" ADD CONSTRAINT "image_scopes_image_id_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "image_scopes" ADD CONSTRAINT "image_scopes_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_scopes" ADD CONSTRAINT "page_scopes_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_scopes" ADD CONSTRAINT "page_scopes_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "play_scopes" ADD CONSTRAINT "play_scopes_play_id_plays_id_fk" FOREIGN KEY ("play_id") REFERENCES "public"."plays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "play_scopes" ADD CONSTRAINT "play_scopes_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_scopes" ADD CONSTRAINT "post_scopes_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_scopes" ADD CONSTRAINT "post_scopes_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "image_scopes_scope_id_idx" ON "image_scopes" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "page_scopes_scope_id_idx" ON "page_scopes" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "play_scopes_scope_id_idx" ON "play_scopes" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "post_scopes_scope_id_idx" ON "post_scopes" USING btree ("scope_id");--> statement-breakpoint
ALTER TABLE "images" DROP COLUMN "scope_id";--> statement-breakpoint
ALTER TABLE "pages" DROP COLUMN "scope_id";--> statement-breakpoint
ALTER TABLE "plays" DROP COLUMN "scope_id";--> statement-breakpoint
ALTER TABLE "posts" DROP COLUMN "scope_id";