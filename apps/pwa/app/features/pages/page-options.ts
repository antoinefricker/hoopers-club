import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { type Actor, type Role, ROLES } from '@hoopers-club/core/access/types';
import { canChangeScope, canSetMinRole } from '@hoopers-club/core/pages/rules';
import type { PageScopeChoice } from '@hoopers-club/core/pages/types';

export type ScopeChoiceOption = { value: string; label: string };

/**
 * The roles a person may restrict a page to: up to the role they hold on it. For a new page the
 * parent is not chosen yet (`'any'`), so the highest role they hold anywhere decides and the
 * mutation checks the rest.
 */
export function selectablePageRoles(actor: Actor, scopeId: string | null | 'any'): Role[] {
  if (scopeId === 'any') {
    const own = highestRole(actor.assignments);
    return ROLES.filter((role) => atLeast(own, role));
  }
  return ROLES.filter((role) => canSetMinRole(actor, { scopeId }, role).allowed);
}

/**
 * The scope choices the person may make for a page: `inherit`, `none` and the scopes they manage,
 * or null when `inherit` is all they have (the screen then shows it, disabled). On a page that
 * exists, `canChangeScope` decides; a new page inherits unless the person picks another scope,
 * and that choice is checked against the scope itself.
 */
export function selectableScopeChoices(
  actor: Actor,
  page: { scopeId: string | null } | null,
  scopes: readonly { id: string; label: string }[],
  inheritLabel: string,
): ScopeChoiceOption[] | null {
  const allowed = (choice: PageScopeChoice) => {
    if (page) return canChangeScope(actor, page, choice).allowed;
    if (choice.mode === 'inherit') return true;
    return canChangeScope(actor, { scopeId: choice.scopeId }, choice).allowed;
  };

  const options: ScopeChoiceOption[] = [];
  if (allowed({ mode: 'inherit', scopeId: null })) {
    options.push({ value: 'inherit', label: inheritLabel });
  }
  if (allowed({ mode: 'none', scopeId: null })) {
    options.push({ value: 'none', label: 'Aucun périmètre' });
  }
  for (const scope of scopes) {
    if (allowed({ mode: 'scope', scopeId: scope.id })) {
      options.push({ value: scope.id, label: scope.label });
    }
  }
  return options.length > 1 ? options : null;
}
