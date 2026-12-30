import { createPlay } from '@hoopers-club/core/plays/mutations.server';
import { getNewPlayChoices } from '@hoopers-club/core/plays/queries.server';
import { parsePlayForm } from '@hoopers-club/core/plays/schemas';
import { data, redirect } from 'react-router';

import { emptyPlayValues } from '~/features/plays/form-values';
import { playActionError } from '~/features/plays/play-errors';
import { PlayForm } from '~/features/plays/play-form';
import { selectablePlayRoles } from '~/features/plays/play-options';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.systemes.nouveau';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Nouveau système – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'editor');
  const choices = await getNewPlayChoices(database.db, actor);
  // Who can only write under some scopes starts on the first one they hold.
  const firstScope = choices.canBeUnscoped ? null : (choices.scopeOptions[0]?.id ?? null);

  return {
    values: emptyPlayValues(firstScope ? [firstScope] : []),
    ...choices,
    roles: selectablePlayRoles(actor, 'any'),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'editor');

  try {
    const input = parsePlayForm(await request.formData());
    const play = await createPlay(database.db, actor, input);
    return redirect(`/admin/systemes/${play.id}?creee=1`);
  } catch (error) {
    const { status, message } = playActionError(error);
    return data({ ok: false, message }, { status });
  }
}

export default function NewPlay({ loaderData, actionData }: Route.ComponentProps) {
  return (
    <PlayForm
      mode="create"
      // A new system is drawn right away: open the editor in edit mode.
      editorMode="edit"
      values={loaderData.values}
      scopeOptions={loaderData.scopeOptions}
      canBeUnscoped={loaderData.canBeUnscoped}
      canChangeScope
      roles={loaderData.roles}
      canPublish={loaderData.canPublish}
      result={actionData}
    />
  );
}
