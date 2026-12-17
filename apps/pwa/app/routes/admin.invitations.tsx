import {
  type CreatedInvitation,
  createInvitation,
  INVITATION_VALIDITY_DAYS,
  resendInvitation,
  revokeExpiredInvitations,
  revokeInvitation,
  updateInvitationAssignments,
} from '@hoopers-club/core/access/mutations.server';
import {
  countExpiredInvitations,
  listInvitations,
  listScopes,
} from '@hoopers-club/core/access/queries.server';
import { invitationAssignmentsSchema } from '@hoopers-club/core/access/schemas';
import {
  ASSIGNABLE_ROLES,
  defaultSortDirection,
  INVITATION_SORTS,
} from '@hoopers-club/core/access/types';
import { data } from 'react-router';

import { InvitationEmail, invitationEmailSubject } from '~/emails/invitation-email';
import { actionErrorMessage } from '~/features/access/access-errors';
import { assignmentLabel, assignmentValue, parseAssignmentValue } from '~/features/access/roles';
import { buildInvitationOptions } from '~/features/invitations/invitation-options';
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

  const params = new URL(request.url).searchParams;
  const requested = Number.parseInt(params.get('page') ?? '1', 10);
  const page = Number.isFinite(requested) && requested > 0 ? requested : 1;
  const query = params.get('q')?.trim() ?? '';

  // A role or a scope that does not exist is ignored: the list is simply not filtered by it.
  const requestedRole = params.get('role');
  const role = ASSIGNABLE_ROLES.find((assignable) => assignable === requestedRole);
  const requestedScope = params.get('perimetre');
  const scope =
    requestedScope === 'global' || scopes.some((item) => item.id === requestedScope)
      ? (requestedScope ?? undefined)
      : undefined;

  // An unknown column or direction falls back to the default: latest expiry first.
  const sort = INVITATION_SORTS.find((known) => known === params.get('tri')) ?? 'expiration';
  const requestedDirection = params.get('ordre');
  const direction =
    requestedDirection === 'asc' || requestedDirection === 'desc'
      ? requestedDirection
      : defaultSortDirection(sort);

  const listed = await listInvitations(database.db, actor.userId, {
    query,
    role,
    scope,
    sort,
    direction,
    page,
  });
  const expiredCount = await countExpiredInvitations(database.db, actor.userId);
  return {
    expiredCount,
    filters: { query, role: role ?? '', scope: scope ?? '' },
    sorting: { sort, direction },
    scopes: scopes.map(({ id, label }) => ({ id, label })),
    total: listed.total,
    page: listed.page,
    pageSize: listed.pageSize,
    invitations: listed.invitations.map((invitation) => ({
      id: invitation.id,
      email: invitation.email,
      assignments: invitation.assignments.map((assignment) => ({
        value: assignmentValue(assignment),
        role: assignment.role,
        scope: assignment.scopeId === null ? null : (assignment.scopeLabel ?? 'périmètre supprimé'),
      })),
      inviterName: invitation.inviterName,
      expiresAt: invitation.expiresAt,
      status: invitation.status,
    })),
    options: buildInvitationOptions(actor, scopes),
  };
}

/**
 * The roles chosen in the form, one `assignment` field each: none means a plain account. They are
 * checked here, so that a malformed value is refused before anything is called.
 */
function readAssignments(form: FormData) {
  return invitationAssignmentsSchema.parse(
    form
      .getAll('assignment')
      .filter((value) => value !== '')
      .map((value) => parseAssignmentValue(value) ?? {}),
  );
}

/** Sends the invitation email. The link holds the token, which is shown only here. */
async function sendInvitation(
  invitation: CreatedInvitation,
  inviterName: string,
  roleLabels: string[],
) {
  const url = new URL(`/auth/invitation/${invitation.token}`, env.APP_URL).toString();
  await sendMail({
    to: invitation.email,
    subject: invitationEmailSubject,
    react: InvitationEmail({
      inviterName,
      roleLabels,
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
        const invitation = await createInvitation(database.db, actor.userId, {
          email: String(form.get('email') ?? ''),
          assignments: readAssignments(form),
        });
        const labels = await roleLabelsOf(invitation);
        try {
          await sendInvitation(invitation, user.name, labels);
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
        const labels = await roleLabelsOf(invitation);
        try {
          await sendInvitation(invitation, user.name, labels);
        } catch (error) {
          console.error('Failed to send an invitation email', error);
          return data({ ok: false, message: NOT_SENT }, { status: 502 });
        }
        return { ok: true, message: `L’invitation a été renvoyée à ${invitation.email}.` };
      }

      case 'update':
        await updateInvitationAssignments(database.db, actor.userId, String(form.get('id') ?? ''), {
          assignments: readAssignments(form),
        });
        return { ok: true, message: 'Les rôles de l’invitation ont été modifiés.' };

      case 'revoke':
        await revokeInvitation(database.db, actor.userId, String(form.get('id') ?? ''));
        return { ok: true, message: 'L’invitation a été annulée.' };

      case 'revoke-expired': {
        const deleted = await revokeExpiredInvitations(database.db, actor.userId);
        return {
          ok: true,
          message:
            deleted === 0
              ? 'Aucune invitation expirée à supprimer.'
              : deleted === 1
                ? 'Une invitation expirée a été supprimée.'
                : `${deleted} invitations expirées ont été supprimées.`,
        };
      }

      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    return data({ ok: false, message: actionErrorMessage(error) }, { status: 400 });
  }
}

/** What the invitation gives, as people read it in the email. */
async function roleLabelsOf(invitation: CreatedInvitation): Promise<string[]> {
  if (invitation.assignments.length === 0) return [];
  const scopes = await listScopes(database.db);
  return invitation.assignments.map((assignment) =>
    assignmentLabel(
      assignment,
      scopes.find((scope) => scope.id === assignment.scopeId)?.label ?? null,
    ),
  );
}

export default function Invitations({ loaderData, actionData }: Route.ComponentProps) {
  return <InvitationsScreen {...loaderData} result={actionData} />;
}
