import type { Assignment, Role } from '@hoopers-club/core/access/types';

/** The French name of each role. */
export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrateur',
  manager: 'Gestionnaire',
  editor: 'Éditeur',
  member: 'Membre',
  viewer: 'Lecteur',
  public: 'Visiteur',
};

/** An assignment as a person reads it: "Éditeur · Partenaires", or "Gestionnaire · global". */
export function assignmentLabel(assignment: Assignment, scopeLabel: string | null): string {
  return `${ROLE_LABELS[assignment.role]} · ${assignment.scopeId === null ? 'global' : (scopeLabel ?? 'périmètre supprimé')}`;
}

/**
 * The value of an option of the role chooser: the role and the scope, or `global`.
 * Scope ids are UUIDs, so a colon cannot appear in them.
 */
export function assignmentValue(assignment: Assignment): string {
  return `${assignment.role}:${assignment.scopeId ?? 'global'}`;
}

/** The inverse of `assignmentValue`. The result still has to be validated. */
export function parseAssignmentValue(
  value: unknown,
): { role: string; scopeId: string | null } | null {
  if (typeof value !== 'string') return null;
  const [role, scope, ...rest] = value.split(':');
  if (!role || !scope || rest.length > 0) return null;
  return { role, scopeId: scope === 'global' ? null : scope };
}
