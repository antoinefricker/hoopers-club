import { MAX_BIO_LENGTH, MAX_NAME_LENGTH } from '@hoopers-club/core/access/schemas';
import { useState } from 'react';
import { Form } from 'react-router';

import { BackButton } from '~/components/back-button';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import { useActionToast } from '~/hooks/use-action-toast';
import { formatDate } from '~/lib/format-date';

import type { AssignmentChoice } from '../access/assignment-choices';
import { AssignmentsField } from '../access/assignments-field';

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
      <div className="flex items-start gap-3">
        <BackButton to="/admin/utilisateurs" />
        <div>
          <h1 className="text-3xl font-bold">{user.name}</h1>
          <p className="text-muted-foreground">
            {user.email} · compte créé le {formatDate(user.createdAt)}
          </p>
        </div>
      </div>

      <section aria-labelledby="profile-title" className="grid gap-4">
        <h2 id="profile-title" className="text-xl font-semibold">
          Informations
        </h2>
        {canEditProfile ? (
          // Keyed on what was saved, so that the fields show it after the save.
          <Form method="post" key={`${user.name}\n${user.bio}`} className="grid gap-3">
            <input type="hidden" name="intent" value="save-profile" />
            <div className="grid gap-2 sm:max-w-sm">
              <Label htmlFor="user-name">Nom affiché</Label>
              <Input
                id="user-name"
                name="name"
                defaultValue={user.name}
                autoComplete="off"
                required
                maxLength={MAX_NAME_LENGTH}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="user-bio">Bio</Label>
              <Textarea
                id="user-bio"
                name="bio"
                defaultValue={user.bio}
                maxLength={MAX_BIO_LENGTH}
                recommendedLength={MAX_BIO_LENGTH}
                showCount
              />
            </div>
            <Button type="submit" className="w-fit">
              Enregistrer
            </Button>
          </Form>
        ) : (
          <p className={user.bio ? 'whitespace-pre-line' : 'text-muted-foreground'}>
            {user.bio || 'Aucune bio.'}
          </p>
        )}
      </section>

      <section aria-labelledby="roles-title" className="grid gap-4">
        <h2 id="roles-title" className="text-xl font-semibold">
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
      </section>

      {canDelete && <DeleteAccount user={user} />}
    </div>
  );
}

function DeleteAccount({ user }: { user: UserPageProps['user'] }) {
  const [confirmation, setConfirmation] = useState('');
  const matches = confirmation.trim().toLowerCase() === user.email.toLowerCase();

  return (
    <section
      aria-labelledby="delete-title"
      className="grid gap-3 rounded-xl border border-destructive/40 p-4"
    >
      <h2 id="delete-title" className="text-xl font-semibold">
        Supprimer le compte
      </h2>
      <p className="text-sm text-muted-foreground">
        Le compte, ses connexions et ses rôles sont supprimés pour toujours. Les contenus qu’il a
        créés sont conservés.
      </p>
      <AlertDialog onOpenChange={() => setConfirmation('')}>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" className="w-fit">
            Supprimer le compte de {user.name}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <Form method="post">
            <input type="hidden" name="intent" value="delete" />
            <AlertDialogHeader>
              <AlertDialogTitle>Supprimer le compte de {user.name} ?</AlertDialogTitle>
              <AlertDialogDescription>
                Cette action est définitive. Pour confirmer, saisissez l’adresse email du compte :{' '}
                <strong>{user.email}</strong>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="mt-4 grid gap-2">
              <Label htmlFor="delete-confirmation">Adresse email du compte</Label>
              <Input
                id="delete-confirmation"
                name="confirmation"
                autoComplete="off"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </div>
            <AlertDialogFooter className="mt-4">
              <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={!matches}>
                Supprimer définitivement
              </Button>
            </AlertDialogFooter>
          </Form>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
