import { getNewLayoutForEditing } from '@hoopers-club/core/layouts/queries.server';
import { createPost } from '@hoopers-club/core/posts/mutations.server';
import { getNewPostChoices } from '@hoopers-club/core/posts/queries.server';
import { parsePostForm } from '@hoopers-club/core/posts/schemas';
import { data, redirect } from 'react-router';

import { emptyPostValues } from '~/features/posts/form-values';
import { postActionError } from '~/features/posts/post-errors';
import { PostForm } from '~/features/posts/post-form';
import { selectablePostRoles, selectablePostScopes } from '~/features/posts/post-options';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.articles.nouveau';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Nouvel article – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const choices = await getNewPostChoices(database.db, actor);
  // Who can only write under some scopes starts on the first one they hold.
  const firstScopes = choices.canBeUnscoped
    ? []
    : choices.scopeOptions.slice(0, 1).map(({ id }) => id);
  const layout = await getNewLayoutForEditing(database.db, actor, 'post', {
    scopeIds: firstScopes,
  });

  return {
    actor,
    layout,
    layoutScopeIds: firstScopes,
    values: emptyPostValues(new Date(), firstScopes),
    categoryOptions: choices.categoryOptions,
    tagOptions: choices.tagOptions,
    canPublish: choices.canPublish,
    scopeChoices: selectablePostScopes(actor, null, [], choices.scopeOptions),
    roles: selectablePostRoles(actor, 'any'),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');

  try {
    const { input, layout } = parsePostForm(await request.formData());
    const { post } = await createPost(database.db, actor, input, layout);
    return redirect(`/admin/articles/${post.id}?creee=1`);
  } catch (error) {
    const { status, message, layoutError } = postActionError(error);
    return data({ ok: false, message, ...(layoutError ? { layoutError } : {}) }, { status });
  }
}

export default function NewPost({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PostForm
      mode="create"
      values={loaderData.values}
      layout={loaderData.layout}
      actor={loaderData.actor}
      layoutScopeIds={loaderData.layoutScopeIds}
      categoryOptions={loaderData.categoryOptions}
      tagOptions={loaderData.tagOptions}
      scopeChoices={loaderData.scopeChoices}
      roles={loaderData.roles}
      canPublish={loaderData.canPublish}
      derivedExcerpt={null}
      result={actionData}
    />
  );
}
