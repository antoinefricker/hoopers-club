// Roles, scopes and invitations. Better Auth only knows identities (see `auth.ts`); what a
// user may do is decided from these tables by `packages/core/access`.
import { relations, sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { user } from './auth';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * The roles that can be assigned. `user` is implicit for every account and `public` is a visitor,
 * so neither is stored.
 */
export const role = pgEnum('role', ['admin', 'manager', 'member', 'editor']);

/**
 * The minimum role needed to view a piece of content (an image, later a page or a post). Unlike
 * `role`, it holds every rank, including the implicit `viewer` and `public` (a visitor).
 */
export const minRole = pgEnum('min_role', [
  'admin',
  'manager',
  'editor',
  'member',
  'viewer',
  'public',
]);

/**
 * Named groups of content, created by an administrator. `name` is the identifier, a slug
 * (`equipe-jeunes`); `label` is the text shown to people (`Équipe Jeunes`).
 */
export const scopes = pgTable(
  'scopes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    label: text('label').notNull(),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  // Both texts are unique whatever their case, so that two scopes never look the same.
  (table) => [
    uniqueIndex('scopes_name_lower_unique').on(sql`lower(${table.name})`),
    uniqueIndex('scopes_label_lower_unique').on(sql`lower(${table.label})`),
  ],
);

/**
 * A role given to a user, on one scope or globally (`scope_id` null).
 * An `admin` is always global.
 */
export const roleAssignments = pgTable(
  'role_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: role('role').notNull(),
    // A scope in use cannot be deleted: the administration lists what blocks it.
    scopeId: uuid('scope_id').references(() => scopes.id, { onDelete: 'restrict' }),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  (table) => [
    // The same role on the same scope (or globally) is given once.
    unique('role_assignments_user_role_scope_unique')
      .on(table.userId, table.role, table.scopeId)
      .nullsNotDistinct(),
    check(
      'role_assignments_admin_is_global',
      sql`${table.role} <> 'admin' OR ${table.scopeId} IS NULL`,
    ),
    index('role_assignments_user_id_idx').on(table.userId),
    index('role_assignments_scope_id_idx').on(table.scopeId),
  ],
);

/**
 * An invitation to create an account. Its assignments are in `invitation_assignments` (none means
 * a plain viewer). Only a hash of the token is stored, so a database leak does not leak working
 * links.
 */
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Stored in lower case.
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    invitedBy: text('invited_by').references(() => user.id, { onDelete: 'set null' }),
    expiresAt: timestamptz('expires_at').notNull(),
    acceptedAt: timestamptz('accepted_at'),
    createdAt: timestamptz('created_at').defaultNow().notNull(),
  },
  (table) => [
    // An address has at most one pending invitation.
    uniqueIndex('invitations_pending_email_unique')
      .on(table.email)
      .where(sql`${table.acceptedAt} IS NULL`),
  ],
);

/**
 * A role an invitation gives, on one scope or globally (`scope_id` null). Accepting the invitation
 * turns each row into a role assignment. An `admin` is always global.
 */
export const invitationAssignments = pgTable(
  'invitation_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invitationId: uuid('invitation_id')
      .notNull()
      .references(() => invitations.id, { onDelete: 'cascade' }),
    role: role('role').notNull(),
    // A scope in use cannot be deleted: the administration lists what blocks it.
    scopeId: uuid('scope_id').references(() => scopes.id, { onDelete: 'restrict' }),
  },
  (table) => [
    // The same role on the same scope (or globally) is given once.
    unique('invitation_assignments_invitation_role_scope_unique')
      .on(table.invitationId, table.role, table.scopeId)
      .nullsNotDistinct(),
    check(
      'invitation_assignments_admin_is_global',
      sql`${table.role} <> 'admin' OR ${table.scopeId} IS NULL`,
    ),
    index('invitation_assignments_invitation_id_idx').on(table.invitationId),
    index('invitation_assignments_scope_id_idx').on(table.scopeId),
  ],
);

export const scopesRelations = relations(scopes, ({ many }) => ({
  assignments: many(roleAssignments),
}));

export const invitationsRelations = relations(invitations, ({ many }) => ({
  assignments: many(invitationAssignments),
}));

export const invitationAssignmentsRelations = relations(invitationAssignments, ({ one }) => ({
  invitation: one(invitations, {
    fields: [invitationAssignments.invitationId],
    references: [invitations.id],
  }),
  scope: one(scopes, { fields: [invitationAssignments.scopeId], references: [scopes.id] }),
}));

export const roleAssignmentsRelations = relations(roleAssignments, ({ one }) => ({
  user: one(user, { fields: [roleAssignments.userId], references: [user.id] }),
  scope: one(scopes, { fields: [roleAssignments.scopeId], references: [scopes.id] }),
}));
