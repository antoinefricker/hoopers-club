import { listScopes } from '@hoopers-club/core/access/queries.server';
import { getLayoutForEditing } from '@hoopers-club/core/layouts/queries.server';
import { getImage } from '@hoopers-club/core/media/queries.server';
import { imageUrl } from '@hoopers-club/core/media/urls';
import { PageError } from '@hoopers-club/core/pages/errors';
import { deletePage, updatePage } from '@hoopers-club/core/pages/mutations.server';
import { getPageForEditing } from '@hoopers-club/core/pages/queries.server';
import { parsePageForm } from '@hoopers-club/core/pages/schemas';
import { data, redirect } from 'react-router';

import { pageFormValues } from '~/features/pages/form-values';
import { pageActionError, pageErrorMessage, pageErrorStatus } from '~/features/pages/page-errors';
import { PageForm } from '~/features/pages/page-form';
import { selectablePageRoles, selectableScopeChoices } from '~/features/pages/page-options';
import { publicationState, scopeLabel } from '~/features/pages/publication';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';
import { storage } from '~/lib/storage.server';

import type { Route } from './+types/admin.pages.$id';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Modifier la page – Administration – HoopersClub' }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');

  let editable;
  try {
    editable = await getPageForEditing(database.db, actor, params.id);
  } catch (error) {
    if (!(error instanceof PageError)) throw error;
    throw new Response(pageErrorMessage(error.code, error.reason), {
      status: pageErrorStatus(error.code),
    });
  }
  if (!editable) throw new Response('Not Found', { status: 404, statusText: 'Not Found' });

  const { page, effective } = editable;
  const layout = await getLayoutForEditing(database.db, actor, page.layoutId, {
    scopeId: effective.scopeId,
  });
  if (!layout) throw new Response('Not Found', { status: 404, statusText: 'Not Found' });

  const [scopes, image] = await Promise.all([
    listScopes(database.db),
    page.seoImageId ? getImage(database.db, page.seoImageId) : null,
  ]);
  const scopeList = scopes.map((scope) => ({ id: scope.id, label: scope.label }));
  const names = new Map(scopeList.map((scope) => [scope.id, scope.label]));
  const seoImage = image
    ? { id: image.id, altText: image.altText, src: imageUrl(storage, image, '320') }
    : null;

  return {
    actor,
    values: pageFormValues(page, seoImage),
    layout,
    layoutScopeId: effective.scopeId,
    isHome: page.path === '',
    publicPath: `/${page.path}`,
    parentOptions: editable.parentOptions,
    canBeRoot: editable.canBeRoot,
    inherited: editable.inherited,
    scopes: scopeList,
    roles: selectablePageRoles(actor, effective.scopeId),
    scopeChoices: selectableScopeChoices(
      actor,
      { scopeId: effective.scopeId },
      scopeList,
      `Hériter du parent (${scopeLabel(editable.inherited.scopeId, names)})`,
    ),
    canPublish: editable.canPublish,
    canDelete: editable.canDelete,
    hasChildren: editable.hasChildren,
    publicationState: publicationState(page, new Date()),
    notice: new URL(request.url).searchParams.has('creee') ? 'La page a été créée.' : undefined,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');

  try {
    const form = await request.formData();
    if (form.get('intent') === 'delete') {
      await deletePage(database.db, actor, params.id);
      return redirect('/admin/pages?deleted=1');
    }
    const { input, layout } = parsePageForm(form);
    await updatePage(database.db, actor, params.id, input, layout);
    return { ok: true, message: 'La page a été enregistrée.' };
  } catch (error) {
    const { status, message, layoutError } = pageActionError(error);
    return data({ ok: false, message, ...(layoutError ? { layoutError } : {}) }, { status });
  }
}

export default function EditPage({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PageForm
      // A new version starts the form over from what was saved.
      key={loaderData.values.version}
      mode="edit"
      values={loaderData.values}
      layout={loaderData.layout}
      actor={loaderData.actor}
      layoutScopeId={loaderData.layoutScopeId}
      isHome={loaderData.isHome}
      canCreateHome={false}
      parentOptions={loaderData.parentOptions}
      canBeRoot={loaderData.canBeRoot}
      inherited={loaderData.inherited}
      scopes={loaderData.scopes}
      roles={loaderData.roles}
      scopeChoices={loaderData.scopeChoices}
      canPublish={loaderData.canPublish}
      canDelete={loaderData.canDelete}
      hasChildren={loaderData.hasChildren}
      publicationState={loaderData.publicationState}
      publicPath={loaderData.publicPath}
      {...(loaderData.notice ? { notice: loaderData.notice } : {})}
      result={actionData}
    />
  );
}
