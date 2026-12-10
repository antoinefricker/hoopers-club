import {
  type CreatedInvitation,
  createInvitation,
  INVITATION_VALIDITY_DAYS,
  resendInvitation,
  revokeInvitation,
} from '@hoopers-club/core/access/mutations.server';
import { listInvitations, listScopes } from '@hoopers-club/core/access/queries.server';
import { assignableAssignments } from '@hoopers-club/core/access/rules';
import { assignmentSchema } from '@hoopers-club/core/access/schemas';
import type { AssignableRole } from '@hoopers-club/core/access/types';
import { data } from 'react-router';

import { InvitationEmail, invitationEmailSubject } from '~/emails/invitation-email';
import { actionErrorMessage } from '~/features/access/access-errors';
import { assignmentLabel, assignmentValue, parseAssignmentValue } from '~/features/access/roles';
import { InvitationsScreen } from '~/features/invitations/invitations-screen';
import { database } from '~/lib/db.server';
import { env } from '~/lib/env.server';
import { sendMail } from '~/lib/mail.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.invitations';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Invitations – Administration – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'manager');
  const scopes = await listScopes(database.db);
  const scopeLabel = new Map(scopes.map((scope) => [scope.id, scope.label]));
  const label = (role: AssignableRole, scopeId: string | null) =>
    assignmentLabel({ role, scopeId }, scopeId ? (scopeLabel.get(scopeId) ?? null) : null);

  const requested = Number.parseInt(new URL(request.url).searchParams.get('page') ?? '1', 10);
  const page = Number.isFinite(requested) && requested > 0 ? requested : 1;
  const listed = await listInvitations(database.db, actor.userId, { page });
  return {
    total: listed.total,
    page: listed.page,
    pageSize: listed.pageSize,
    invitations: listed.invitations.map((invitation) => ({
      id: invitation.id,
      email: invitation.email,
      roleLabel: invitation.role ? label(invitation.role, invitation.scopeId) : null,
      inviterName: invitation.inviterName,
      expiresAt: invitation.expiresAt,
      status: invitation.status,
    })),
    // The screen offers what the rules allow, and the mutations check it again.
    options: assignableAssignments(
      actor,
      scopes.map((scope) => scope.id),
    ).map((option) => ({
      value: assignmentValue(option),
      label: label(option.role, option.scopeId),
    })),
  };
}

/** The role chosen in the form: nothing means a plain account. */
function readRole(value: FormDataEntryValue | null) {
  if (value === null || value === '') return { role: null, scopeId: null };
  return assignmentSchema.parse(parseAssignmentValue(value) ?? {});
}

/** Sends the invitation email. The link holds the token, which is shown only here. */
async function sendInvitation(
  invitation: CreatedInvitation,
  inviterName: string,
  roleLabel: string | null,
) {
  const url = new URL(`/auth/invitation/${invitation.token}`, env.APP_URL).toString();
  await sendMail({
    to: invitation.email,
    subject: invitationEmailSubject,
    react: InvitationEmail({
      inviterName,
      roleLabel,
      url,
      expiresInDays: INVITATION_VALIDITY_DAYS,
    }),
  });
}

const NOT_SENT =
  'L’invitation est enregistrée, mais l’email n’a pas pu être envoyé. Utilisez « Renvoyer » pour réessayer.';

export async function action({ request }: Route.ActionArgs) {
  const { actor, user } = await requireRole(request, 'manager');
  const form = await request.formData();

  try {
    switch (form.get('intent')) {
      case 'create': {
        const { role, scopeId } = readRole(form.get('assignment'));
        const invitation = await createInvitation(database.db, actor.userId, {
          email: String(form.get('email') ?? ''),
          role,
          scopeId,
        });
        const label = await roleLabelOf(invitation);
        try {
          await sendInvitation(invitation, user.name, label);
        } catch (error) {
          console.error('Failed to send an invitation email', error);
          return data({ ok: false, message: NOT_SENT }, { status: 502 });
        }
        return { ok: true, message: `L’invitation a été envoyée à ${invitation.email}.` };
      }

      case 'resend': {
        const invitation = await resendInvitation(
          database.db,
          actor.userId,
          String(form.get('id') ?? ''),
        );
        const label = await roleLabelOf(invitation);
        try {
          await sendInvitation(invitation, user.name, label);
        } catch (error) {
          console.error('Failed to send an invitation email', error);
          return data({ ok: false, message: NOT_SENT }, { status: 502 });
        }
        return { ok: true, message: `L’invitation a été renvoyée à ${invitation.email}.` };
      }

      case 'revoke':
        await revokeInvitation(database.db, actor.userId, String(form.get('id') ?? ''));
        return { ok: true, message: 'L’invitation a été annulée.' };

      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    return data({ ok: false, message: actionErrorMessage(error) }, { status: 400 });
  }
}

async function roleLabelOf(invitation: CreatedInvitation): Promise<string | null> {
  if (!invitation.role) return null;
  const scopes = await listScopes(database.db);
  const scopeLabel = scopes.find((scope) => scope.id === invitation.scopeId)?.label ?? null;
  return assignmentLabel({ role: invitation.role, scopeId: invitation.scopeId }, scopeLabel);
}

export default function Invitations({ loaderData, actionData }: Route.ComponentProps) {
  return <InvitationsScreen {...loaderData} result={actionData} />;
}
