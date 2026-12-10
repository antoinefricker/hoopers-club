import { randomUUID } from 'node:crypto';

import { type Database, schema } from '@hoopers-club/db';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import {
  AccessError,
  FOREIGN_KEY_VIOLATION,
  isConstraintViolation,
  UNIQUE_VIOLATION,
} from './errors';
import {
  countAdmins,
  type Executor,
  getActor,
  getAssignments,
  senderCanStillInvite,
} from './queries.server';
import {
  canAssign,
  canDeleteUser,
  canInvite,
  canManageInvitation,
  canManageScopes,
  canRevoke,
} from './rules';
import { acceptInvitationSchema, invitationSchema, scopeInputSchema } from './schemas';
import { generateToken, hashToken } from './tokens';
import type { Actor, Assignment } from './types';

const { user, account, roleAssignments, scopes, invitations, images, layoutBlockTypes, pages } =
  schema;

export const INVITATION_VALIDITY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Loads an account that must exist. */
async function requireActor(tx: Executor, userId: string): Promise<Actor> {
  const actor = await getActor(tx, userId);
  if (!actor) throw new AccessError('user_not_found');
  return actor;
}

/**
 * Locks the global admin assignments until the end of the transaction. Operations that could
 * remove an admin take this lock first, so that two of them running together cannot each see
 * "another admin remains" and leave the site without one. Later reads then see the other
 * operation's result.
 */
async function lockAdmins(tx: Transaction) {
  await tx
    .select({ id: roleAssignments.id })
    .from(roleAssignments)
    .where(eq(roleAssignments.role, 'admin'))
    .for('update');
}

function sameAssignment(a: Assignment, b: Assignment) {
  return a.role === b.role && a.scopeId === b.scopeId;
}

// --- Scopes ---------------------------------------------------------------------------------

/** What an admin gives to create or rename a scope; a missing or empty name is the slug of the label. */
export type ScopeInput = { label: string; name?: string };

/** The refusal for a text that another scope already has, told apart by the index that caught it. */
function taken(error: unknown): AccessError | null {
  if (isConstraintViolation(error, UNIQUE_VIOLATION, 'scopes_name_lower_unique')) {
    return new AccessError('scope_name_taken');
  }
  if (isConstraintViolation(error, UNIQUE_VIOLATION, 'scopes_label_lower_unique')) {
    return new AccessError('scope_label_taken');
  }
  return null;
}

/**
 * Creates a scope. Only an admin may. The label is kept as typed and the name is stored as a
 * slug; both are unique whatever their case.
 */
export async function createScope(db: Database, actorId: string, input: ScopeInput) {
  const parsed = scopeInputSchema.parse(input);

  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    if (!canManageScopes(actor)) throw new AccessError('insufficient_role');

    try {
      const [created] = await tx.insert(scopes).values(parsed).returning();
      return created!;
    } catch (error) {
      throw taken(error) ?? error;
    }
  });
}

/** Renames a scope: its label and its name, stored as a slug. Only an admin may. */
export async function renameScope(
  db: Database,
  actorId: string,
  scopeId: string,
  input: ScopeInput,
) {
  const parsed = scopeInputSchema.parse(input);

  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    if (!canManageScopes(actor)) throw new AccessError('insufficient_role');

    try {
      const [renamed] = await tx
        .update(scopes)
        .set(parsed)
        .where(eq(scopes.id, scopeId))
        .returning();
      if (!renamed) throw new AccessError('scope_not_found');
      return renamed;
    } catch (error) {
      throw taken(error) ?? error;
    }
  });
}

/**
 * Deletes a scope. Only an admin may, and only when nothing uses it: the error lists what
 * blocks it, and nothing is deleted automatically. Accepted invitations are history and go
 * with the scope.
 */
export async function deleteScope(db: Database, actorId: string, scopeId: string) {
  await db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    if (!canManageScopes(actor)) throw new AccessError('insufficient_role');

    const [found] = await tx.select({ id: scopes.id }).from(scopes).where(eq(scopes.id, scopeId));
    if (!found) throw new AccessError('scope_not_found');

    const blockers = {
      assignments: (
        await tx
          .select({ id: roleAssignments.id })
          .from(roleAssignments)
          .where(eq(roleAssignments.scopeId, scopeId))
      ).length,
      invitations: (
        await tx
          .select({ id: invitations.id })
          .from(invitations)
          .where(and(eq(invitations.scopeId, scopeId), isNull(invitations.acceptedAt)))
      ).length,
      images: (await tx.select({ id: images.id }).from(images).where(eq(images.scopeId, scopeId)))
        .length,
      blockTypeRules: (
        await tx
          .select({ id: layoutBlockTypes.id })
          .from(layoutBlockTypes)
          .where(eq(layoutBlockTypes.scopeId, scopeId))
      ).length,
      pages: (await tx.select({ id: pages.id }).from(pages).where(eq(pages.scopeId, scopeId)))
        .length,
    };
    if (Object.values(blockers).some((count) => count > 0)) {
      throw new AccessError('scope_in_use', blockers);
    }

    try {
      await tx
        .delete(invitations)
        .where(and(eq(invitations.scopeId, scopeId), isNotNull(invitations.acceptedAt)));
      await tx.delete(scopes).where(eq(scopes.id, scopeId));
    } catch (error) {
      // Something started using the scope after the check.
      if (isConstraintViolation(error, FOREIGN_KEY_VIOLATION)) {
        throw new AccessError('scope_in_use', blockers);
      }
      throw error;
    }
  });
}

// --- Assignments ----------------------------------------------------------------------------

/**
 * Gives a role to a user. The rules decide: see `canAssign`. Giving a role the user already
 * has changes nothing. Returns whether a role was added.
 */
export async function assignRole(
  db: Database,
  actorId: string,
  targetId: string,
  assignment: Assignment,
): Promise<'assigned' | 'already_assigned'> {
  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    const target = await requireActor(tx, targetId);

    const decision = canAssign(actor, target, assignment);
    if (!decision.allowed) throw new AccessError(decision.reason);

    if (assignment.scopeId !== null) {
      const [scope] = await tx
        .select({ id: scopes.id })
        .from(scopes)
        .where(eq(scopes.id, assignment.scopeId));
      if (!scope) throw new AccessError('scope_not_found');
    }

    const inserted = await tx
      .insert(roleAssignments)
      .values({
        userId: targetId,
        role: assignment.role,
        scopeId: assignment.scopeId,
        createdBy: actorId,
      })
      .onConflictDoNothing()
      .returning({ id: roleAssignments.id });
    return inserted.length > 0 ? 'assigned' : 'already_assigned';
  });
}

/**
 * Takes a role back from a user. The rules decide: see `canRevoke`. The last global admin
 * cannot be removed.
 */
export async function revokeRole(
  db: Database,
  actorId: string,
  targetId: string,
  assignment: Assignment,
) {
  await db.transaction(async (tx) => {
    await lockAdmins(tx);
    const actor = await requireActor(tx, actorId);
    const target = await requireActor(tx, targetId);

    const decision = canRevoke(actor, target, assignment);
    if (!decision.allowed) throw new AccessError(decision.reason);

    if (!target.assignments.some((held) => sameAssignment(held, assignment))) {
      throw new AccessError('assignment_not_found');
    }
    if (assignment.role === 'admin' && (await countAdmins(tx)) <= 1) {
      throw new AccessError('last_admin');
    }

    await tx
      .delete(roleAssignments)
      .where(
        and(
          eq(roleAssignments.userId, targetId),
          eq(roleAssignments.role, assignment.role),
          assignment.scopeId === null
            ? isNull(roleAssignments.scopeId)
            : eq(roleAssignments.scopeId, assignment.scopeId),
        ),
      );
  });
}

// --- Users ----------------------------------------------------------------------------------

/**
 * Deletes an account for good: its sessions, credentials and assignments go with it. Only an
 * admin may, never for their own account, and never the last global admin. Invitations the user
 * sent are kept, with the inviter cleared.
 */
export async function deleteUser(db: Database, actorId: string, targetId: string) {
  await db.transaction(async (tx) => {
    await lockAdmins(tx);
    const actor = await requireActor(tx, actorId);
    const target = await requireActor(tx, targetId);

    const decision = canDeleteUser(actor, target);
    if (!decision.allowed) throw new AccessError(decision.reason);

    const isAdmin = (await getAssignments(tx, targetId)).some(
      (held) => held.role === 'admin' && held.scopeId === null,
    );
    if (isAdmin && (await countAdmins(tx)) <= 1) throw new AccessError('last_admin');

    await tx.delete(user).where(eq(user.id, targetId));
  });
}

// --- Invitations ----------------------------------------------------------------------------

export type CreatedInvitation = {
  id: string;
  email: string;
  role: Assignment['role'] | null;
  scopeId: string | null;
  expiresAt: Date;
  /** The secret of the link. It is shown once: only its hash is stored. */
  token: string;
};

const expiryFrom = (now: Date) => new Date(now.getTime() + INVITATION_VALIDITY_DAYS * DAY_MS);

/**
 * Invites an address to create an account, with at most one role (no role means a plain user).
 * The actor must be allowed to give that role: see `canInvite`. An address that already has an
 * account or a pending invitation is refused.
 */
export async function createInvitation(
  db: Database,
  actorId: string,
  input: { email: string; role: Assignment['role'] | null; scopeId: string | null },
  now = new Date(),
): Promise<CreatedInvitation> {
  const parsed = invitationSchema.parse(input);
  const token = generateToken();

  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    const decision = canInvite(
      actor,
      parsed.role === null ? null : { role: parsed.role, scopeId: parsed.scopeId },
    );
    if (!decision.allowed) throw new AccessError(decision.reason);

    if (parsed.scopeId !== null) {
      const [scope] = await tx
        .select({ id: scopes.id })
        .from(scopes)
        .where(eq(scopes.id, parsed.scopeId));
      if (!scope) throw new AccessError('scope_not_found');
    }

    const [existing] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, parsed.email));
    if (existing) throw new AccessError('email_in_use');

    try {
      const [created] = await tx
        .insert(invitations)
        .values({
          email: parsed.email,
          tokenHash: hashToken(token),
          role: parsed.role,
          scopeId: parsed.scopeId,
          invitedBy: actorId,
          expiresAt: expiryFrom(now),
        })
        .returning();
      return {
        id: created!.id,
        email: created!.email,
        role: created!.role,
        scopeId: created!.scopeId,
        expiresAt: created!.expiresAt,
        token,
      };
    } catch (error) {
      if (isConstraintViolation(error, UNIQUE_VIOLATION, 'invitations_pending_email_unique')) {
        throw new AccessError('invitation_pending');
      }
      throw error;
    }
  });
}

/** Loads a pending invitation the actor may manage, locked until the end of the transaction. */
async function loadManagedInvitation(tx: Transaction, actorId: string, invitationId: string) {
  const actor = await requireActor(tx, actorId);
  const [invitation] = await tx
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, invitationId), isNull(invitations.acceptedAt)))
    .for('update');
  if (!invitation) throw new AccessError('invitation_not_found');

  const decision = canManageInvitation(actor, invitation);
  if (!decision.allowed) throw new AccessError(decision.reason);
  return invitation;
}

/**
 * Gives a pending invitation a new link and a new expiry. The old link stops working. The
 * actor must be allowed to manage it: see `canManageInvitation`.
 */
export async function resendInvitation(
  db: Database,
  actorId: string,
  invitationId: string,
  now = new Date(),
): Promise<CreatedInvitation> {
  const token = generateToken();

  return db.transaction(async (tx) => {
    const invitation = await loadManagedInvitation(tx, actorId, invitationId);
    const [updated] = await tx
      .update(invitations)
      .set({ tokenHash: hashToken(token), expiresAt: expiryFrom(now) })
      .where(eq(invitations.id, invitation.id))
      .returning();
    return {
      id: updated!.id,
      email: updated!.email,
      role: updated!.role,
      scopeId: updated!.scopeId,
      expiresAt: updated!.expiresAt,
      token,
    };
  });
}

/** Withdraws a pending invitation. Its link stops working. */
export async function revokeInvitation(db: Database, actorId: string, invitationId: string) {
  await db.transaction(async (tx) => {
    const invitation = await loadManagedInvitation(tx, actorId, invitationId);
    await tx.delete(invitations).where(eq(invitations.id, invitation.id));
  });
}

/** Hashes a password the way the sign-in does. Provided by the web app, which owns Better Auth. */
export type PasswordHasher = (password: string) => Promise<string>;

/**
 * Accepts an invitation: in one transaction, creates the account (email already verified, with a
 * password), gives it the invited role and marks the invitation used. The link works once and
 * only until it expires. It is refused, with one answer for every reason, when the link is
 * unknown, used, expired or revoked, and when its sender can no longer grant the role.
 * Returns the new user, so that the caller can sign them in.
 */
export async function acceptInvitation(
  db: Database,
  input: { token: string; name: string; password: string },
  hashPassword: PasswordHasher,
  now = new Date(),
): Promise<{ userId: string; email: string }> {
  const { name, password } = acceptInvitationSchema.parse(input);
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    // The lock makes two simultaneous acceptances of one link take turns.
    const [invitation] = await tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.tokenHash, hashToken(input.token)), isNull(invitations.acceptedAt)))
      .for('update');
    if (!invitation || invitation.expiresAt.getTime() <= now.getTime()) {
      throw new AccessError('invitation_invalid');
    }
    if (!(await senderCanStillInvite(tx, invitation))) throw new AccessError('invitation_invalid');

    const [existing] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, invitation.email));
    if (existing) throw new AccessError('email_in_use');

    const userId = randomUUID();
    await tx
      .insert(user)
      .values({ id: userId, name, email: invitation.email, emailVerified: true });
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: 'credential',
      userId,
      password: passwordHash,
    });
    if (invitation.role !== null) {
      await tx.insert(roleAssignments).values({
        userId,
        role: invitation.role,
        scopeId: invitation.scopeId,
        createdBy: invitation.invitedBy,
      });
    }
    await tx.update(invitations).set({ acceptedAt: now }).where(eq(invitations.id, invitation.id));
    return { userId, email: invitation.email };
  });
}
