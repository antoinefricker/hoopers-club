import { assignableAssignments } from '@hoopers-club/core/access/rules';
import type { Actor } from '@hoopers-club/core/access/types';

import { assignmentLabel, assignmentValue } from '../access/roles';

export type InvitationOption = { value: string; label: string };

/**
 * The roles the signed-in user may invite with, as the invitation form lists them. The screen
 * offers what the rules allow, and the mutations check it again.
 */
export function buildInvitationOptions(
  actor: Actor,
  scopes: readonly { id: string; label: string }[],
): InvitationOption[] {
  const scopeLabel = new Map(scopes.map((scope) => [scope.id, scope.label]));
  return assignableAssignments(
    actor,
    scopes.map((scope) => scope.id),
  ).map((option) => ({
    value: assignmentValue(option),
    label: assignmentLabel(
      option,
      option.scopeId ? (scopeLabel.get(option.scopeId) ?? null) : null,
    ),
  }));
}
