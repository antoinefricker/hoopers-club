import { listScopes } from '@hoopers-club/core/access/queries.server';
import { PUBLICATION_STATUSES } from '@hoopers-club/core/pages/types';
import { deletePlay, duplicatePlay } from '@hoopers-club/core/plays/mutations.server';
import { listPlaysForAdmin } from '@hoopers-club/core/plays/queries.server';
import { data, redirect } from 'react-router';

import { playActionError } from '~/features/plays/play-errors';
import { type PlayFilters, PlaysScreen } from '~/features/plays/plays-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.systemes._index';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Systèmes de jeu – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const params = new URL(request.url).searchParams;

  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const status = params.get('statut') ?? '';
  const scopes = await listScopes(database.db);
  const requestedScope = params.get('perimetre') ?? '';
  const filters: PlayFilters = {
    query: params.get('q')?.trim() ?? '',
    status: (PUBLICATION_STATUSES as readonly string[]).includes(status)
      ? (status as PlayFilters['status'])
      : '',
    // Anything that is not a listed scope leaves the list unfiltered.
    scope:
      requestedScope === 'global' || scopes.some((scope) => scope.id === requestedScope)
        ? requestedScope
        : '',
  };

  const page = await listPlaysForAdmin(database.db, actor, {
    query: filters.query,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.scope ? { scope: filters.scope } : {}),
    page: Number.isFinite(requested) && requested > 0 ? requested : 1,
  });

  return {
    page,
    filters,
    scopes: scopes.map(({ id, label }) => ({ id, label })),
    deleted: params.get('deleted') === '1',
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');
  const form = await request.formData();
  const intent = form.get('intent');
  const id = String(form.get('id') ?? '');

  try {
    if (intent === 'delete') {
      await deletePlay(database.db, actor, id);
      return { ok: true, message: 'Le système a été supprimé.' };
    }
    if (intent === 'duplicate') {
      const copy = await duplicatePlay(database.db, actor, id);
      return redirect(`/admin/systemes/${copy.id}?creee=1`);
    }
    return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
  } catch (error) {
    const { status, message } = playActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function Plays({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PlaysScreen
      page={loaderData.page}
      filters={loaderData.filters}
      scopes={loaderData.scopes}
      deleted={loaderData.deleted}
      result={actionData}
    />
  );
}
