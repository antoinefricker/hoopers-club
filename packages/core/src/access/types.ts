// Domain types of the access module.

/** Every role, from the most to the least powerful. `public` is a visitor. */
export const ROLES = ['admin', 'manager', 'editor', 'member', 'viewer', 'public'] as const;
export type Role = (typeof ROLES)[number];

/**
 * The roles that can be given to a user and stored. `viewer` is implicit for every account and
 * `public` is a visitor, so neither is ever assigned.
 */
/** The most scopes one content can have, to bound the form and the queries. */
export const MAX_SCOPES = 20;

export const ASSIGNABLE_ROLES = ['admin', 'manager', 'editor', 'member'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

/** The columns the list of invitations can be sorted by. */
export const INVITATION_SORTS = ['email', 'inviter', 'expiration'] as const;
export type InvitationSort = (typeof INVITATION_SORTS)[number];
export type SortDirection = 'asc' | 'desc';

/** The direction a column starts with when it is chosen: dates latest first, text A to Z. */
export const defaultSortDirection = (sort: InvitationSort): SortDirection =>
  sort === 'expiration' ? 'desc' : 'asc';

/** A role given to a user, on one scope or globally (`scopeId` null). `admin` is always global. */
export type Assignment = {
  role: AssignableRole;
  scopeId: string | null;
};

/** A signed-in user and what they were given. Rules take the actor as an argument. */
export type Actor = {
  userId: string;
  assignments: readonly Assignment[];
};

/** The user a rule is about: who they are and what they hold. */
export type Target = Actor;

/** Why a rule refused an action. The web app maps each reason to a French message. */
export type DenialReason =
  /** The role cannot have a scope, or has a scope the actor cannot reach (`admin` is global). */
  | 'invalid_assignment'
  /** Nobody changes their own assignments or deletes their own account. */
  | 'self'
  /** The target holds a higher role than the actor. */
  | 'outranked'
  /** The actor is not a manager (or an admin, where that is required). */
  | 'insufficient_role'
  /** The actor does not hold a high enough role on this scope, or globally for a global role. */
  | 'out_of_scope';

export type Decision = { allowed: true } | { allowed: false; reason: DenialReason };
