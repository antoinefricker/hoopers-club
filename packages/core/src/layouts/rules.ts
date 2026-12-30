// The rules that decide who may edit a layout and what it may hold. Pure functions with no
// database and no request, built on the effective role of the access module: the highest role
// among a user's global assignments and their assignments on any scope of the content that
// carries the layout (with no scope, only global assignments count).
import { atLeast, canView, effectiveRole, highestRole } from '../access/rules';
import { type Actor, type Role, ROLES } from '../access/types';
import type { LayoutSubject } from './types';

/** Why a rule refused an action. The web app maps each reason to a French message. */
export type LayoutDenialReason =
  /** The actor does not hold `editor` or above anywhere. */
  | 'insufficient_role'
  /** The actor holds a high enough role, but not on this scope (or globally, for no scope). */
  | 'out_of_scope'
  /** A block cannot be restricted to a role above the one the actor holds on the content. */
  | 'above_own_rank';

export type LayoutDecision = { allowed: true } | { allowed: false; reason: LayoutDenialReason };

const allow: LayoutDecision = { allowed: true };
const deny = (reason: LayoutDenialReason): LayoutDecision => ({ allowed: false, reason });

/** The role of the actor on the content that carries the layout. */
function roleOn(actor: Actor | null, subject: LayoutSubject): Role {
  return effectiveRole(actor?.assignments ?? null, subject.scopeIds);
}

/**
 * Editing a layout needs `editor` or above on a scope of the content that carries it, so a
 * scoped editor edits content in their scopes only, and content with no scope needs a global role.
 */
export function canEditLayout(actor: Actor, subject: LayoutSubject): LayoutDecision {
  if (atLeast(roleOn(actor, subject), 'editor')) return allow;
  return atLeast(highestRole(actor.assignments), 'editor')
    ? deny('out_of_scope')
    : deny('insufficient_role');
}

/**
 * A rule that says a block type may be added to a content type. Both limits are optional: no scope
 * means content in any scope (or none), no role means every editor. The role is the one needed to
 * add the block, not the `minRole` that decides who sees it.
 */
export type BlockTypeRule = {
  blockType: string;
  scopeId: string | null;
  minRoleToAdd: Role | null;
};

/**
 * The block types the actor may add to this layout, from the rules of its content type. A type is
 * allowed when at least one rule matches a scope of the content (content with no scope only
 * matches rules with no scope) and the actor's role on it. Rules only add, so none can take away
 * what another allows. Someone who cannot edit the layout may add nothing. The result lists each
 * type once, in the order of the rules.
 */
export function allowedBlockTypes(
  rules: readonly BlockTypeRule[],
  actor: Actor,
  subject: LayoutSubject,
): string[] {
  if (!canEditLayout(actor, subject).allowed) return [];

  const role = roleOn(actor, subject);
  const types = new Set<string>();
  for (const rule of rules) {
    const scopeMatches = rule.scopeId === null || subject.scopeIds.includes(rule.scopeId);
    const roleMatches = rule.minRoleToAdd === null || atLeast(role, rule.minRoleToAdd);
    if (scopeMatches && roleMatches) types.add(rule.blockType);
  }
  return [...types];
}

/**
 * The roles a block can be restricted to: from `public` up to the actor's role on the content, in
 * rank order. Nobody can restrict a block above their own role, so nobody locks themselves out.
 */
export function selectableMinRoles(actor: Actor, subject: LayoutSubject): Role[] {
  const role = roleOn(actor, subject);
  return ROLES.filter((candidate) => atLeast(role, candidate)).reverse();
}

export function canSetBlockMinRole(
  actor: Actor,
  subject: LayoutSubject,
  minRole: Role,
): LayoutDecision {
  return atLeast(roleOn(actor, subject), minRole) ? allow : deny('above_own_rank');
}

/**
 * A block above the actor's role is locked: they receive a placeholder with no content, and may
 * move it but not edit or remove it.
 */
export function isBlockLocked(
  actor: Actor,
  subject: LayoutSubject,
  block: { minRole: Role },
): boolean {
  return !atLeast(roleOn(actor, subject), block.minRole);
}

/** Whether a viewer (a visitor when null) may receive a block. Hidden blocks are never sent. */
export function canViewBlock(
  viewer: Actor | null,
  subject: LayoutSubject,
  block: { minRole: Role },
): boolean {
  return canView(roleOn(viewer, subject), block.minRole);
}

/**
 * A block can only use images that everyone who can see the block can see too: the image's
 * `minRole` must be at or below the block's own.
 */
export function imageFitsBlock(image: { minRole: Role }, blockMinRole: Role): boolean {
  return atLeast(blockMinRole, image.minRole);
}

/** The block type rules are global configuration: only an admin reads and changes them. */
export function canManageBlockTypeRules(actor: Actor): LayoutDecision {
  return atLeast(effectiveRole(actor.assignments, null), 'admin')
    ? allow
    : deny('insufficient_role');
}
