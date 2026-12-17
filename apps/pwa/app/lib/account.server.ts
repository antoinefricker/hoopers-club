import { AccessError } from '@hoopers-club/core/access/errors';
import { deleteOwnAccount } from '@hoopers-club/core/access/mutations.server';
import { isLastAdmin, listScopes } from '@hoopers-club/core/access/queries.server';
import type { Actor } from '@hoopers-club/core/access/types';
import { data, redirect } from 'react-router';

import { accessErrorMessage } from '~/features/access/access-errors';
import { assignmentLabel } from '~/features/access/roles';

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

  return {
    // The last admin cannot leave: the site must keep one.
    canDelete: !(await isLastAdmin(database.db, actor.userId)),
    user: { name: user.name, email: user.email },
    roles: actor.assignments.map((assignment) =>
      assignmentLabel(
        assignment,
        assignment.scopeId ? (scopeLabel.get(assignment.scopeId) ?? null) : null,
      ),
    ),
    emailConfirmed: new URL(request.url).searchParams.get('email') === 'confirm',
  };
}

/**
 * The action of the account page, for `/compte` and for `/admin/compte`: deletes the account of
 * the signed-in user. The session cookie is cleared in the same answer.
 */
export async function accountAction(
  { user, actor }: { user: { email: string }; actor: Actor },
  request: Request,
) {
  const form = await request.formData();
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
