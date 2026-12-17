import { MAX_BIO_LENGTH, MAX_NAME_LENGTH } from '@hoopers-club/core/access/schemas';
import { Form } from 'react-router';

import { BackButton } from '~/components/back-button';
import { HelpDialog } from '~/components/help-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import { useActionToast } from '~/hooks/use-action-toast';
import { formatDate } from '~/lib/format-date';

import type { AssignmentChoice } from '../access/assignment-choices';
import { AssignmentsField } from '../access/assignments-field';
import { DeleteAccountCallout } from '../account/delete-account-callout';

/** What an action answers: a message to show, as a success or as an error. */
export type UserActionData = { ok: boolean; message: string } | undefined;

export type UserPageProps = {
  user: { id: string; name: string; email: string; bio: string; createdAt: Date | string };
  /** The roles of the user, with whether the signed-in user may take each one back. */
  assignments: { id: string; value: string; label: string; canRevoke: boolean }[];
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
        <h2 id="profile-title" className="text-base font-medium">
          Informations
        </h2>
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
            <Button type="submit" className="w-fit lg:col-span-12">
              Enregistrer
            </Button>
          )}
        </Form>
      </Callout>

      <Callout aria-labelledby="roles-title" className="grid gap-4 p-4">
        <h2 id="roles-title" className="text-base font-medium">
          Rôles
        </h2>
        <p className="text-sm text-muted-foreground">
          Tous les comptes ont le rôle de base « Lecteur ».{' '}
          {isSelf && 'Vous ne pouvez pas modifier vos propres rôles.'}
        </p>

        {assignments.length === 0 ? (
          <p>Aucun rôle supplémentaire.</p>
        ) : (
          <ul className="grid gap-2">
            {assignments.map((assignment) => (
              <li key={assignment.id} className="flex items-center gap-3">
                <Badge variant="secondary">{assignment.label}</Badge>
                {assignment.canRevoke && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="revoke" />
                    <input type="hidden" name="assignment" value={assignment.value} />
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      aria-label={`Retirer le rôle ${assignment.label}`}
                    >
                      Retirer
                    </Button>
                  </Form>
                )}
              </li>
            ))}
          </ul>
        )}

        {options.length > 0 ? (
          <Form method="post" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="intent" value="assign" />
            <fieldset className="grid gap-2">
              <legend className="text-sm leading-none font-medium">Attribuer un rôle</legend>
              <AssignmentsField choices={options} single />
            </fieldset>
            <Button type="submit">Attribuer</Button>
          </Form>
        ) : (
          !isSelf && (
            <p className="text-sm text-muted-foreground">
              Vous ne pouvez attribuer aucun rôle supplémentaire à cet utilisateur.
            </p>
          )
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
