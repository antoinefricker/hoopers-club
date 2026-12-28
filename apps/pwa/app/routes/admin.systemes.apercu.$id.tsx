import { getPlayForViewer } from '@hoopers-club/core/plays/queries.server';

import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.systemes.apercu.$id';

/**
 * One play as the play block shows it, for the preview of a block in the layout editor. The
 * access rules are the ones of the public block (published, and within the viewer's reach): the
 * author sees what a visitor with their role would see. A resource route, loaded by a fetcher.
 */
export async function loader({ request, params }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const found = await getPlayForViewer(database.db, actor, params.id);
  return {
    play: found === null ? null : { id: found.id, title: found.title, document: found.play },
  };
}
