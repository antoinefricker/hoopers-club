import { PlayError } from '@hoopers-club/core/plays/errors';
import { deletePlay, updatePlay } from '@hoopers-club/core/plays/mutations.server';
import { getPlayForEditing } from '@hoopers-club/core/plays/queries.server';
import { parsePlayForm } from '@hoopers-club/core/plays/schemas';
import { useState } from 'react';
import { data, redirect } from 'react-router';

import { playFormValues } from '~/features/plays/form-values';
import { playActionError, playErrorMessage, playErrorStatus } from '~/features/plays/play-errors';
import { PlayForm } from '~/features/plays/play-form';
import { selectablePlayRoles } from '~/features/plays/play-options';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.systemes.$id';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Modifier le système – Administration – HoopersClub' }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');

  let editable;
  try {
    editable = await getPlayForEditing(database.db, actor, params.id);
  } catch (error) {
    if (!(error instanceof PlayError)) throw error;
    throw new Response(playErrorMessage(error.code, error.reason), {
      status: playErrorStatus(error.code),
    });
  }
  if (!editable) throw new Response('Not Found', { status: 404, statusText: 'Not Found' });

  return {
    values: playFormValues(editable),
    scopeOptions: editable.scopeOptions,
    canBeUnscoped: editable.canBeUnscoped,
    canChangeScope: editable.canChangeScope,
    roles: selectablePlayRoles(actor, editable.scopeId),
    canPublish: editable.canPublish,
    publicationState: editable.publicationStatus,
    canDelete: editable.canDelete,
    notice: new URL(request.url).searchParams.has('creee') ? 'Le système a été créé.' : undefined,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');
  const form = await request.formData();

  try {
    if (form.get('intent') === 'delete') {
      await deletePlay(database.db, actor, params.id);
      return redirect('/admin/systemes?deleted=1');
    }
    // Without a drawing in the form, the play keeps the one it has.
    const editable = await getPlayForEditing(database.db, actor, params.id);
    if (!editable) throw new PlayError('not_found');
    await updatePlay(database.db, actor, params.id, parsePlayForm(form, editable.data));
    return { ok: true, message: 'Le système a été enregistré.' };
  } catch (error) {
    const { status, message } = playActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function EditPlay({ loaderData, actionData }: Route.ComponentProps) {
  // Kept here, above the keyed form, so that a save (which remounts it) leaves the mode alone.
  // Opening a system to edit it starts in edit mode; « Mode lecture » is one click away.
  const [editorMode, setEditorMode] = useState<'play' | 'edit'>('edit');

  return (
    <PlayForm
      // A new version starts the form over from what was saved.
      key={loaderData.values.version}
      mode="edit"
      values={loaderData.values}
      scopeOptions={loaderData.scopeOptions}
      canBeUnscoped={loaderData.canBeUnscoped}
      canChangeScope={loaderData.canChangeScope}
      roles={loaderData.roles}
      canPublish={loaderData.canPublish}
      publicationState={loaderData.publicationState}
      canDelete={loaderData.canDelete}
      {...(loaderData.notice ? { notice: loaderData.notice } : {})}
      editorMode={editorMode}
      onEditorModeChange={setEditorMode}
      result={actionData}
    />
  );
}
