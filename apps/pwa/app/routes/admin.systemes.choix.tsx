import { listPublishedPlaysForViewer } from '@hoopers-club/core/plays/queries.server';

import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.systemes.choix';

/**
 * The published plays the author may see, by title: what the picker of the play block lists.
 * A resource route, loaded by a fetcher while the layout editor is open.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  return { plays: await listPublishedPlaysForViewer(database.db, actor) };
}
