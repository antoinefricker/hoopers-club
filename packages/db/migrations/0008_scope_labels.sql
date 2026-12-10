ALTER TABLE "scopes" ADD COLUMN "label" text;--> statement-breakpoint
UPDATE "scopes" SET "label" = "name";--> statement-breakpoint
ALTER TABLE "scopes" ALTER COLUMN "label" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "scopes_label_lower_unique" ON "scopes" USING btree (lower("label"));
