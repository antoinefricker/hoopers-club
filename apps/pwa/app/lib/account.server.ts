import { AccessError } from '@hoopers-club/core/access/errors';
import { deleteOwnAccount, updateBio } from '@hoopers-club/core/access/mutations.server';
import { getUser, isLastAdmin, listScopes } from '@hoopers-club/core/access/queries.server';
import { roleRank } from '@hoopers-club/core/access/rules';
import type { Actor } from '@hoopers-club/core/access/types';
import { data, redirect } from 'react-router';

import { accessErrorMessage, actionErrorMessage } from '~/features/access/access-errors';

import { auth } from './auth.server';
import { database } from './db.server';

/**
 * What the account page shows, for `/compte` and for `/admin/compte`: the user, their roles as a
 * person reads them, and whether they just followed a confirmation link of an email change.
 */
export async function accountPageData(
  { user, actor }: { user: { name: string; email: string }; actor: Actor },
  request: Request,
) {
  const scopes = await listScopes(database.db);
  const scopeLabel = new Map(scopes.map((scope) => [scope.id, scope.label]));

  const details = await getUser(database.db, actor.userId);

  return {
    bio: details?.bio ?? '',
    // The last admin cannot leave: the site must keep one.
    canDelete: !(await isLastAdmin(database.db, actor.userId)),
    user: { name: user.name, email: user.email },
    // Highest role first; at the same role, a global one above the scoped ones, then by scope label.
    roles: actor.assignments
      .map((assignment) => ({
        role: assignment.role,
        scope: assignment.scopeId
          ? (scopeLabel.get(assignment.scopeId) ?? 'périmètre supprimé')
          : null,
      }))
      .sort(
        (a, b) =>
          roleRank(b.role) - roleRank(a.role) ||
          Number(a.scope !== null) - Number(b.scope !== null) ||
          (a.scope ?? '').localeCompare(b.scope ?? '', 'fr'),
      ),
    emailConfirmed: new URL(request.url).searchParams.get('email') === 'confirm',
  };
}

/**
 * The action of the account page, for `/compte` and for `/admin/compte`: saves the bio of the
 * signed-in user, or deletes their account (the session cookie is cleared in the same answer).
 */
export async function accountAction(
  { user, actor }: { user: { email: string }; actor: Actor },
  request: Request,
) {
  const form = await request.formData();
  if (form.get('intent') === 'save-bio') {
    try {
      await updateBio(database.db, actor.userId, actor.userId, form.get('bio') ?? '');
      return { ok: true, message: 'Votre bio a été enregistrée.' };
    } catch (error) {
      return data({ ok: false, message: actionErrorMessage(error) }, { status: 400 });
    }
  }
  if (form.get('intent') !== 'delete') {
    return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
  }
  // The confirmation is checked here too: a form can be sent without the dialog.
  if (
    String(form.get('confirmation') ?? '')
      .trim()
      .toLowerCase() !== user.email.toLowerCase()
  ) {
    return data(
      { ok: false, message: 'L’adresse saisie ne correspond pas à celle de votre compte.' },
      { status: 400 },
    );
  }

  try {
    // Sign out first: the sessions go with the account, and then there is nothing to sign out.
    const signedOut = await auth.api.signOut({ headers: request.headers, asResponse: true });
    await deleteOwnAccount(database.db, actor.userId);
    return redirect('/auth/connexion?account=deleted', { headers: signedOut.headers });
  } catch (error) {
    if (error instanceof AccessError) {
      return data({ ok: false, message: accessErrorMessage(error) }, { status: 400 });
    }
    throw error;
  }
}
