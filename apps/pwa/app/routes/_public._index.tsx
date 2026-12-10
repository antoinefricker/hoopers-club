import { data, Link, useRouteLoaderData } from 'react-router';

import { Button } from '~/components/ui/button';
import { PageView } from '~/features/pages/page-view';
import { PRIVATE_HEADERS, readPublicPage } from '~/features/pages/public-page.server';
import {
  FALLBACK_SITE_TITLE,
  pageMeta,
  PUBLIC_LAYOUT_ROUTE_ID,
  siteTitleOf,
} from '~/features/pages/seo';

import type { Route } from './+types/_public._index';

// The home page is the page with an empty path. Until one exists, the site shows a placeholder, so
// a fresh install works. Editors and above (on any scope) can enter the administration.
export async function loader({ request }: Route.LoaderArgs) {
  const result = await readPublicPage(request, '');
  return data(result, {
    headers: result.kind === 'page' && result.restricted ? PRIVATE_HEADERS : {},
  });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ loaderData: result, matches }: Route.MetaArgs) {
  const siteTitle = siteTitleOf(matches);
  return result?.kind === 'page'
    ? pageMeta(result, siteTitle)
    : [
        { title: siteTitle },
        { name: 'description', content: 'Le site internet de votre club de basket.' },
      ];
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const layout = useRouteLoaderData(PUBLIC_LAYOUT_ROUTE_ID) as
    { site: { title: string } } | undefined;
  if (loaderData.kind === 'page') {
    return (
      <PageView
        page={loaderData.page}
        blocks={loaderData.blocks}
        unpublished={loaderData.unpublished}
        canEdit={loaderData.canEdit}
      />
    );
  }

  return (
    <main className="container mx-auto p-4 pt-16">
      <h1 className="text-3xl font-bold">{layout?.site.title ?? FALLBACK_SITE_TITLE}</h1>
      <p className="mt-2">Le site internet de votre club de basket.</p>
      <Button asChild className="mt-6">
        {loaderData.canAccessAdmin ? (
          <Link to="/admin">Administration</Link>
        ) : (
          <Link to="/auth/connexion">Se connecter</Link>
        )}
      </Button>
    </main>
  );
}
