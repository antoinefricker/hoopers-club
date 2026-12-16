import { listScopes, listUsers } from '@hoopers-club/core/access/queries.server';
import { ASSIGNABLE_ROLES } from '@hoopers-club/core/access/types';

import { buildInvitationOptions } from '~/features/invitations/invitation-options';
import { UsersList } from '~/features/users/users-list';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.utilisateurs._index';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Utilisateurs – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'manager');

  const params = new URL(request.url).searchParams;
  const query = params.get('q')?.trim() ?? '';
  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isFinite(requested) && requested > 0 ? requested : 1;

  // A role or a scope that does not exist is ignored: the list is simply not filtered by it.
  const scopes = await listScopes(database.db);
  const requestedRole = params.get('role');
  const role = ASSIGNABLE_ROLES.find((assignable) => assignable === requestedRole);
  const requestedScope = params.get('perimetre');
  const scope =
    requestedScope === 'global' || scopes.some((item) => item.id === requestedScope)
      ? (requestedScope ?? undefined)
      : undefined;

  return {
    page: await listUsers(database.db, { query, role, scope, page }),
    filters: { query, role: role ?? '', scope: scope ?? '' },
    scopes: scopes.map(({ id, label }) => ({ id, label })),
    deleted: params.get('deleted') === '1',
    inviteOptions: buildInvitationOptions(actor, scopes),
  };
}

export default function Users({ loaderData }: Route.ComponentProps) {
  return (
    <UsersList
      page={loaderData.page}
      filters={loaderData.filters}
      scopes={loaderData.scopes}
      deleted={loaderData.deleted}
      inviteOptions={loaderData.inviteOptions}
    />
  );
}
