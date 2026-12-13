CREATE TABLE "invitation_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invitation_id" uuid NOT NULL,
	"role" "role" NOT NULL,
	"scope_id" uuid,
	CONSTRAINT "invitation_assignments_invitation_role_scope_unique" UNIQUE NULLS NOT DISTINCT("invitation_id","role","scope_id"),
	CONSTRAINT "invitation_assignments_admin_is_global" CHECK ("invitation_assignments"."role" <> 'admin' OR "invitation_assignments"."scope_id" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_scope_needs_role";--> statement-breakpoint
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_admin_is_global";--> statement-breakpoint
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_scope_id_scopes_id_fk";
--> statement-breakpoint
DROP INDEX "invitations_scope_id_idx";--> statement-breakpoint
ALTER TABLE "invitation_assignments" ADD CONSTRAINT "invitation_assignments_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_assignments" ADD CONSTRAINT "invitation_assignments_scope_id_scopes_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."scopes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_assignments_invitation_id_idx" ON "invitation_assignments" USING btree ("invitation_id");--> statement-breakpoint
CREATE INDEX "invitation_assignments_scope_id_idx" ON "invitation_assignments" USING btree ("scope_id");--> statement-breakpoint
-- Keep what existing invitations grant: one row for each invitation that has a role.
INSERT INTO "invitation_assignments" ("invitation_id", "role", "scope_id")
SELECT "id", "role", "scope_id" FROM "invitations" WHERE "role" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "invitations" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "invitations" DROP COLUMN "scope_id";