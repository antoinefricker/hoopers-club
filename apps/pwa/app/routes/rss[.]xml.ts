import { listFeedPosts } from '@hoopers-club/core/posts/queries.server';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';

import { buildRss, originOf } from '~/features/posts/feeds';
import { database } from '~/lib/db.server';

import type { Route } from './+types/rss[.]xml';

/** The RSS feed: the newest public posts, whoever asks, so it never depends on a session. */
export async function loader({ request }: Route.LoaderArgs) {
  const [settings, posts] = await Promise.all([
    getSiteSettings(database.db),
    listFeedPosts(database.db, new Date()),
  ]);
  const body = buildRss(
    {
      origin: originOf(request),
      title: settings.title,
      description: `Les derniers articles de ${settings.title}`,
    },
    posts,
  );
  return new Response(body, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
