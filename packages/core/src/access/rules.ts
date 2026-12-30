// The rules that decide what a user may do. They are pure functions with no database and no
// request, so the web app, the worker and the tests all apply the same logic.
import {
  type Actor,
  ASSIGNABLE_ROLES,
  type AssignableRole,
  type Assignment,
  type Decision,
  type DenialReason,
  type Role,
  type Target,
} from './types';

const RANK: Record<Role, number> = {
  admin: 5,
  manager: 4,
  editor: 3,
  member: 2,
  viewer: 1,
  public: 0,
};

const allow: Decision = { allowed: true };
const deny = (reason: DenialReason): Decision => ({ allowed: false, reason });

/** The rank of a role: the higher, the more powerful. */
export function roleRank(role: Role): number {
  return RANK[role];
}

/** Whether `role` is at least as powerful as `minimum`. */
export function atLeast(role: Role, minimum: Role): boolean {
  return RANK[role] >= RANK[minimum];
}

function highest(roles: Iterable<Role>, floor: Role): Role {
  let best = floor;
  for (const role of roles) {
    if (RANK[role] > RANK[best]) best = role;
  }
  return best;
}

/**
 * The role a user has on a piece of content in `scopes`: one scope id, a list of them, or none
 * (null or an empty list). It is the highest role among their global assignments and their
 * assignments on any one of those scopes: holding the role on a single scope is enough.
 * A signed-in user is at least `viewer`; `null` assignments mean a visitor, who is `public`.
 */
export function effectiveRole(
  assignments: readonly Assignment[] | null,
  scopes: string | readonly string[] | null,
): Role {
  if (assignments === null) return 'public';
  const scopeIds = typeof scopes === 'string' ? [scopes] : (scopes ?? []);
  return highest(
    assignments
      .filter((assignment) => assignment.scopeId === null || scopeIds.includes(assignment.scopeId))
      .map((assignment) => assignment.role),
    'viewer',
  );
}

/** The scopes that are in one list and not in the other: what a change adds or removes. */
export function changedScopes(current: readonly string[], next: readonly string[]): string[] {
  return [
    ...current.filter((id) => !next.includes(id)),
    ...next.filter((id) => !current.includes(id)),
  ];
}

/** Whether two lists hold the same scopes, whatever their order. */
export function sameScopes(a: readonly string[], b: readonly string[]): boolean {
  return changedScopes(a, b).length === 0;
}

/**
 * Whether the actor may give a new content these scopes: they must hold `role` on every one of
 * them, so a scoped person gives only their own, or hold it globally when the list is empty.
 */
export function mayGiveScopes(actor: Actor, role: Role, scopeIds: readonly string[]): boolean {
  if (scopeIds.length === 0) return atLeast(effectiveRole(actor.assignments, null), role);
  return scopeIds.every((id) => atLeast(effectiveRole(actor.assignments, id), role));
}

/**
 * Whether the actor may change the scopes of a content from `current` to `next`: they must hold
 * `manager` on the content as it stands, and on every scope the change adds or removes, so the
 * scopes they do not hold stay as they are. Ending with no scope at all needs a global manager.
 * It says only whether the change is allowed; each module words the refusal its own way.
 */
export function mayChangeScopes(
  actor: Actor,
  current: readonly string[],
  next: readonly string[],
): boolean {
  if (!atLeast(effectiveRole(actor.assignments, current), 'manager')) return false;
  if (next.length === 0 && !atLeast(effectiveRole(actor.assignments, null), 'manager')) {
    return false;
  }
  return changedScopes(current, next).every((id) =>
    atLeast(effectiveRole(actor.assignments, id), 'manager'),
  );
}

/** The highest role a signed-in user holds anywhere, global or scoped (at least `viewer`). */
export function highestRole(assignments: readonly Assignment[]): Role {
  return highest(
    assignments.map((assignment) => assignment.role),
    'viewer',
  );
}

/** Whether a user with this effective role may view something that needs `minRole`. */
export function canView(effective: Role, minRole: Role): boolean {
  return atLeast(effective, minRole);
}

/** Managers and admins manage users and role assignments. */
function isManager(actor: Actor): boolean {
  return atLeast(highestRole(actor.assignments), 'manager');
}

/**
 * Whether the actor holds `role` (or more) on `scopeId`, which means globally when null.
 * A scoped assignment never gives a global role, so a scoped manager cannot hand out global ones.
 */
function holds(actor: Actor, role: AssignableRole, scopeId: string | null): boolean {
  return atLeast(effectiveRole(actor.assignments, scopeId), role);
}

/** The checks shared by giving, taking back and inviting with an assignment. */
function checkAssignment(actor: Actor, assignment: Assignment): Decision {
  // The implicit roles (`viewer`, `public`) are never stored, whatever the caller passes.
  if (!(ASSIGNABLE_ROLES as readonly string[]).includes(assignment.role)) {
    return deny('invalid_assignment');
  }
  if (assignment.role === 'admin' && assignment.scopeId !== null) {
    return deny('invalid_assignment');
  }
  if (!isManager(actor)) return deny('insufficient_role');
  if (!holds(actor, assignment.role, assignment.scopeId)) return deny('out_of_scope');
  return allow;
}

function checkTargetAssignment(actor: Actor, target: Target, assignment: Assignment): Decision {
  if (actor.userId === target.userId) return deny('self');
  const decision = checkAssignment(actor, assignment);
  if (!decision.allowed) return decision;
  // Equal ranks may manage each other, inside the actor's own scopes.
  if (RANK[highestRole(target.assignments)] > RANK[highestRole(actor.assignments)]) {
    return deny('outranked');
  }
  return allow;
}

/**
 * Whether the actor may give `assignment` to the target: they are a manager, they hold at least
 * that role on that scope (or globally, for a global role), the target does not outrank them,
 * and it is not their own account.
 */
export function canAssign(actor: Actor, target: Target, assignment: Assignment): Decision {
  return checkTargetAssignment(actor, target, assignment);
}

/** Whether the actor may take `assignment` back from the target. The same rules as giving it. */
export function canRevoke(actor: Actor, target: Target, assignment: Assignment): Decision {
  return checkTargetAssignment(actor, target, assignment);
}

/**
 * Whether the actor may invite someone with `assignment`, or as a plain user when it is null.
 * Any manager may invite a plain user.
 */
export function canInvite(actor: Actor, assignment: Assignment | null): Decision {
  if (assignment === null) {
    return isManager(actor) ? allow : deny('insufficient_role');
  }
  return checkAssignment(actor, assignment);
}

/**
 * Whether the actor may invite someone with all of `assignments`: the first one they may not give
 * refuses the whole set. An empty list is a plain viewer.
 */
export function canInviteWith(actor: Actor, assignments: readonly Assignment[]): Decision {
  if (assignments.length === 0) return canInvite(actor, null);
  for (const assignment of assignments) {
    const decision = canInvite(actor, assignment);
    if (!decision.allowed) return decision;
  }
  return allow;
}

/** What the rules need to know about an invitation. */
export type InvitationSubject = {
  invitedBy: string | null;
  assignments: readonly Assignment[];
};

/**
 * Whether the actor may resend, edit or revoke an invitation. They must be allowed to give
 * everything it grants, and it must be within their reach: a global manager reaches every
 * invitation, a scoped manager the ones they sent and the ones with an assignment on one of their
 * scopes.
 */
export function canManageInvitation(actor: Actor, invitation: InvitationSubject): Decision {
  const decision = canInviteWith(actor, invitation.assignments);
  if (!decision.allowed) return decision;

  if (atLeast(effectiveRole(actor.assignments, null), 'manager')) return allow;
  if (invitation.invitedBy === actor.userId) return allow;
  if (
    invitation.assignments.some(
      (assignment) =>
        assignment.scopeId !== null &&
        atLeast(effectiveRole(actor.assignments, assignment.scopeId), 'manager'),
    )
  ) {
    return allow;
  }
  return deny('out_of_scope');
}

/** Only an admin deletes an account, and never their own. */
export function canDeleteUser(actor: Actor, target: Target): Decision {
  if (actor.userId === target.userId) return deny('self');
  return holds(actor, 'admin', null) ? allow : deny('insufficient_role');
}

/**
 * Whether the actor may write the name and the bio of the target: anyone for their own, a manager or an admin
 * for the others, unless the target outranks them.
 */
export function canEditProfile(actor: Actor, target: Target): Decision {
  if (actor.userId === target.userId) return allow;
  if (!isManager(actor)) return deny('insufficient_role');
  if (RANK[highestRole(target.assignments)] > RANK[highestRole(actor.assignments)]) {
    return deny('outranked');
  }
  return allow;
}

/** Scopes are managed globally, by an admin. */
export function canManageScopes(actor: Actor): boolean {
  return holds(actor, 'admin', null);
}

/** Managers and admins reach the users and invitations screens. */
export function canManageUsers(actor: Actor): boolean {
  return isManager(actor);
}

/**
 * Every assignment the actor may give, given the scopes that exist, for the choices offered by
 * the administration. It ignores the target: the checks about who it is for (oneself, a higher
 * rank) still apply when the assignment is given.
 */
export function assignableAssignments(actor: Actor, scopeIds: readonly string[]): Assignment[] {
  if (!isManager(actor)) return [];

  const options: Assignment[] = [
    { role: 'admin', scopeId: null },
    { role: 'manager', scopeId: null },
    { role: 'editor', scopeId: null },
    { role: 'member', scopeId: null },
    ...scopeIds.flatMap((scopeId) => [
      { role: 'manager' as const, scopeId },
      { role: 'editor' as const, scopeId },
      { role: 'member' as const, scopeId },
    ]),
  ];
  return options.filter((option) => checkAssignment(actor, option).allowed);
}
