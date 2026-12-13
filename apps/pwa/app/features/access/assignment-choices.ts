import {
  ASSIGNABLE_ROLES,
  type AssignableRole,
  type Assignment,
} from '@hoopers-club/core/access/types';

import { ROLE_LABELS } from './roles';

/** The value of the scope select for « Global ». It matches `assignmentValue`. */
export const GLOBAL_SCOPE = 'global';

/**
 * What a person may choose for one role: the role, and the scopes it may be given on. The scope
 * `value` is `global` or a scope id, so `${role}:${value}` is the value `assignmentValue` gives.
 */
export type AssignmentChoice = {
  role: AssignableRole;
  label: string;
  scopes: { value: string; label: string }[];
};

/**
 * Groups the allowed assignments by role, in the order of the roles, each with « Global » first and
 * then its scopes by label. The rules decide which pairs are allowed; this only shapes them for the
 * role and scope selects.
 */
export function buildAssignmentChoices(
  allowed: readonly Assignment[],
  scopeLabels: ReadonlyMap<string, string>,
): AssignmentChoice[] {
  return ASSIGNABLE_ROLES.flatMap((role) => {
    const scopes = allowed
      .filter((assignment) => assignment.role === role)
      .map((assignment) => ({
        value: assignment.scopeId ?? GLOBAL_SCOPE,
        label:
          assignment.scopeId === null
            ? 'Global'
            : (scopeLabels.get(assignment.scopeId) ?? 'Périmètre supprimé'),
      }))
      .sort(
        (a, b) =>
          Number(b.value === GLOBAL_SCOPE) - Number(a.value === GLOBAL_SCOPE) ||
          a.label.localeCompare(b.label, 'fr'),
      );
    return scopes.length === 0 ? [] : [{ role, label: ROLE_LABELS[role], scopes }];
  });
}
