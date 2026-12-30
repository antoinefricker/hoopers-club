// The rules that decide who may do what with a play and who may read it. Pure functions with no
// database and no request, built on the effective role of the access module: the highest role
// among a user's global assignments and their assignments on any of the play's scopes (with no scope,
// only global assignments count). They follow the rules of the posts, without the dates.
import {
  atLeast,
  canView,
  effectiveRole,
  highestRole,
  mayChangeScopes,
  mayGiveScopes,
} from '../access/rules';
import type { Actor, Role } from '../access/types';
import { reachCovers, viewerReach } from '../posts/rules';
import type { PlayAudience, PlayNode, PlaySubject } from './types';

export { reachCovers, viewerReach };

/** Why a rule refused an action. The web app maps each reason to a French message. */
export type PlayDenialReason =
  /** The actor does not hold the needed role anywhere. */
  | 'insufficient_role'
  /** The actor holds a high enough role, but not on this scope (or globally, for no scope). */
  | 'out_of_scope'
  /** A play cannot be restricted to a role above the one the actor holds on it. */
  | 'above_own_rank'
  /** An editor only deletes their own drafts. */
  | 'not_own_draft';

export type PlayDecision = { allowed: true } | { allowed: false; reason: PlayDenialReason };

const allow: PlayDecision = { allowed: true };
const deny = (reason: PlayDenialReason): PlayDecision => ({ allowed: false, reason });

function roleOn(actor: Actor | null, subject: PlaySubject): Role {
  return effectiveRole(actor?.assignments ?? null, subject.scopeIds);
}

function lackOf(actor: Actor, subject: PlaySubject, minimum: Role): PlayDecision {
  if (atLeast(roleOn(actor, subject), minimum)) return allow;
  return atLeast(highestRole(actor.assignments), minimum)
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/** Editing a play needs `editor` on one of its scopes (a global role for no scope). */
export function canEditPlay(actor: Actor, subject: PlaySubject): PlayDecision {
  return lackOf(actor, subject, 'editor');
}

/**
 * Creating a play needs `editor` on every scope it is given, so a scoped person gives at least
 * one of their own scopes and only those (a global role for no scope).
 */
export function canCreatePlay(actor: Actor, subject: PlaySubject): PlayDecision {
  if (mayGiveScopes(actor, 'editor', subject.scopeIds)) return allow;
  return atLeast(highestRole(actor.assignments), 'editor')
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/** Changing the status of a play (publishing, withdrawing) needs `manager` on its scope. */
export function canPublishPlay(actor: Actor, subject: PlaySubject): PlayDecision {
  return lackOf(actor, subject, 'manager');
}

/** Deleting a play needs `manager` on its scope. */
export function canDeletePlay(actor: Actor, subject: PlaySubject): PlayDecision {
  return lackOf(actor, subject, 'manager');
}

/** An editor deletes their own drafts, and only those. */
export function canDeleteOwnDraft(
  actor: Actor,
  subject: PlaySubject,
  play: Pick<PlayNode, 'createdBy' | 'publicationStatus'>,
): PlayDecision {
  const edit = canEditPlay(actor, subject);
  if (!edit.allowed) return edit;
  return play.createdBy === actor.userId && play.publicationStatus === 'draft'
    ? allow
    : deny('not_own_draft');
}

/**
 * Changing the scopes needs `manager` on the current scopes, and only adds or removes the scopes
 * the actor holds as a manager: the others stay. Ending with no scope needs a global `manager`.
 */
export function canChangePlayScope(actor: Actor, from: PlaySubject, to: PlaySubject): PlayDecision {
  const current = lackOf(actor, from, 'manager');
  if (!current.allowed) return current;
  return mayChangeScopes(actor, from.scopeIds, to.scopeIds) ? allow : deny('out_of_scope');
}

/** A play can be restricted up to the role the actor holds on it, so nobody locks themselves out. */
export function canSetPlayMinRole(actor: Actor, subject: PlaySubject, minRole: Role): PlayDecision {
  return atLeast(roleOn(actor, subject), minRole) ? allow : deny('above_own_rank');
}

/** Changing the minimum role needs the rank of both the old and the new one. */
export function canChangePlayMinRole(
  actor: Actor,
  subject: PlaySubject,
  current: Role,
  next: Role,
): PlayDecision {
  if (current === next) return allow;
  const rank = roleOn(actor, subject);
  return atLeast(rank, current) && atLeast(rank, next) ? allow : deny('above_own_rank');
}

/** Whether a viewer (a visitor when null) has the rank a play needs. */
export function canViewPlay(viewer: Actor | null, play: PlayAudience): boolean {
  return canView(roleOn(viewer, { scopeIds: play.scopeIds }), play.minRole);
}

/** Whether a viewer sees a play on the public site: it is published and its audience reaches them. */
export function canViewPublishedPlay(
  viewer: Actor | null,
  play: PlayAudience & Pick<PlayNode, 'publicationStatus'>,
): boolean {
  return play.publicationStatus === 'published' && canViewPlay(viewer, play);
}
