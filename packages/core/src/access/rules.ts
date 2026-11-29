// The rules that decide what a user may do. They are pure functions with no database and no
// request, so the web app, the worker and the tests all apply the same logic.
import type {
  Actor,
  AssignableRole,
  Assignment,
  Decision,
  DenialReason,
  Role,
  Target,
} from './types';

const RANK: Record<Role, number> = { admin: 4, manager: 3, editor: 2, user: 1, public: 0 };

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
 * The role a user has on a piece of content in `scopeId` (null when the content has no scope):
 * the highest role among their global assignments and their assignments on that scope.
 * A signed-in user is at least `user`; `null` assignments mean a visitor, who is `public`.
 */
export function effectiveRole(
  assignments: readonly Assignment[] | null,
  scopeId: string | null,
): Role {
  if (assignments === null) return 'public';
  return highest(
    assignments
      .filter((assignment) => assignment.scopeId === null || assignment.scopeId === scopeId)
      .map((assignment) => assignment.role),
    'user',
  );
}

/** The highest role a signed-in user holds anywhere, global or scoped (at least `user`). */
export function highestRole(assignments: readonly Assignment[]): Role {
  return highest(
    assignments.map((assignment) => assignment.role),
    'user',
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

/** Only an admin deletes an account, and never their own. */
export function canDeleteUser(actor: Actor, target: Target): Decision {
  if (actor.userId === target.userId) return deny('self');
  return holds(actor, 'admin', null) ? allow : deny('insufficient_role');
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
    ...scopeIds.flatMap((scopeId) => [
      { role: 'manager' as const, scopeId },
      { role: 'editor' as const, scopeId },
    ]),
  ];
  return options.filter((option) => checkAssignment(actor, option).allowed);
}
