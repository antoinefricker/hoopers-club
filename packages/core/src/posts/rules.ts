// The rules that decide who may do what with a post and who may read it. Pure functions with no
// database and no request, built on the effective role of the access module: the highest role
// among a user's global assignments and their assignments on any of the post's scopes (with no scope,
// only global assignments count). Publication (draft, dates) is the rule of the pages,
// `isPubliclyVisible`, which posts reuse as it is.
import {
  atLeast,
  canView,
  effectiveRole,
  highestRole,
  mayChangeScopes,
  mayGiveScopes,
} from '../access/rules';
import { type Actor, type Role, ROLES } from '../access/types';
import type { PostAudience, PostNode, PostSubject, ViewerReach } from './types';

/** Why a rule refused an action. The web app maps each reason to a French message. */
export type PostDenialReason =
  /** The actor does not hold the needed role anywhere. */
  | 'insufficient_role'
  /** The actor holds a high enough role, but not on this scope (or globally, for no scope). */
  | 'out_of_scope'
  /** A post cannot be restricted to a role above the one the actor holds on it. */
  | 'above_own_rank'
  /** An editor only deletes their own drafts. */
  | 'not_own_draft';

export type PostDecision = { allowed: true } | { allowed: false; reason: PostDenialReason };

const allow: PostDecision = { allowed: true };
const deny = (reason: PostDenialReason): PostDecision => ({ allowed: false, reason });

export const MAX_CATEGORIES_PER_POST = 3;
export const MAX_TAGS_PER_POST = 10;

/** The role of the actor on a post whose scopes are in `subject`. */
function roleOn(actor: Actor | null, subject: PostSubject): Role {
  return effectiveRole(actor?.assignments ?? null, subject.scopeIds);
}

/** The denial for an actor who lacks `minimum` on the subject. */
function lackOf(actor: Actor, subject: PostSubject, minimum: Role): PostDecision {
  if (atLeast(roleOn(actor, subject), minimum)) return allow;
  return atLeast(highestRole(actor.assignments), minimum)
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/**
 * Editing a post needs `editor` on one of its scopes. A post with no scope needs a global role.
 */
export function canEditPost(actor: Actor, subject: PostSubject): PostDecision {
  return lackOf(actor, subject, 'editor');
}

/**
 * Creating a post needs `editor` on every scope it is given, so a scoped person gives at least
 * one of their own scopes and only those. A post with no scope needs a global role.
 */
export function canCreatePost(actor: Actor, subject: PostSubject): PostDecision {
  if (mayGiveScopes(actor, 'editor', subject.scopeIds)) return allow;
  return atLeast(highestRole(actor.assignments), 'editor')
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/** Changing the status of a post (publishing, withdrawing) needs `manager` on its scope. */
export function canPublishPost(actor: Actor, subject: PostSubject): PostDecision {
  return lackOf(actor, subject, 'manager');
}

/** Deleting a post needs `manager` on its scope. */
export function canDeletePost(actor: Actor, subject: PostSubject): PostDecision {
  return lackOf(actor, subject, 'manager');
}

/** An editor deletes their own drafts, and only those. */
export function canDeleteOwnDraft(
  actor: Actor,
  subject: PostSubject,
  post: Pick<PostNode, 'createdBy' | 'publicationStatus'>,
): PostDecision {
  const edit = canEditPost(actor, subject);
  if (!edit.allowed) return edit;
  return post.createdBy === actor.userId && post.publicationStatus === 'draft'
    ? allow
    : deny('not_own_draft');
}

/**
 * Changing the scopes of a post needs `manager` on its current scopes, and only adds or removes
 * the scopes the actor holds as a manager: the others stay as they are. Ending with no scope can
 * widen the audience, so it needs a global `manager`.
 */
export function canChangePostScope(actor: Actor, from: PostSubject, to: PostSubject): PostDecision {
  const current = lackOf(actor, from, 'manager');
  if (!current.allowed) return current;
  return mayChangeScopes(actor, from.scopeIds, to.scopeIds) ? allow : deny('out_of_scope');
}

/** A post can be restricted up to the role the actor holds on it, so nobody locks themselves out. */
export function canSetPostMinRole(actor: Actor, subject: PostSubject, minRole: Role): PostDecision {
  return atLeast(roleOn(actor, subject), minRole) ? allow : deny('above_own_rank');
}

/**
 * Changing the minimum role of a post needs the rank of both the old and the new one: nobody
 * opens up a post restricted above their own role, and nobody restricts one above it. A change
 * that leaves the role as it is needs nothing more than the edit right.
 */
export function canChangePostMinRole(
  actor: Actor,
  subject: PostSubject,
  current: Role,
  next: Role,
): PostDecision {
  if (current === next) return allow;
  const rank = roleOn(actor, subject);
  return atLeast(rank, current) && atLeast(rank, next) ? allow : deny('above_own_rank');
}

/** Whether a viewer (a visitor when null) has the rank a post needs. */
export function canViewPost(viewer: Actor | null, post: PostAudience): boolean {
  return canView(roleOn(viewer, { scopeIds: post.scopeIds }), post.minRole);
}

/** Only a global `manager` or `admin` manages the categories and tags, like the menus. */
export function canManageTaxonomy(actor: Actor): boolean {
  return atLeast(effectiveRole(actor.assignments, null), 'manager');
}

/**
 * What a viewer holds, for the queries that list posts: a visitor holds `public`, an account at
 * least `viewer`, and each scope where the viewer holds more than they do everywhere is listed
 * with the role they hold on it.
 */
export function viewerReach(viewer: Actor | null): ViewerReach {
  const globalRole = effectiveRole(viewer?.assignments ?? null, null);
  const scopes: { scopeId: string; role: Role }[] = [];
  const seen = new Set<string>();
  for (const assignment of viewer?.assignments ?? []) {
    const scopeId = assignment.scopeId;
    if (scopeId === null || seen.has(scopeId)) continue;
    seen.add(scopeId);
    const role = effectiveRole(viewer?.assignments ?? null, scopeId);
    if (!atLeast(globalRole, role)) scopes.push({ scopeId, role });
  }
  return { globalRole, scopes };
}

/** The roles at or below `role`: the `min_role` values a holder of `role` may view. */
export function rolesAtOrBelow(role: Role): Role[] {
  return ROLES.filter((candidate) => atLeast(role, candidate));
}

/**
 * Whether a viewer's reach covers a post. It says the same as `canViewPost`; the feed query is
 * built from the same reach, and the tests compare the two.
 */
export function reachCovers(reach: ViewerReach, post: PostAudience): boolean {
  const roles = [
    reach.globalRole,
    ...reach.scopes
      .filter((candidate) => post.scopeIds.includes(candidate.scopeId))
      .map((candidate) => candidate.role),
  ];
  return roles.some((role) => atLeast(role, post.minRole));
}
