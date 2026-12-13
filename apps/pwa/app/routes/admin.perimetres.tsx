import { createScope, deleteScope, renameScope } from '@hoopers-club/core/access/mutations.server';
import { listScopesPage } from '@hoopers-club/core/access/queries.server';
import { data } from 'react-router';

import { actionErrorMessage } from '~/features/access/access-errors';
import { ScopesScreen } from '~/features/scopes/scopes-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.perimetres';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Périmètres – Administration – HoopersClub' }];
}

// Scopes are managed globally, by an admin. The mutations check it again.
export async function loader({ request }: Route.LoaderArgs) {
  await requireRole(request, 'admin');
  const params = new URL(request.url).searchParams;
  const query = params.get('q')?.trim() ?? '';
  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isFinite(requested) && requested > 0 ? requested : 1;
  return { page: await listScopesPage(database.db, { query, page }), query };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'admin');
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '');
  const intent = form.get('intent');

  try {
    switch (intent) {
      case 'create': {
        const scope = await createScope(database.db, actor.userId, {
          label: text('label'),
          name: text('name'),
        });
        return {
          ok: true,
          intent: 'create' as const,
          message: `Le périmètre « ${scope.label} » a été créé.`,
        };
      }
      case 'rename': {
        const scope = await renameScope(database.db, actor.userId, text('id'), {
          label: text('label'),
          name: text('name'),
        });
        return {
          ok: true,
          intent: 'rename' as const,
          message: `Le périmètre a été renommé « ${scope.label} ».`,
        };
      }
      case 'delete': {
        await deleteScope(database.db, actor.userId, text('id'));
        return { ok: true, intent: 'delete' as const, message: 'Le périmètre a été supprimé.' };
      }
      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    // The intent tells the screen which form the failure belongs to.
    return data(
      {
        ok: false,
        intent: intent === 'create' ? ('create' as const) : undefined,
        message: actionErrorMessage(error),
      },
      { status: 400 },
    );
  }
}

export default function Scopes({ loaderData, actionData }: Route.ComponentProps) {
  return <ScopesScreen page={loaderData.page} query={loaderData.query} result={actionData} />;
}
