import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { type Actor, type Role, ROLES } from '@hoopers-club/core/access/types';
import { canSetPlayMinRole } from '@hoopers-club/core/plays/rules';

/**
 * The roles a person may restrict a play to: up to the role they hold on its scope. For a new
 * play the scope is not chosen yet (`'any'`), so the highest role they hold anywhere decides and
 * the mutation checks the rest.
 */
export function selectablePlayRoles(actor: Actor, scopeId: string | null | 'any'): Role[] {
  if (scopeId === 'any') {
    const own = highestRole(actor.assignments);
    return ROLES.filter((role) => atLeast(own, role));
  }
  return ROLES.filter((role) => canSetPlayMinRole(actor, { scopeId }, role).allowed);
}
