import { AccessError } from '@hoopers-club/core/access/errors';
import { acceptInvitation } from '@hoopers-club/core/access/mutations.server';
import { findInvitationByToken, listScopes } from '@hoopers-club/core/access/queries.server';
import { data, redirect } from 'react-router';

import { accessErrorMessage, actionErrorMessage } from '~/features/access/access-errors';
import { assignmentLabel } from '~/features/access/roles';
import { AcceptInvitation, InvalidInvitation } from '~/features/invitations/accept-invitation';
import { auth } from '~/lib/auth.server';
import { database } from '~/lib/db.server';
import { hashPassword } from '~/lib/password.server';
import { limitRequests } from '~/lib/rate-limit.server';

import type { Route } from './+types/auth.invitation.$token';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Invitation – HoopersClub' }];
}

// Looking at a link and using it are limited per client, so that the page is not a free oracle
// for guessing links (they are long and random, but the limit costs nothing).
const VIEW_LIMIT = { window: 5 * 60, max: 60 };
const ACCEPT_LIMIT = { window: 5 * 60, max: 10 };

export async function loader({ request, params }: Route.LoaderArgs) {
  await limitRequests(request, 'invitation-view', VIEW_LIMIT);

  // One answer for a link that never existed, was used, expired, or was revoked.
  const invitation = await findInvitationByToken(database.db, params.token);
  if (!invitation) return data({ valid: false as const }, { status: 404 });

  const scopes = await listScopes(database.db);
  const scopeLabel = scopes.find((scope) => scope.id === invitation.scopeId)?.label ?? null;
  return {
    valid: true as const,
    invitation: {
      email: invitation.email,
      inviterName: invitation.inviterName,
      roleLabel: invitation.role
        ? assignmentLabel({ role: invitation.role, scopeId: invitation.scopeId }, scopeLabel)
        : null,
    },
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  await limitRequests(request, 'invitation-accept', ACCEPT_LIMIT);

  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '');
  if (text('password') !== text('confirmation')) {
    return data({ message: 'Les deux mots de passe ne sont pas identiques.' }, { status: 400 });
  }

  try {
    const { email } = await acceptInvitation(
      database.db,
      { token: params.token, name: text('name'), password: text('password') },
      hashPassword,
    );

    // The account exists: sign the new user in, and hand their cookie to the browser.
    const signedIn = await auth.api.signInEmail({
      body: { email, password: text('password') },
      headers: request.headers,
      asResponse: true,
    });
    if (!signedIn.ok) return redirect('/auth/connexion');

    const headers = new Headers();
    for (const cookie of signedIn.headers.getSetCookie()) headers.append('Set-Cookie', cookie);
    return redirect('/compte', { headers });
  } catch (error) {
    if (error instanceof AccessError && error.code === 'invitation_invalid') {
      return data({ invalid: true as const, message: accessErrorMessage(error) }, { status: 404 });
    }
    return data({ message: actionErrorMessage(error) }, { status: 400 });
  }
}

export default function Invitation({ loaderData, actionData }: Route.ComponentProps) {
  if (!loaderData.valid || (actionData && 'invalid' in actionData && actionData.invalid)) {
    return <InvalidInvitation />;
  }
  return <AcceptInvitation invitation={loaderData.invitation} message={actionData?.message} />;
}
