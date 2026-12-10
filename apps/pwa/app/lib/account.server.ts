import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Actor } from '@hoopers-club/core/access/types';

import { assignmentLabel } from '~/features/access/roles';

import { database } from './db.server';

/**
 * What the account page shows, for `/compte` and for `/admin/compte`: the user, their roles as a
 * person reads them, and whether they just followed a confirmation link of an email change.
 */
export async function accountPageData(
  { user, actor }: { user: { name: string; email: string }; actor: Actor },
  request: Request,
) {
  const scopes = await listScopes(database.db);
  const scopeLabel = new Map(scopes.map((scope) => [scope.id, scope.label]));

  return {
    user: { name: user.name, email: user.email },
    roles: actor.assignments.map((assignment) =>
      assignmentLabel(
        assignment,
        assignment.scopeId ? (scopeLabel.get(assignment.scopeId) ?? null) : null,
      ),
    ),
    emailConfirmed: new URL(request.url).searchParams.get('email') === 'confirm',
  };
}
