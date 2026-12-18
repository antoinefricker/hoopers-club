import { AccessError } from '@hoopers-club/core/access/errors';
import {
  assignRole,
  deleteUser,
  revokeRole,
  updateProfile,
} from '@hoopers-club/core/access/mutations.server';
import { getUser as findUser, listScopes } from '@hoopers-club/core/access/queries.server';
import {
  assignableAssignments,
  canAssign,
  canDeleteUser,
  canEditProfile,
  canRevoke,
} from '@hoopers-club/core/access/rules';
import { assignmentSchema } from '@hoopers-club/core/access/schemas';
import { data, redirect } from 'react-router';

import { actionErrorMessage } from '~/features/access/access-errors';
import { buildAssignmentChoices } from '~/features/access/assignment-choices';
import { assignmentValue, parseAssignmentValue } from '~/features/access/roles';
import { UserPage } from '~/features/users/user-page';
import { database } from '~/lib/db.server';
import { requireRole } from '~/lib/session.server';

import type { Route } from './+types/admin.utilisateurs.$id';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Utilisateur – Administration – HoopersClub' }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { actor } = await requireRole(request, 'manager');
  const user = await findUser(database.db, params.id);
  if (!user) throw new Response('Not Found', { status: 404, statusText: 'Not Found' });

  const scopes = await listScopes(database.db);
  const scopeLabel = new Map(scopes.map((scope) => [scope.id, scope.label]));
  const target = {
    userId: user.id,
    assignments: user.assignments.map(({ role, scopeId }) => ({ role, scopeId })),
  };
  const held = new Set(target.assignments.map(assignmentValue));

  // The screen offers what the rules allow, and the mutations check it again.
  const options = buildAssignmentChoices(
    assignableAssignments(
      actor,
      scopes.map((scope) => scope.id),
    ).filter(
      (option) => !held.has(assignmentValue(option)) && canAssign(actor, target, option).allowed,
    ),
    scopeLabel,
  );

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      bio: user.bio ?? '',
      createdAt: user.createdAt,
    },
    assignments: user.assignments.map((assignment) => ({
      id: assignment.id,
      value: assignmentValue(assignment),
      role: assignment.role,
      scope: assignment.scopeId === null ? null : (assignment.scopeLabel ?? 'périmètre supprimé'),
      canRevoke: canRevoke(actor, target, assignment).allowed,
    })),
    options,
    canDelete: canDeleteUser(actor, target).allowed,
    canEditProfile: canEditProfile(actor, target).allowed,
    isSelf: actor.userId === user.id,
  };
}

/** The role and scope of a form field, checked like any other input. */
function readAssignment(value: FormDataEntryValue | null) {
  return assignmentSchema.parse(parseAssignmentValue(value) ?? {});
}

export async function action({ request, params }: Route.ActionArgs) {
  const { actor } = await requireRole(request, 'manager');
  const form = await request.formData();

  try {
    switch (form.get('intent')) {
      case 'assign':
        await assignRole(
          database.db,
          actor.userId,
          params.id,
          readAssignment(form.get('assignment')),
        );
        return { ok: true, message: 'Le rôle a été attribué.' };

      case 'revoke':
        await revokeRole(
          database.db,
          actor.userId,
          params.id,
          readAssignment(form.get('assignment')),
        );
        return { ok: true, message: 'Le rôle a été retiré.' };

      case 'replace': {
        // Keeps a new role over the roles it overlaps: gives it first, so that nothing is lost if
        // it is refused, then takes the others back.
        await assignRole(
          database.db,
          actor.userId,
          params.id,
          readAssignment(form.get('assignment')),
        );
        for (const value of form.getAll('revoke')) {
          await revokeRole(database.db, actor.userId, params.id, readAssignment(value));
        }
        return { ok: true, message: 'Les rôles ont été mis à jour.' };
      }

      case 'save-profile':
        await updateProfile(database.db, actor.userId, params.id, {
          name: form.get('name') ?? '',
          bio: form.get('bio') ?? '',
        });
        return { ok: true, message: 'Les informations ont été enregistrées.' };

      case 'delete': {
        const user = await findUser(database.db, params.id);
        if (!user) throw new AccessError('user_not_found');
        // The confirmation is checked here too: a form can be sent without the dialog.
        if (
          String(form.get('confirmation') ?? '')
            .trim()
            .toLowerCase() !== user.email
        ) {
          return data(
            { ok: false, message: 'L’adresse saisie ne correspond pas à celle du compte.' },
            { status: 400 },
          );
        }
        await deleteUser(database.db, actor.userId, params.id);
        return redirect('/admin/utilisateurs?deleted=1');
      }

      default:
        return data({ ok: false, message: 'Action inconnue.' }, { status: 400 });
    }
  } catch (error) {
    return data({ ok: false, message: actionErrorMessage(error) }, { status: 400 });
  }
}

export default function User({ loaderData, actionData }: Route.ComponentProps) {
  return <UserPage {...loaderData} result={actionData} />;
}
