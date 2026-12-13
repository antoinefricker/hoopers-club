import { getPostForViewer, listPublicPosts } from '@hoopers-club/core/posts/queries.server';
import type { PostView, PublicFeed } from '@hoopers-club/core/posts/types';
import { data } from 'react-router';

import { database } from '~/lib/db.server';
import { getAccess, redirectToLogin } from '~/lib/session.server';
import { storage } from '~/lib/storage.server';

import { PRIVATE_HEADERS } from '../pages/public-page.server';

export type PublicPostData = Extract<PostView, { kind: 'post' }>;

/**
 * Answers a request on a post slug, once, for the public route: a visitor on a post that needs an
 * account is sent to the login page (which brings them back), a signed-in person whose rank is too
 * low gets a `403` (the root error page shows "Accès refusé"), and a post that is not there, or not
 * public, is a `404`.
 */
export async function readPublicPost(request: Request, slug: string): Promise<PublicPostData> {
  const access = await getAccess(request);
  const view = await getPostForViewer(
    database.db,
    storage,
    access?.actor ?? null,
    slug,
    new Date(),
  );

  switch (view.kind) {
    case 'post':
      return view;
    case 'login_required':
      throw redirectToLogin(request);
    case 'forbidden':
      throw new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
    case 'not_found':
      throw new Response('Not Found', { status: 404, statusText: 'Not Found' });
  }
}

/** A page number: a positive integer, else the first page. */
export function pageOf(value: string | null): number {
  const requested = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(requested) && requested > 0 ? requested : 1;
}

/**
 * Answers a request on the feed: the filters and the page come from the address. A filter that
 * names nothing is a `404`. The feed of a signed-in person may hold posts a visitor cannot see, so
 * only the feed of a visitor may be kept by a shared cache.
 */
export async function readPublicFeed(request: Request) {
  const access = await getAccess(request);
  const search = new URL(request.url).searchParams;
  const feed: PublicFeed = await listPublicPosts(
    database.db,
    storage,
    access?.actor ?? null,
    new Date(),
    {
      categorySlug: search.get('categorie')?.trim() || undefined,
      tagSlug: search.get('etiquette')?.trim() || undefined,
      page: pageOf(search.get('page')),
    },
  );
  if (feed.filterUnknown) {
    throw new Response('Not Found', { status: 404, statusText: 'Not Found' });
  }
  return data(feed, { headers: access ? PRIVATE_HEADERS : {} });
}
