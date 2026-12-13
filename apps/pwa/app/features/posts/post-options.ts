import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { type Actor, type Role, ROLES } from '@hoopers-club/core/access/types';
import { canSetPostMinRole } from '@hoopers-club/core/posts/rules';

/**
 * The roles a person may restrict a post to: up to the role they hold on its scope. For a new
 * post the scope is not chosen yet (`'any'`), so the highest role they hold anywhere decides and
 * the mutation checks the rest.
 */
export function selectablePostRoles(actor: Actor, scopeId: string | null | 'any'): Role[] {
  if (scopeId === 'any') {
    const own = highestRole(actor.assignments);
    return ROLES.filter((role) => atLeast(own, role));
  }
  return ROLES.filter((role) => canSetPostMinRole(actor, { scopeId }, role).allowed);
}
