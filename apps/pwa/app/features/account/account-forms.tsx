import { MAX_BIO_LENGTH } from '@hoopers-club/core/access/schemas';
import { type FormEvent, useRef, useState } from 'react';
import { Form, useFetcher, useRevalidator } from 'react-router';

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
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Textarea } from '~/components/ui/textarea';
import { authErrorMessage, MIN_PASSWORD_LENGTH } from '~/features/auth/auth-errors';
import { type ActionResult, useActionToast } from '~/hooks/use-action-toast';
import { authClient } from '~/lib/auth.client';

/** What a form tells the user after it was sent, shown in a toast. */
type Feedback = ActionResult | null;

/**
 * Changes the name shown in the administration, and the bio when `bio` is given (the bio is saved
 * by the route, which answers in `fetcher.data`). The `children` sit between the fields and the
 * save button, so that the button closes the block that holds them.
 */
export function NameForm({
  name,
  bio,
  children,
}: {
  name: string;
  bio?: string;
  children?: React.ReactNode;
}) {
  const revalidator = useRevalidator();
  const bioFetcher = useFetcher<ActionResult>();
  useActionToast(bioFetcher.data);
  const [feedback, setFeedback] = useState<Feedback>(null);
  useActionToast(feedback);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const newName = String(data.get('name')).trim();
    const newBio = String(data.get('bio') ?? '').trim();
    setPending(true);
    setFeedback(null);

    const { error } = await authClient.updateUser({ name: newName });

    setPending(false);
    if (error) {
      setFeedback({ ok: false, message: authErrorMessage(error) });
      return;
    }
    setFeedback({ ok: true, message: 'Votre nom a été enregistré.' });
    if (bio !== undefined && newBio !== bio.trim()) {
      await bioFetcher.submit({ intent: 'save-bio', bio: newBio }, { method: 'post' });
    }
    await revalidator.revalidate();
  }

  return (
    // One field per row, then on a 12-column grid from `lg`: the name takes 6 columns of the first
    // row. The `children` place themselves on that grid.
    <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-12">
      <div className="grid gap-2 lg:col-span-6 lg:row-start-1">
        <Label htmlFor="account-name">Nom affiché</Label>
        <Input
          id="account-name"
          name="name"
          defaultValue={name}
          autoComplete="name"
          required
          maxLength={100}
        />
      </div>
      {children}
      {bio !== undefined && (
        <div className="grid gap-2 lg:col-span-12 lg:row-start-2">
          <Label htmlFor="account-bio">Bio</Label>
          <Textarea
            id="account-bio"
            name="bio"
            defaultValue={bio}
            maxLength={MAX_BIO_LENGTH}
            recommendedLength={MAX_BIO_LENGTH}
            showCount
          />
        </div>
      )}
      <Button
        type="submit"
        disabled={pending}
        className="order-last w-fit lg:order-none lg:col-span-12"
      >
        Enregistrer
      </Button>
    </form>
  );
}

/**
 * Shows the current address and, after it, the button that opens the change of address in a
 * dialog. Two confirmations follow, by email: one from the current address, then one from the new
 * address. The answer is the same whether or not the new address already has an account.
 *
 * What the request answers is told in the dialog: the page behind cannot be read while it is open.
 */
export function EmailForm({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [pending, setPending] = useState(false);

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setFeedback(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The dialog is rendered inside the name form: its submit must not reach that form.
    event.stopPropagation();
    const newEmail = String(new FormData(event.currentTarget).get('email')).trim().toLowerCase();

    if (newEmail === email.toLowerCase()) {
      setFeedback({ ok: false, message: 'Cette adresse est déjà celle de votre compte.' });
      return;
    }

    setPending(true);
    setFeedback(null);
    const { error } = await authClient.changeEmail({
      newEmail,
      callbackURL: '/compte?email=confirm',
    });
    setPending(false);

    if (error) {
      setFeedback({ ok: false, message: authErrorMessage(error) });
      return;
    }
    setFeedback({
      ok: true,
      message: `Si le changement est possible, un email a été envoyé à ${email} : cliquez sur le lien qu’il contient pour approuver le changement. Un second email sera ensuite envoyé à la nouvelle adresse, et l’adresse de votre compte ne changera qu’après cette seconde confirmation.`,
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-end">
      <div className="grid gap-2">
        <Label htmlFor="account-current-email">Email</Label>
        <Input id="account-current-email" type="email" value={email} disabled readOnly />
      </div>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" className="w-fit">
            Changer d’adresse
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Changer d’adresse email</DialogTitle>
            <DialogDescription>
              Le changement demande deux confirmations par email, pour protéger votre compte.
            </DialogDescription>
          </DialogHeader>
          {feedback?.ok ? (
            <>
              <Alert variant="success">
                <AlertDescription>{feedback.message}</AlertDescription>
              </Alert>
              <DialogFooter>
                <Button type="button" onClick={() => onOpenChange(false)}>
                  Fermer
                </Button>
              </DialogFooter>
            </>
          ) : (
            <form onSubmit={onSubmit} className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="account-email">Nouvelle adresse email</Label>
                <Input id="account-email" name="email" type="email" autoComplete="email" required />
              </div>
              {feedback && (
                <Alert variant="destructive">
                  <AlertDescription>{feedback.message}</AlertDescription>
                </Alert>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={pending}>
                  Envoyer la demande
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Changes the password. The other sessions are closed, as after a reset. */
export function PasswordForm() {
  const form = useRef<HTMLFormElement>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  useActionToast(feedback);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get('current'));
    const newPassword = String(data.get('password'));

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setFeedback({
        ok: false,
        message: `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`,
      });
      return;
    }
    if (newPassword !== String(data.get('confirmation'))) {
      setFeedback({ ok: false, message: 'Les deux mots de passe ne sont pas identiques.' });
      return;
    }

    setPending(true);
    setFeedback(null);
    const { error } = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    setPending(false);

    if (error) {
      setFeedback({ ok: false, message: authErrorMessage(error) });
      return;
    }
    form.current?.reset();
    setFeedback({
      ok: true,
      message: 'Votre mot de passe a été modifié. Vos autres connexions ont été fermées.',
    });
  }

  return (
    <form onSubmit={onSubmit} ref={form} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="account-current-password">Mot de passe actuel</Label>
        <Input
          id="account-current-password"
          name="current"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="account-new-password">Nouveau mot de passe</Label>
        <Input
          id="account-new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
        />
        <p className="text-sm text-muted-foreground">{MIN_PASSWORD_LENGTH} caractères minimum.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="account-password-confirmation">Confirmer le nouveau mot de passe</Label>
        <Input
          id="account-password-confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
        />
      </div>
      <Button type="submit" disabled={pending} className="w-fit">
        Changer de mot de passe
      </Button>
    </form>
  );
}

/**
 * Deletes the account of the signed-in user. The person types their address to confirm; the
 * route checks it again. The last admin sees the button disabled, with the reason.
 */
export function DeleteAccount({ email, canDelete }: { email: string; canDelete: boolean }) {
  const [confirmation, setConfirmation] = useState('');
  const matches = confirmation.trim().toLowerCase() === email.toLowerCase();

  return (
    <Callout variant="error" title="Supprimer mon compte" defaultOpen={false} className="p-4">
      <div className="grid gap-3">
        <p className="text-sm">
          Votre compte, vos connexions et vos rôles sont supprimés pour toujours. Les contenus que
          vous avez créés sont conservés.
        </p>
        {canDelete ? (
          <AlertDialog onOpenChange={() => setConfirmation('')}>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" className="w-fit">
                Supprimer mon compte
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <Form method="post">
                <input type="hidden" name="intent" value="delete" />
                <AlertDialogHeader>
                  <AlertDialogTitle>Supprimer votre compte ?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Cette action est définitive. Pour confirmer, saisissez l’adresse email de votre
                    compte : <strong>{email}</strong>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="mt-4 grid gap-2">
                  <Label htmlFor="account-delete-confirmation">Adresse email du compte</Label>
                  <Input
                    id="account-delete-confirmation"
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
        ) : (
          <p className="text-sm font-medium">
            Vous êtes l’unique administrateur : donnez ce rôle à une autre personne avant de
            supprimer votre compte.
          </p>
        )}
      </div>
    </Callout>
  );
}
