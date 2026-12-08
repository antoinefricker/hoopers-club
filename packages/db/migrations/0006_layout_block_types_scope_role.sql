ALTER TABLE "layout_block_types" DROP CONSTRAINT "layout_block_types_content_type_block_type_pk";--> statement-breakpoint
ALTER TABLE "layout_block_types" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "layout_block_types" ADD COLUMN "scope_id" uuid;--> statement-breakpoint
ALTER TABLE "layout_block_types" ADD COLUMN "min_role_to_add" "min_role";--> statement-breakpoint
ALTER TABLE "layout_block_types" ADD CONSTRAINT "layout_block_types_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "layout_block_types_scope_id_idx" ON "layout_block_types" USING btree ("scope_id");--> statement-breakpoint
ALTER TABLE "layout_block_types" ADD CONSTRAINT "layout_block_types_rule_unique" UNIQUE NULLS NOT DISTINCT("content_type","block_type","scope_id","min_role_to_add");--> statement-breakpoint
ALTER TABLE "layout_block_types" ADD CONSTRAINT "layout_block_types_min_role_to_add_can_edit" CHECK ("layout_block_types"."min_role_to_add" IS NULL OR "layout_block_types"."min_role_to_add" IN ('editor', 'manager', 'admin'));