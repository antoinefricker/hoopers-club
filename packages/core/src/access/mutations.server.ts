import { type Database, schema } from '@hoopers-club/db';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import {
  AccessError,
  FOREIGN_KEY_VIOLATION,
  isConstraintViolation,
  UNIQUE_VIOLATION,
} from './errors';
import { countAdmins, type Executor, getActor, getAssignments } from './queries.server';
import { canAssign, canDeleteUser, canManageScopes, canRevoke } from './rules';
import { scopeNameSchema } from './schemas';
import type { Actor, Assignment } from './types';

const { user, roleAssignments, scopes, invitations } = schema;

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

/** Creates a scope. Only an admin may. The name is unique whatever its case. */
export async function createScope(db: Database, actorId: string, name: string) {
  const parsed = scopeNameSchema.parse(name);

  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    if (!canManageScopes(actor)) throw new AccessError('insufficient_role');

    try {
      const [created] = await tx.insert(scopes).values({ name: parsed }).returning();
      return created!;
    } catch (error) {
      if (isConstraintViolation(error, UNIQUE_VIOLATION, 'scopes_name_lower_unique')) {
        throw new AccessError('scope_name_taken');
      }
      throw error;
    }
  });
}

/** Renames a scope. Only an admin may. */
export async function renameScope(db: Database, actorId: string, scopeId: string, name: string) {
  const parsed = scopeNameSchema.parse(name);

  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    if (!canManageScopes(actor)) throw new AccessError('insufficient_role');

    try {
      const [renamed] = await tx
        .update(scopes)
        .set({ name: parsed })
        .where(eq(scopes.id, scopeId))
        .returning();
      if (!renamed) throw new AccessError('scope_not_found');
      return renamed;
    } catch (error) {
      if (isConstraintViolation(error, UNIQUE_VIOLATION, 'scopes_name_lower_unique')) {
        throw new AccessError('scope_name_taken');
      }
      throw error;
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
    };
    if (blockers.assignments + blockers.invitations > 0) {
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
