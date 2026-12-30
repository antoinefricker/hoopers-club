import { listScopes } from '@hoopers-club/core/access/queries.server';
import { getLayoutForEditing } from '@hoopers-club/core/layouts/queries.server';
import { getImage } from '@hoopers-club/core/media/queries.server';
import { imageUrl } from '@hoopers-club/core/media/urls';
import { PostError } from '@hoopers-club/core/posts/errors';
import { deriveExcerpt } from '@hoopers-club/core/posts/excerpt';
import { deletePost, updatePost } from '@hoopers-club/core/posts/mutations.server';
import { getPostForEditing } from '@hoopers-club/core/posts/queries.server';
import { parsePostForm } from '@hoopers-club/core/posts/schemas';
import { data, redirect } from 'react-router';

import { publicationState } from '~/features/pages/publication';
import { postFormValues } from '~/features/posts/form-values';
import { postActionError, postErrorMessage, postErrorStatus } from '~/features/posts/post-errors';
import { PostForm } from '~/features/posts/post-form';
import { selectablePostRoles, selectablePostScopes } from '~/features/posts/post-options';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';
import { storage } from '~/lib/storage.server';

import type { Route } from './+types/admin.articles.$id';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Modifier l’article – Administration – HoopersClub' }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');

  let editable;
  try {
    editable = await getPostForEditing(database.db, actor, params.id);
  } catch (error) {
    if (!(error instanceof PostError)) throw error;
    throw new Response(postErrorMessage(error.code, error.reason), {
      status: postErrorStatus(error.code),
    });
  }
  if (!editable) throw new Response('Not Found', { status: 404, statusText: 'Not Found' });

  const { post } = editable;
  const layout = await getLayoutForEditing(database.db, actor, post.layoutId, {
    scopeIds: post.scopeIds,
  });
  if (!layout) throw new Response('Not Found', { status: 404, statusText: 'Not Found' });

  const [image, scopes] = await Promise.all([
    post.seoImageId ? getImage(database.db, post.seoImageId) : null,
    listScopes(database.db),
  ]);
  const seoImage = image
    ? { id: image.id, altText: image.altText, src: imageUrl(storage, image, '320') }
    : null;
  // A block the person cannot read has no data here, and is never public text for the preview.
  const derivedExcerpt = deriveExcerpt(
    layout.blocks.flatMap((block, position) =>
      'locked' in block
        ? []
        : [{ type: block.type, position, minRole: block.minRole, data: block.data }],
    ),
  );

  return {
    actor,
    values: postFormValues(post, editable.categories, editable.tags, seoImage),
    layout,
    layoutScopeIds: post.scopeIds,
    categoryOptions: editable.categoryOptions,
    tagOptions: editable.tagOptions,
    scopeChoices: selectablePostScopes(
      actor,
      post,
      scopes.map((scope) => ({ id: scope.id, label: scope.label })),
      editable.scopeOptions,
    ),
    roles: selectablePostRoles(actor, post.scopeIds),
    canPublish: editable.canPublish,
    publicationState: publicationState(post, new Date()),
    canDelete: editable.canDelete,
    derivedExcerpt,
    publicPath: `/blog/${post.slug}`,
    notice: new URL(request.url).searchParams.has('creee') ? 'L’article a été créé.' : undefined,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');
  const form = await request.formData();

  try {
    if (form.get('intent') === 'delete') {
      await deletePost(database.db, actor, params.id);
      return redirect('/admin/articles?deleted=1');
    }
    const { input, layout } = parsePostForm(form);
    await updatePost(database.db, actor, params.id, input, layout);
    return { ok: true, message: 'L’article a été enregistré.' };
  } catch (error) {
    const { status, message, layoutError } = postActionError(error);
    return data({ ok: false, message, ...(layoutError ? { layoutError } : {}) }, { status });
  }
}

export default function EditPost({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PostForm
      // A new version starts the form over from what was saved.
      key={loaderData.values.version}
      mode="edit"
      values={loaderData.values}
      layout={loaderData.layout}
      actor={loaderData.actor}
      layoutScopeIds={loaderData.layoutScopeIds}
      categoryOptions={loaderData.categoryOptions}
      tagOptions={loaderData.tagOptions}
      scopeChoices={loaderData.scopeChoices}
      roles={loaderData.roles}
      canPublish={loaderData.canPublish}
      publicationState={loaderData.publicationState}
      canDelete={loaderData.canDelete}
      derivedExcerpt={loaderData.derivedExcerpt}
      publicPath={loaderData.publicPath}
      {...(loaderData.notice ? { notice: loaderData.notice } : {})}
      result={actionData}
    />
  );
}
