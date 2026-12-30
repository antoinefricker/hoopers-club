import { randomUUID } from 'node:crypto';

import { type Database, schema } from '@hoopers-club/db';
import { and, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';

import {
  AccessError,
  FOREIGN_KEY_VIOLATION,
  isConstraintViolation,
  UNIQUE_VIOLATION,
} from './errors';
import {
  countAdmins,
  type Executor,
  expiredInvitationIdsManagedBy,
  getActor,
  getAssignments,
  getInvitationAssignments,
  isLastAdmin,
  senderCanStillInvite,
} from './queries.server';
import {
  canAssign,
  canDeleteUser,
  canEditProfile,
  canInviteWith,
  canManageInvitation,
  canManageScopes,
  canRevoke,
} from './rules';
import {
  acceptInvitationSchema,
  bioSchema,
  displayNameSchema,
  invitationSchema,
  scopeInputSchema,
  updateInvitationAssignmentsSchema,
} from './schemas';
import { generateToken, hashToken } from './tokens';
import type { Actor, Assignment } from './types';

const {
  user,
  account,
  roleAssignments,
  scopes,
  invitations,
  invitationAssignments,
  imageScopes,
  layoutBlockTypes,
  pageScopes,
  postScopes,
} = schema;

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
          .selectDistinct({ id: invitations.id })
          .from(invitations)
          .innerJoin(invitationAssignments, eq(invitationAssignments.invitationId, invitations.id))
          .where(and(eq(invitationAssignments.scopeId, scopeId), isNull(invitations.acceptedAt)))
      ).length,
      images: (
        await tx
          .select({ id: imageScopes.imageId })
          .from(imageScopes)
          .where(eq(imageScopes.scopeId, scopeId))
      ).length,
      blockTypeRules: (
        await tx
          .select({ id: layoutBlockTypes.id })
          .from(layoutBlockTypes)
          .where(eq(layoutBlockTypes.scopeId, scopeId))
      ).length,
      pages: (
        await tx
          .select({ id: pageScopes.pageId })
          .from(pageScopes)
          .where(eq(pageScopes.scopeId, scopeId))
      ).length,
      posts: (
        await tx
          .select({ id: postScopes.postId })
          .from(postScopes)
          .where(eq(postScopes.scopeId, scopeId))
      ).length,
    };
    if (Object.values(blockers).some((count) => count > 0)) {
      throw new AccessError('scope_in_use', blockers);
    }

    try {
      // Their assignments go with them (cascade).
      await tx
        .delete(invitations)
        .where(
          and(
            isNotNull(invitations.acceptedAt),
            inArray(
              invitations.id,
              tx
                .select({ id: invitationAssignments.invitationId })
                .from(invitationAssignments)
                .where(eq(invitationAssignments.scopeId, scopeId)),
            ),
          ),
        );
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

/**
 * Writes the name and the bio of a user, the ones that are given. The rules decide: see
 * `canEditProfile`. An empty bio clears it. The input is checked here and a `ZodError` tells why
 * not.
 */
export async function updateProfile(
  db: Database,
  actorId: string,
  targetId: string,
  input: { name?: unknown; bio?: unknown },
) {
  const changes: { name?: string; bio?: string | null } = {};
  if (input.name !== undefined) changes.name = displayNameSchema.parse(input.name);
  if (input.bio !== undefined) changes.bio = bioSchema.parse(input.bio);

  await db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    const target = await requireActor(tx, targetId);

    const decision = canEditProfile(actor, target);
    if (!decision.allowed) throw new AccessError(decision.reason);

    if (Object.keys(changes).length === 0) return;
    await tx.update(user).set(changes).where(eq(user.id, targetId));
  });
}

/** Writes the bio of a user alone: see `updateProfile`. */
export async function updateBio(db: Database, actorId: string, targetId: string, bio: unknown) {
  await updateProfile(db, actorId, targetId, { bio });
}

/**
 * Deletes the account of the user themselves, for good, with the same effects as `deleteUser`.
 * Anyone may, except the last global admin: the site must keep one.
 */
export async function deleteOwnAccount(db: Database, userId: string) {
  await db.transaction(async (tx) => {
    await lockAdmins(tx);
    await requireActor(tx, userId);

    if (await isLastAdmin(tx, userId)) throw new AccessError('last_admin');

    await tx.delete(user).where(eq(user.id, userId));
  });
}

// --- Invitations ----------------------------------------------------------------------------

export type CreatedInvitation = {
  id: string;
  email: string;
  /** What the invitation gives. Empty means a plain viewer. */
  assignments: Assignment[];
  expiresAt: Date;
  /** The secret of the link. It is shown once: only its hash is stored. */
  token: string;
};

const expiryFrom = (now: Date) => new Date(now.getTime() + INVITATION_VALIDITY_DAYS * DAY_MS);

/**
 * Invites an address to create an account, with any number of role and scope pairs (none means a
 * plain viewer). The actor must be allowed to give every one of them, or nothing is written: see
 * `canInviteWith`. An address that already has an account or a pending invitation is refused.
 */
export async function createInvitation(
  db: Database,
  actorId: string,
  input: { email: string; assignments: Assignment[] },
  now = new Date(),
): Promise<CreatedInvitation> {
  const parsed = invitationSchema.parse(input);
  const token = generateToken();

  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    const decision = canInviteWith(actor, parsed.assignments);
    if (!decision.allowed) throw new AccessError(decision.reason);
    await requireScopes(tx, parsed.assignments);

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
          invitedBy: actorId,
          expiresAt: expiryFrom(now),
        })
        .returning();
      await insertInvitationAssignments(tx, created!.id, parsed.assignments);
      return {
        id: created!.id,
        email: created!.email,
        assignments: parsed.assignments,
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

/** Refuses a set of assignments that names a scope which does not exist. */
async function requireScopes(tx: Transaction, assignments: readonly Assignment[]) {
  const scopeIds = [
    ...new Set(assignments.flatMap(({ scopeId }) => (scopeId === null ? [] : [scopeId]))),
  ];
  if (scopeIds.length === 0) return;
  const found = await tx.select({ id: scopes.id }).from(scopes).where(inArray(scopes.id, scopeIds));
  if (found.length !== scopeIds.length) throw new AccessError('scope_not_found');
}

async function insertInvitationAssignments(
  tx: Transaction,
  invitationId: string,
  assignments: readonly Assignment[],
) {
  if (assignments.length === 0) return;
  await tx
    .insert(invitationAssignments)
    .values(assignments.map(({ role, scopeId }) => ({ invitationId, role, scopeId })));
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

  const assignments = await getInvitationAssignments(tx, invitation.id);
  const decision = canManageInvitation(actor, { invitedBy: invitation.invitedBy, assignments });
  if (!decision.allowed) throw new AccessError(decision.reason);
  return { ...invitation, assignments, actor };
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
      assignments: invitation.assignments,
      expiresAt: updated!.expiresAt,
      token,
    };
  });
}

/**
 * Replaces the assignments of a pending invitation. The link and the expiry stay as they are and
 * no email is sent. The actor must be allowed to manage the invitation as it stands and to give
 * every new assignment (an empty set makes it a plain viewer invitation); one refusal changes
 * nothing. An expired invitation must be resent first.
 */
export async function updateInvitationAssignments(
  db: Database,
  actorId: string,
  invitationId: string,
  input: { assignments: Assignment[] },
  now = new Date(),
): Promise<Assignment[]> {
  const { assignments } = updateInvitationAssignmentsSchema.parse(input);

  return db.transaction(async (tx) => {
    const invitation = await loadManagedInvitation(tx, actorId, invitationId);
    if (invitation.expiresAt.getTime() <= now.getTime()) {
      throw new AccessError('invitation_expired');
    }
    const decision = canInviteWith(invitation.actor, assignments);
    if (!decision.allowed) throw new AccessError(decision.reason);
    await requireScopes(tx, assignments);

    await tx
      .delete(invitationAssignments)
      .where(eq(invitationAssignments.invitationId, invitation.id));
    await insertInvitationAssignments(tx, invitation.id, assignments);
    return assignments;
  });
}

/** Withdraws a pending invitation. Its link stops working. */
export async function revokeInvitation(db: Database, actorId: string, invitationId: string) {
  await db.transaction(async (tx) => {
    const invitation = await loadManagedInvitation(tx, actorId, invitationId);
    await tx.delete(invitations).where(eq(invitations.id, invitation.id));
  });
}

/**
 * Deletes the expired invitations the actor may manage (see `canManageInvitation`) and answers how
 * many were deleted. An invitation resent or accepted in the meantime is no longer expired and is
 * kept.
 */
export async function revokeExpiredInvitations(
  db: Database,
  actorId: string,
  now = new Date(),
): Promise<number> {
  return db.transaction(async (tx) => {
    const actor = await requireActor(tx, actorId);
    const ids = await expiredInvitationIdsManagedBy(tx, actor, now);
    if (ids.length === 0) return 0;
    const deleted = await tx
      .delete(invitations)
      .where(
        and(
          inArray(invitations.id, ids),
          isNull(invitations.acceptedAt),
          lte(invitations.expiresAt, now),
        ),
      )
      .returning({ id: invitations.id });
    return deleted.length;
  });
}

/** Hashes a password the way the sign-in does. Provided by the web app, which owns Better Auth. */
export type PasswordHasher = (password: string) => Promise<string>;

/**
 * Accepts an invitation: in one transaction, creates the account (email already verified, with a
 * password), gives it the invited roles and marks the invitation used. The link works once and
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
    const assignments = await getInvitationAssignments(tx, invitation.id);
    if (!(await senderCanStillInvite(tx, { invitedBy: invitation.invitedBy, assignments }))) {
      throw new AccessError('invitation_invalid');
    }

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
    if (assignments.length > 0) {
      await tx.insert(roleAssignments).values(
        assignments.map(({ role, scopeId }) => ({
          userId,
          role,
          scopeId,
          createdBy: invitation.invitedBy,
        })),
      );
    }
    await tx.update(invitations).set({ acceptedAt: now }).where(eq(invitations.id, invitation.id));
    return { userId, email: invitation.email };
  });
}
