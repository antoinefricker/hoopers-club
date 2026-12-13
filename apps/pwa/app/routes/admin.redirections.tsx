import {
  createRedirect,
  deleteRedirect,
  updateRedirect,
} from '@hoopers-club/core/redirects/mutations.server';
import { listRedirectsPage } from '@hoopers-club/core/redirects/queries.server';
import { data } from 'react-router';

import { redirectActionError } from '~/features/redirects/redirect-errors';
import { RedirectsScreen } from '~/features/redirects/redirects-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.redirections';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Redirections – Administration – HoopersClub' }];
}

// Redirects are managed by an admin. The mutations check it again.
export async function loader({ request }: Route.LoaderArgs) {
  await requireRole(request, 'admin');
  const params = new URL(request.url).searchParams;
  const query = params.get('q')?.trim() ?? '';
  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isFinite(requested) && requested > 0 ? requested : 1;
  return { page: await listRedirectsPage(database.db, { query, page }), query };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'admin');
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '');
  const intent = form.get('intent');
  const id = text('id');
  const input = { fromPath: text('fromPath'), pageId: text('pageId') };

  try {
    switch (intent) {
      case 'create': {
        const created = await createRedirect(database.db, actor, input);
        return {
          ok: true,
          intent: 'create' as const,
          message: `La redirection depuis « /${created.fromPath} » a été créée.`,
        };
      }
      case 'update': {
        const updated = await updateRedirect(database.db, actor, id, input);
        return {
          ok: true,
          intent: 'update' as const,
          id,
          message: `La redirection depuis « /${updated.fromPath} » a été enregistrée.`,
        };
      }
      case 'delete': {
        await deleteRedirect(database.db, actor, id);
        return { ok: true, intent: 'delete' as const, message: 'La redirection a été supprimée.' };
      }
      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    // The intent and the id tell the screen which dialog the failure belongs to.
    return data(
      {
        ok: false,
        intent: intent === 'create' || intent === 'update' ? intent : undefined,
        id: intent === 'update' ? id : undefined,
        message: redirectActionError(error),
      },
      { status: 400 },
    );
  }
}

export default function Redirects({ loaderData, actionData }: Route.ComponentProps) {
  return <RedirectsScreen page={loaderData.page} query={loaderData.query} result={actionData} />;
}
