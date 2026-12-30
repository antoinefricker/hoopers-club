// The rules that decide who may upload, see, edit and delete images. Pure functions with no
// database and no request, built on the effective role of the access module: the highest role
// among a user's global assignments and their assignments on any of the image's scopes (with no scope,
// only global assignments count).
import {
  atLeast,
  canView,
  effectiveRole,
  highestRole,
  mayChangeScopes,
  mayGiveScopes,
} from '../access/rules';
import { type Actor, type Role, ROLES } from '../access/types';

/** Why a rule refused an action. The web app maps each reason to a French message. */
export type MediaDenialReason =
  /** The actor does not hold a high enough role anywhere. */
  | 'insufficient_role'
  /** The actor holds a high enough role, but not on this scope (or globally, for no scope). */
  | 'out_of_scope'
  /** An editor may only delete the images they uploaded themselves. */
  | 'not_uploader';

export type MediaDecision = { allowed: true } | { allowed: false; reason: MediaDenialReason };

/** What the rules need to know about an image. */
export type ImageSubject = {
  minRole: Role;
  scopeIds: readonly string[];
  /** The uploader, or null once their account was deleted. */
  createdBy: string | null;
};

const allow: MediaDecision = { allowed: true };
const deny = (reason: MediaDenialReason): MediaDecision => ({ allowed: false, reason });

/** Whether the actor holds at least `minimum` on one of `scopeIds`, and if not, why not. */
function holds(actor: Actor, minimum: Role, scopeIds: readonly string[]): MediaDecision {
  if (atLeast(effectiveRole(actor.assignments, scopeIds), minimum)) return allow;
  return atLeast(highestRole(actor.assignments), minimum)
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/**
 * Uploading needs `editor` or above on every chosen scope. A scoped editor must pick at least one
 * of their scopes, and only those: no scope needs a global role.
 */
export function canUploadImage(actor: Actor, scopeIds: readonly string[]): MediaDecision {
  if (mayGiveScopes(actor, 'editor', scopeIds)) return allow;
  return holds(actor, 'editor', scopeIds).allowed
    ? deny('out_of_scope')
    : holds(actor, 'editor', []);
}

/** Images are evaluated like content: the rank on the image's scopes against its minimum role. */
export function canViewImage(
  actor: Actor | null,
  image: Pick<ImageSubject, 'minRole' | 'scopeIds'>,
): boolean {
  return canView(effectiveRole(actor?.assignments ?? null, image.scopeIds), image.minRole);
}

/**
 * Whether an image may be used in a content (a gallery, a share image): an image with no scope
 * goes anywhere, and one with scopes must share at least one with the content. A content with no
 * scope only takes images with no scope.
 */
export function imageUsableIn(
  image: Pick<ImageSubject, 'scopeIds'>,
  contentScopeIds: readonly string[],
): boolean {
  return image.scopeIds.length === 0 || image.scopeIds.some((id) => contentScopeIds.includes(id));
}

/** Editing the alternative text needs `editor` or above on the image's scope. */
export function canEditImage(actor: Actor, image: ImageSubject): MediaDecision {
  return holds(actor, 'editor', image.scopeIds);
}

/**
 * A `manager` deletes any image of their scope. An `editor` deletes their own images, as long as
 * they still hold `editor` on the image's scope.
 */
export function canDeleteImage(actor: Actor, image: ImageSubject): MediaDecision {
  if (holds(actor, 'manager', image.scopeIds).allowed) return allow;
  const asEditor = holds(actor, 'editor', image.scopeIds);
  if (!asEditor.allowed) return asEditor;
  return image.createdBy === actor.userId ? allow : deny('not_uploader');
}

/**
 * Changing the minimum role or the scopes after the upload needs `manager` or above on the
 * current scopes, and the scopes that change are only the ones the actor holds as a manager: the
 * others stay as they are. Ending with no scope needs a global manager.
 */
export function canChangeImageVisibility(
  actor: Actor,
  image: ImageSubject,
  next: { minRole: Role; scopeIds: readonly string[] },
): MediaDecision {
  const current = holds(actor, 'manager', image.scopeIds);
  if (!current.allowed) return current;
  return mayChangeScopes(actor, image.scopeIds, next.scopeIds) ? allow : deny('out_of_scope');
}

/**
 * What the upload form offers: the scopes the actor may upload to, and whether "no scope" is
 * among them. It agrees with `canUploadImage` for every choice.
 */
export function uploadableScopes(
  actor: Actor,
  scopes: readonly { id: string }[],
): { global: boolean; scopeIds: string[] } {
  return {
    global: canUploadImage(actor, []).allowed,
    scopeIds: scopes.map((scope) => scope.id).filter((id) => canUploadImage(actor, [id]).allowed),
  };
}

/**
 * What the edit form offers a `manager` who changes who sees an image: the scopes they hold,
 * and whether "no scope" is among them (it needs a global role). Nothing for anyone below.
 */
export function manageableScopes(
  actor: Actor,
  scopes: readonly { id: string }[],
): { global: boolean; scopeIds: string[] } {
  return {
    global: holds(actor, 'manager', []).allowed,
    scopeIds: scopes.map((scope) => scope.id).filter((id) => holds(actor, 'manager', [id]).allowed),
  };
}

/**
 * The minimum roles the actor may filter the library by: every level up to their highest role,
 * the widest audience first. Higher levels hold images they could not view anywhere.
 */
export function filterableRoles(actor: Actor): Role[] {
  const highest = highestRole(actor.assignments);
  return [...ROLES].reverse().filter((role) => atLeast(highest, role));
}
