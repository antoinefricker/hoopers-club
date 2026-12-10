import { listScopes } from '@hoopers-club/core/access/queries.server';
import { getNewLayoutForEditing } from '@hoopers-club/core/layouts/queries.server';
import { createPage } from '@hoopers-club/core/pages/mutations.server';
import { findPageByPath, listParentOptions } from '@hoopers-club/core/pages/queries.server';
import { canCreatePage, canPublish } from '@hoopers-club/core/pages/rules';
import { parsePageForm } from '@hoopers-club/core/pages/schemas';
import { data, redirect } from 'react-router';

import { emptyFormValues } from '~/features/pages/form-values';
import { pageActionError } from '~/features/pages/page-errors';
import { PageForm } from '~/features/pages/page-form';
import { selectablePageRoles, selectableScopeChoices } from '~/features/pages/page-options';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.pages.nouvelle';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Nouvelle page – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const [parentOptions, scopes, home] = await Promise.all([
    listParentOptions(database.db, actor),
    listScopes(database.db),
    findPageByPath(database.db, ''),
  ]);
  const canBeRoot = canCreatePage(actor, null).allowed;
  // Who only edits under some pages gets their scope for the blocks until the parent is saved.
  const layoutScopeId = canBeRoot ? null : (parentOptions[0]?.scopeId ?? null);
  const layout = await getNewLayoutForEditing(database.db, actor, 'page', {
    scopeId: layoutScopeId,
  });
  const scopeList = scopes.map((scope) => ({ id: scope.id, label: scope.label }));

  return {
    actor,
    layout,
    layoutScopeId,
    parentOptions,
    canBeRoot,
    // Only a global manager creates the home page, and there is one at most.
    canCreateHome: home === null && canPublish(actor, { scopeId: null }).allowed,
    canPublish: canPublish(actor, { scopeId: layoutScopeId }).allowed,
    scopes: scopeList,
    roles: selectablePageRoles(actor, 'any'),
    scopeChoices: selectableScopeChoices(actor, null, scopeList, 'Hériter du parent'),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');

  try {
    const { input, layout } = parsePageForm(await request.formData());
    const { page } = await createPage(database.db, actor, input, layout);
    return redirect(`/admin/pages/${page.id}?creee=1`);
  } catch (error) {
    const { status, message, layoutError } = pageActionError(error);
    return data({ ok: false, message, ...(layoutError ? { layoutError } : {}) }, { status });
  }
}

export default function NewPage({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PageForm
      mode="create"
      values={emptyFormValues()}
      layout={loaderData.layout}
      actor={loaderData.actor}
      layoutScopeId={loaderData.layoutScopeId}
      isHome={false}
      canCreateHome={loaderData.canCreateHome}
      parentOptions={loaderData.parentOptions}
      canBeRoot={loaderData.canBeRoot}
      inherited={{ scopeId: null, minRole: 'public' }}
      scopes={loaderData.scopes}
      roles={loaderData.roles}
      scopeChoices={loaderData.scopeChoices}
      canPublish={loaderData.canPublish}
      result={actionData}
    />
  );
}
