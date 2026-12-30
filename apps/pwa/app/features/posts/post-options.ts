import { atLeast, effectiveRole, highestRole } from '@hoopers-club/core/access/rules';
import { type Actor, type Role, ROLES } from '@hoopers-club/core/access/types';
import { canChangePostScope, canSetPostMinRole } from '@hoopers-club/core/posts/rules';
import type { ScopeOption } from '@hoopers-club/core/posts/types';

import type { ScopeChoice } from '~/components/scopes-field';

/**
 * The roles a person may restrict a post to: up to the role they hold on its scopes. For a new
 * post the scopes are not chosen yet (`'any'`), so the highest role they hold anywhere decides and
 * the mutation checks the rest.
 */
export function selectablePostRoles(actor: Actor, scopeIds: readonly string[] | 'any'): Role[] {
  if (scopeIds === 'any') {
    const own = highestRole(actor.assignments);
    return ROLES.filter((role) => atLeast(own, role));
  }
  return ROLES.filter(
    (role) => canSetPostMinRole(actor, { scopeIds: [...scopeIds] }, role).allowed,
  );
}

/** What the scope field of the post form offers to the person. */
export type PostScopeChoices = {
  /** The scopes shown in the list: those the person may give, and those the post has already. */
  options: ScopeChoice[];
  /** Nothing can be changed: the field shows the scopes and is closed to edits. */
  disabled: boolean;
};

/**
 * The scope choices of the post form. A new post offers the scopes the person may write under
 * (`createOptions`, from the core). On a post that exists, `canChangePostScope` decides: the scopes
 * the person manages can be added or removed, the other scopes of the post stay ticked and locked.
 */
export function selectablePostScopes(
  actor: Actor,
  post: { scopeIds: readonly string[] } | null,
  scopes: readonly { id: string; label: string }[],
  createOptions: readonly ScopeOption[],
): PostScopeChoices {
  if (!post) {
    return { options: createOptions.map(({ id, label }) => ({ id, label })), disabled: false };
  }
  const subject = { scopeIds: [...post.scopeIds] };
  const manager = canChangePostScope(actor, subject, subject).allowed;
  const manages = (scopeId: string) =>
    atLeast(effectiveRole(actor.assignments, scopeId), 'manager');
  const options: ScopeChoice[] = [];
  for (const scope of scopes) {
    const held = post.scopeIds.includes(scope.id);
    const free = manager && manages(scope.id);
    if (held || free) options.push({ id: scope.id, label: scope.label, locked: !free });
  }
  return { options, disabled: !manager };
}
