import { atLeast, effectiveRole, highestRole } from '@hoopers-club/core/access/rules';
import { type Actor, type Role, ROLES } from '@hoopers-club/core/access/types';
import { canChangeScope, canSetMinRole } from '@hoopers-club/core/pages/rules';

import type { ScopeChoice } from '~/components/scopes-field';

/**
 * The roles a person may restrict a page to: up to the role they hold on it. For a new page the
 * parent is not chosen yet (`'any'`), so the highest role they hold anywhere decides and the
 * mutation checks the rest.
 */
export function selectablePageRoles(actor: Actor, scopeIds: readonly string[] | 'any'): Role[] {
  if (scopeIds === 'any') {
    const own = highestRole(actor.assignments);
    return ROLES.filter((role) => atLeast(own, role));
  }
  return ROLES.filter((role) => canSetMinRole(actor, { scopeIds: [...scopeIds] }, role).allowed);
}

/** What the scope field of the page form offers to the person. */
export type PageScopeChoices = {
  /** The scopes shown in the list: those the person may give, and those the page has already. */
  options: ScopeChoice[];
  /** Whether « Hériter du parent » is open to the person. */
  canInherit: boolean;
  /** Nothing can be changed: the field shows the scopes and stays closed to edits. */
  disabled: boolean;
};

/**
 * The scope choices of the page form. On a page that exists, `canChangeScope` decides: the scopes
 * the person manages can be added or removed, the other scopes of the page stay ticked and locked.
 * A new page inherits unless the person picks scopes, and each scope they pick is checked against
 * itself.
 *
 * `page` carries the effective scopes (what the rules check) and the own ones (what is locked).
 */
export function selectablePageScopes(
  actor: Actor,
  page: { scopeIds: readonly string[]; ownScopeIds: readonly string[] } | null,
  scopes: readonly { id: string; label: string }[],
): PageScopeChoices {
  if (!page) {
    const options = scopes
      .filter(
        (scope) =>
          canChangeScope(actor, { scopeIds: [scope.id] }, { mode: 'own', scopeIds: [scope.id] })
            .allowed,
      )
      .map((scope) => ({ id: scope.id, label: scope.label }));
    return { options, canInherit: true, disabled: options.length === 0 };
  }

  const subject = { scopeIds: [...page.scopeIds] };
  const canInherit = canChangeScope(actor, subject, { mode: 'inherit', scopeIds: [] }).allowed;
  const manages = (scopeId: string) =>
    atLeast(effectiveRole(actor.assignments, scopeId), 'manager');
  const manager = canChangeScope(actor, subject, {
    mode: 'own',
    scopeIds: subject.scopeIds,
  }).allowed;
  const options: ScopeChoice[] = [];
  for (const scope of scopes) {
    const held = page.ownScopeIds.includes(scope.id);
    if (!held && !(manager && manages(scope.id))) continue;
    options.push({ id: scope.id, label: scope.label, locked: !(manager && manages(scope.id)) });
  }
  return { options, canInherit, disabled: !manager };
}
