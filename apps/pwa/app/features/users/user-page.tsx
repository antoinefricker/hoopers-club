import { MAX_BIO_LENGTH, MAX_NAME_LENGTH } from '@hoopers-club/core/access/schemas';
import type { Role } from '@hoopers-club/core/access/types';
import { Form, useSubmit } from 'react-router';

import { BackButton } from '~/components/back-button';
import { HelpDialog } from '~/components/help-dialog';
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import { useActionToast } from '~/hooks/use-action-toast';
import { formatDate } from '~/lib/format-date';

import type { AssignmentChoice } from '../access/assignment-choices';
import { AssignmentsEditor } from '../access/assignments-editor';
import { DeleteAccountCallout } from '../account/delete-account-callout';

/** What an action answers: a message to show, as a success or as an error. */
export type UserActionData = { ok: boolean; message: string } | undefined;

export type UserPageProps = {
  user: { id: string; name: string; email: string; bio: string; createdAt: Date | string };
  /**
   * The roles of the user: the `role:scope` value, the role and the label of its scope (null when
   * global), and whether the signed-in user may take it back.
   */
  assignments: {
    id: string;
    value: string;
    role: Role;
    scope: string | null;
    canRevoke: boolean;
  }[];
  /** The roles, and the scopes of each, the signed-in user may give to this user. */
  options: AssignmentChoice[];
  canDelete: boolean;
  /** Whether the signed-in user may write the bio of this user. */
  canEditProfile: boolean;
  isSelf: boolean;
  result: UserActionData;
};

export function UserPage({
  user,
  assignments,
  options,
  canDelete,
  canEditProfile,
  isSelf,
  result,
}: UserPageProps) {
  useActionToast(result);
  const submit = useSubmit();
  return (
    <div className="grid gap-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <BackButton to="/admin/utilisateurs" />
          <h1 className="text-3xl font-bold">{user.name}</h1>
        </div>
        <HelpDialog label="Aide sur la fiche utilisateur" title="La fiche utilisateur">
          Le nom affiché et la bio peuvent être modifiés ici par les gestionnaires et les
          administrateurs, pour des raisons de modération : par exemple pour retirer un texte
          inapproprié. L’adresse email et la date de création ne se modifient pas.
        </HelpDialog>
      </div>

      <Callout aria-labelledby="profile-title" className="grid gap-4 p-4">
        <h2 id="profile-title">Informations</h2>
        {/* One field per row, then on a 12-column grid from `lg`. Keyed on what was saved, so that
            the fields show it after the save. */}
        <Form
          method="post"
          key={`${user.name}\n${user.bio}`}
          className="grid gap-4 lg:grid-cols-12 lg:items-start"
        >
          {canEditProfile && <input type="hidden" name="intent" value="save-profile" />}
          <div className="grid gap-2 lg:col-span-3">
            <Label htmlFor="user-created-at">Date de création</Label>
            <Input id="user-created-at" value={formatDate(user.createdAt)} disabled readOnly />
          </div>
          <div className="grid gap-2 lg:col-span-6 lg:col-start-1">
            <Label htmlFor="user-name">Nom affiché</Label>
            <Input
              id="user-name"
              name="name"
              defaultValue={user.name}
              autoComplete="off"
              required
              maxLength={MAX_NAME_LENGTH}
              readOnly={!canEditProfile}
            />
          </div>
          <div className="grid gap-2 lg:col-span-6">
            <Label htmlFor="user-email">Email</Label>
            <Input id="user-email" type="email" value={user.email} disabled readOnly />
          </div>
          <div className="grid gap-2 lg:col-span-12">
            <Label htmlFor="user-bio">Bio</Label>
            <Textarea
              id="user-bio"
              name="bio"
              defaultValue={user.bio}
              maxLength={MAX_BIO_LENGTH}
              recommendedLength={MAX_BIO_LENGTH}
              showCount
              readOnly={!canEditProfile}
            />
          </div>
          {canEditProfile && (
            <Button
              type="submit"
              variant="accent"
              className="w-fit justify-self-end lg:col-span-12"
            >
              Enregistrer
            </Button>
          )}
        </Form>
      </Callout>

      <Callout aria-labelledby="roles-title" className="grid gap-4 p-4">
        <h2 id="roles-title">Rôles</h2>
        <AssignmentsEditor
          choices={options}
          items={assignments.map(({ value, role, scope, canRevoke }) => ({
            value,
            role,
            scope,
            removable: canRevoke,
          }))}
          onAdd={(assignment) => submit({ intent: 'assign', assignment }, { method: 'post' })}
          onRemove={(assignment) => submit({ intent: 'revoke', assignment }, { method: 'post' })}
          onReplace={(assignment, removed) => {
            // One request, so that the new role is not lost when the old ones are taken back.
            const form = new FormData();
            form.set('intent', 'replace');
            form.set('assignment', assignment);
            removed.forEach((value) => form.append('revoke', value));
            submit(form, { method: 'post' });
          }}
          emptyMessage="Aucun rôle attribué : ce compte est lecteur au minimum."
        />

        {isSelf && (
          <p className="text-sm text-muted-foreground">
            Vous ne pouvez pas modifier vos propres rôles.
          </p>
        )}

        {options.length === 0 && !isSelf && (
          <p className="text-sm text-muted-foreground">
            Vous ne pouvez attribuer aucun rôle supplémentaire à cet utilisateur.
          </p>
        )}
      </Callout>

      {canDelete && (
        <DeleteAccountCallout
          email={user.email}
          title="Supprimer le compte"
          description="Le compte, ses connexions et ses rôles sont supprimés pour toujours. Les contenus qu’il a créés sont conservés."
          buttonLabel={`Supprimer le compte de ${user.name}`}
          dialogTitle={`Supprimer le compte de ${user.name} ?`}
          confirmationHint="l’adresse email du compte"
        />
      )}
    </div>
  );
}
