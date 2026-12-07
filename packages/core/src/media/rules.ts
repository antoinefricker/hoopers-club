// The rules that decide who may upload, see, edit and delete images. Pure functions with no
// database and no request, built on the effective role of the access module: the highest role
// among a user's global assignments and their assignments on the image's scope (with no scope,
// only global assignments count).
import { atLeast, canView, effectiveRole, highestRole } from '../access/rules';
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
  scopeId: string | null;
  /** The uploader, or null once their account was deleted. */
  createdBy: string | null;
};

const allow: MediaDecision = { allowed: true };
const deny = (reason: MediaDenialReason): MediaDecision => ({ allowed: false, reason });

/** Whether the actor holds at least `minimum` on `scopeId`, and if not, why not. */
function holds(actor: Actor, minimum: Role, scopeId: string | null): MediaDecision {
  if (atLeast(effectiveRole(actor.assignments, scopeId), minimum)) return allow;
  return atLeast(highestRole(actor.assignments), minimum)
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/**
 * Uploading needs `editor` or above on the chosen scope. A scoped editor must pick one of their
 * scopes: no scope needs a global role.
 */
export function canUploadImage(actor: Actor, scopeId: string | null): MediaDecision {
  return holds(actor, 'editor', scopeId);
}

/** Images are evaluated like content: the rank on the image's scope against its minimum role. */
export function canViewImage(
  actor: Actor | null,
  image: Pick<ImageSubject, 'minRole' | 'scopeId'>,
): boolean {
  return canView(effectiveRole(actor?.assignments ?? null, image.scopeId), image.minRole);
}

/** Editing the alternative text needs `editor` or above on the image's scope. */
export function canEditImage(actor: Actor, image: ImageSubject): MediaDecision {
  return holds(actor, 'editor', image.scopeId);
}

/**
 * A `manager` deletes any image of their scope. An `editor` deletes their own images, as long as
 * they still hold `editor` on the image's scope.
 */
export function canDeleteImage(actor: Actor, image: ImageSubject): MediaDecision {
  if (holds(actor, 'manager', image.scopeId).allowed) return allow;
  const asEditor = holds(actor, 'editor', image.scopeId);
  if (!asEditor.allowed) return asEditor;
  return image.createdBy === actor.userId ? allow : deny('not_uploader');
}

/**
 * Changing the minimum role or the scope after the upload needs `manager` or above on the
 * current scope and, when the scope changes, on the new one too.
 */
export function canChangeImageVisibility(
  actor: Actor,
  image: ImageSubject,
  next: { minRole: Role; scopeId: string | null },
): MediaDecision {
  const current = holds(actor, 'manager', image.scopeId);
  if (!current.allowed) return current;
  return next.scopeId === image.scopeId ? allow : holds(actor, 'manager', next.scopeId);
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
    global: canUploadImage(actor, null).allowed,
    scopeIds: scopes.map((scope) => scope.id).filter((id) => canUploadImage(actor, id).allowed),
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
    global: holds(actor, 'manager', null).allowed,
    scopeIds: scopes.map((scope) => scope.id).filter((id) => holds(actor, 'manager', id).allowed),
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
