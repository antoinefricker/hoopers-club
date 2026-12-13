import { PUBLICATION_STATUSES } from '@hoopers-club/core/pages/types';
import { deletePost } from '@hoopers-club/core/posts/mutations.server';
import { listCategories, listPostsForAdmin } from '@hoopers-club/core/posts/queries.server';
import { data } from 'react-router';

import { postActionError } from '~/features/posts/post-errors';
import { type PostFilters, PostsScreen } from '~/features/posts/posts-screen';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.articles._index';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Articles – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const params = new URL(request.url).searchParams;

  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const status = params.get('statut') ?? '';
  const filters: PostFilters = {
    query: params.get('q')?.trim() ?? '',
    status: (PUBLICATION_STATUSES as readonly string[]).includes(status)
      ? (status as PostFilters['status'])
      : '',
    categoryId: params.get('categorie') ?? '',
  };

  const [page, categories] = await Promise.all([
    listPostsForAdmin(database.db, actor, {
      query: filters.query,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      page: Number.isFinite(requested) && requested > 0 ? requested : 1,
    }),
    listCategories(database.db, { pageSize: 200 }),
  ]);

  return {
    page,
    filters,
    categories: categories.items.map(({ id, slug, label }) => ({ id, slug, label })),
    // A scoped editor creates under their own scopes, so everyone who gets here may start one.
    canCreate: true,
    deleted: params.get('deleted') === '1',
    now: new Date(),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');
  const form = await request.formData();

  try {
    if (form.get('intent') !== 'delete') {
      return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
    await deletePost(database.db, actor, String(form.get('id') ?? ''));
    return { ok: true, message: 'L’article a été supprimé.' };
  } catch (error) {
    const { status, message } = postActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function Posts({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PostsScreen
      page={loaderData.page}
      filters={loaderData.filters}
      categories={loaderData.categories}
      now={loaderData.now}
      canCreate={loaderData.canCreate}
      deleted={loaderData.deleted}
      result={actionData}
    />
  );
}
