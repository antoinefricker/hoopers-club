import { atLeast, highestRole } from '@hoopers-club/core/access/rules';
import { getPageForViewer } from '@hoopers-club/core/pages/queries.server';
import type { PageView } from '@hoopers-club/core/pages/types';
import { redirect } from 'react-router';

import { database } from '~/lib/db.server';
import { getAccess, redirectToLogin } from '~/lib/session.server';
import { storage } from '~/lib/storage.server';

/** What the public routes need to show a page. */
export type PublicPageData = Extract<PageView, { kind: 'page' }>;

export type PublicPageResult =
  | PublicPageData
  /** No page lives at this path: the route decides between a 404 and a fallback. */
  | { kind: 'none'; canAccessAdmin: boolean };

/** The headers of an answer that must not be kept by a shared cache. */
export const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store' };

/**
 * Answers a request on a path: the page, or `none`. Everything else is decided here, once, for
 * every public route: an old address is a `301` to the current one, a visitor on a page that needs
 * an account is sent to the login page (which brings them back), a signed-in person whose rank is
 * too low gets a `403` (the root error page shows "Accès refusé").
 */
export async function readPublicPage(request: Request, path: string): Promise<PublicPageResult> {
  const access = await getAccess(request);
  const view = await getPageForViewer(
    database.db,
    storage,
    access?.actor ?? null,
    path,
    new Date(),
  );

  switch (view.kind) {
    case 'page':
      return view;
    case 'redirect':
      // `to` is the current path of the page, already with its leading slash.
      throw redirect(view.to, 301);
    case 'login_required':
      throw redirectToLogin(request);
    case 'forbidden':
      throw new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
    case 'not_found':
      return {
        kind: 'none',
        canAccessAdmin: access !== null && atLeast(highestRole(access.actor.assignments), 'editor'),
      };
  }
}
