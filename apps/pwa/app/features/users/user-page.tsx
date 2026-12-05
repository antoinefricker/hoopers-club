import { useState } from 'react';
import { Form, Link } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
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
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';
import { formatDate } from '~/lib/format-date';

/** What an action answers: a message to show, as a success or as an error. */
export type UserActionData = { ok: boolean; message: string } | undefined;

export type UserPageProps = {
  user: { id: string; name: string; email: string; createdAt: Date | string };
  /** The roles of the user, with whether the signed-in user may take each one back. */
  assignments: { id: string; value: string; label: string; canRevoke: boolean }[];
  /** The roles the signed-in user may give to this user. */
  options: { value: string; label: string }[];
  canDelete: boolean;
  isSelf: boolean;
  result: UserActionData;
};

export function UserPage({ user, assignments, options, canDelete, isSelf, result }: UserPageProps) {
  return (
    <div className="grid max-w-3xl gap-8">
      <div>
        <p>
          <Link to="/admin/utilisateurs" className="text-sm underline underline-offset-4">
            ← Tous les utilisateurs
          </Link>
        </p>
        <h1 className="mt-2 text-3xl font-bold">{user.name}</h1>
        <p className="text-muted-foreground">
          {user.email} · compte créé le {formatDate(user.createdAt)}
        </p>
      </div>

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="roles-title" className="grid gap-4">
        <h2 id="roles-title" className="text-xl font-semibold">
          Rôles
        </h2>
        <p className="text-sm text-muted-foreground">
          Tous les comptes ont le rôle de base « Utilisateur ».{' '}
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
            <div className="grid gap-2">
              <Label htmlFor="assign-role">Attribuer un rôle</Label>
              <NativeSelect id="assign-role" name="assignment" required defaultValue="">
                <NativeSelectOption value="" disabled>
                  Choisir un rôle…
                </NativeSelectOption>
                {options.map((option) => (
                  <NativeSelectOption key={option.value} value={option.value}>
                    {option.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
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
