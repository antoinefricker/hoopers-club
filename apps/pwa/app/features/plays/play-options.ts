import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { type Actor, type Role, ROLES } from '@hoopers-club/core/access/types';
import { canSetPlayMinRole } from '@hoopers-club/core/plays/rules';

/**
 * The roles a person may restrict a play to: up to the role they hold over its scopes. For a new
 * play the scopes are not chosen yet (`'any'`), so the highest role they hold anywhere decides and
 * the mutation checks the rest.
 */
export function selectablePlayRoles(actor: Actor, scopeIds: string[] | 'any'): Role[] {
  if (scopeIds === 'any') {
    const own = highestRole(actor.assignments);
    return ROLES.filter((role) => atLeast(own, role));
  }
  return ROLES.filter((role) => canSetPlayMinRole(actor, { scopeIds }, role).allowed);
}
