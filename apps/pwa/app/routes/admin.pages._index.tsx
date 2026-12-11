import { listScopes } from '@hoopers-club/core/access/queries.server';
import { deletePage, movePage, repositionPage } from '@hoopers-club/core/pages/mutations.server';
import { listPageTree } from '@hoopers-club/core/pages/queries.server';
import { canCreatePage } from '@hoopers-club/core/pages/rules';
import { data } from 'react-router';

import { pageActionError } from '~/features/pages/page-errors';
import { PagesScreen } from '~/features/pages/pages-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.pages._index';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Pages – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const [items, scopes] = await Promise.all([
    listPageTree(database.db, actor),
    listScopes(database.db),
  ]);

  return {
    items,
    scopeLabels: Object.fromEntries(scopes.map((scope) => [scope.id, scope.label])),
    // A first-level page needs a global role; a page under another one needs the edit right on it,
    // and a person who can edit a page can create under it.
    canCreate: canCreatePage(actor, null).allowed || items.some((item) => item.depth < 3),
    now: new Date(),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');
  const form = await request.formData();
  const id = String(form.get('id') ?? '');

  try {
    switch (form.get('intent')) {
      case 'move': {
        const direction = form.get('direction') === 'up' ? 'up' : 'down';
        await movePage(database.db, actor, id, direction);
        return { ok: true, message: 'La page a été déplacée.' };
      }
      case 'reposition': {
        // A blank field is none: a root page, or the first place.
        const parentId = String(form.get('parentId') ?? '') || null;
        const afterId = String(form.get('afterId') ?? '') || null;
        await repositionPage(database.db, actor, id, { parentId, afterId });
        return { ok: true, message: 'La page a été déplacée.' };
      }
      case 'delete': {
        await deletePage(database.db, actor, id);
        return { ok: true, message: 'La page a été supprimée.' };
      }
      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    const { status, message } = pageActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function Pages({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PagesScreen
      items={loaderData.items}
      scopeLabels={loaderData.scopeLabels}
      canCreate={loaderData.canCreate}
      now={loaderData.now}
      result={actionData}
    />
  );
}
