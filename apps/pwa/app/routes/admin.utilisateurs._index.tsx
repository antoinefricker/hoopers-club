import { listScopes, listUsers } from '@hoopers-club/core/access/queries.server';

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

  return {
    page: await listUsers(database.db, { query, page }),
    query,
    deleted: params.get('deleted') === '1',
    inviteOptions: buildInvitationOptions(actor, await listScopes(database.db)),
  };
}

export default function Users({ loaderData }: Route.ComponentProps) {
  return (
    <UsersList
      page={loaderData.page}
      query={loaderData.query}
      deleted={loaderData.deleted}
      inviteOptions={loaderData.inviteOptions}
    />
  );
}
