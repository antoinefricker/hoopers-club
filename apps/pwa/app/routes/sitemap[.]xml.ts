import { listSitemapEntries } from '@hoopers-club/core/posts/queries.server';

import { buildSitemap, originOf } from '~/features/posts/feeds';
import { database } from '~/lib/db.server';

import type { Route } from './+types/sitemap[.]xml';

/** The sitemap: what a visitor can read, nothing else, whoever asks. */
export async function loader({ request }: Route.LoaderArgs) {
  const entries = await listSitemapEntries(database.db, new Date());
  return new Response(buildSitemap(originOf(request), entries), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
