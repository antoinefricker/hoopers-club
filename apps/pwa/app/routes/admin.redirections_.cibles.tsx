import { searchRedirectTargets } from '@hoopers-club/core/redirects/queries.server';

import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.redirections_.cibles';

// A resource route: the pages an admin can pick as the target of a redirect, for the picker.
export async function loader({ request }: Route.LoaderArgs) {
  await requireRole(request, 'admin');
  const query = new URL(request.url).searchParams.get('q') ?? '';
  return { targets: await searchRedirectTargets(database.db, query) };
}
