import { data } from 'react-router';

import { PageView } from '~/features/pages/page-view';
import { PRIVATE_HEADERS, readPublicPage } from '~/features/pages/public-page.server';
import { pageMeta } from '~/features/pages/seo';

import type { Route } from './+types/_public.$';

export async function loader({ request, params }: Route.LoaderArgs) {
  const result = await readPublicPage(request, params['*'] ?? '');
  if (result.kind === 'none') {
    throw new Response('Not Found', { status: 404, statusText: 'Not Found' });
  }
  // Nothing but a public page for everyone may be kept by a cache.
  return data(result, { headers: result.restricted ? PRIVATE_HEADERS : {} });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ loaderData: page }: Route.MetaArgs) {
  return page ? pageMeta(page) : [{ title: 'Page introuvable – HoopersClub' }];
}

export default function PublicPage({ loaderData }: Route.ComponentProps) {
  return (
    <PageView
      page={loaderData.page}
      blocks={loaderData.blocks}
      unpublished={loaderData.unpublished}
      canEdit={loaderData.canEdit}
    />
  );
}
