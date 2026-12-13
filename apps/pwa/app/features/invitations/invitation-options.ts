import { assignableAssignments } from '@hoopers-club/core/access/rules';
import type { Actor } from '@hoopers-club/core/access/types';

import { type AssignmentChoice, buildAssignmentChoices } from '../access/assignment-choices';

/**
 * The roles the signed-in user may invite with, and the scopes each may be given on, as the
 * invitation forms list them. The screen offers what the rules allow, and the mutations check it
 * again.
 */
export function buildInvitationOptions(
  actor: Actor,
  scopes: readonly { id: string; label: string }[],
): AssignmentChoice[] {
  return buildAssignmentChoices(
    assignableAssignments(
      actor,
      scopes.map((scope) => scope.id),
    ),
    new Map(scopes.map((scope) => [scope.id, scope.label])),
  );
}
