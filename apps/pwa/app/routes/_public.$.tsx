import { data } from 'react-router';

import { PageView } from '~/features/pages/page-view';
import { PRIVATE_HEADERS, readPublicPage } from '~/features/pages/public-page.server';
import { pageMeta, siteTitleOf } from '~/features/pages/seo';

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

export function meta({ loaderData: page, matches }: Route.MetaArgs) {
  const siteTitle = siteTitleOf(matches);
  return page ? pageMeta(page, siteTitle) : [{ title: `Page introuvable – ${siteTitle}` }];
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
