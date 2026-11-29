import { type FormEvent, useRef, useState } from 'react';
import { useRevalidator } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { authErrorMessage, MIN_PASSWORD_LENGTH } from '~/features/auth/auth-errors';
import { authClient } from '~/lib/auth.client';

/** What a form tells the user after it was sent. */
type Feedback = { ok: boolean; message: string } | null;

function FormFeedback({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return (
    <Alert
      variant={feedback.ok ? 'default' : 'destructive'}
      role={feedback.ok ? 'status' : 'alert'}
    >
      <AlertDescription>{feedback.message}</AlertDescription>
    </Alert>
  );
}

/** Changes the name shown in the administration. */
export function NameForm({ name }: { name: string }) {
  const revalidator = useRevalidator();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const newName = String(new FormData(event.currentTarget).get('name')).trim();
    setPending(true);
    setFeedback(null);

    const { error } = await authClient.updateUser({ name: newName });

    setPending(false);
    if (error) {
      setFeedback({ ok: false, message: authErrorMessage(error) });
      return;
    }
    setFeedback({ ok: true, message: 'Votre nom a été enregistré.' });
    await revalidator.revalidate();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <FormFeedback feedback={feedback} />
      <div className="grid gap-2">
        <Label htmlFor="account-name">Nom</Label>
        <Input
          id="account-name"
          name="name"
          defaultValue={name}
          autoComplete="name"
          required
          maxLength={100}
        />
      </div>
      <Button type="submit" disabled={pending} className="w-fit">
        Enregistrer le nom
      </Button>
    </form>
  );
}

/**
 * Asks to change the email address. Two confirmations follow, by email: one from the current
 * address, then one from the new address. The answer is the same whether or not the new
 * address already has an account.
 */
export function EmailForm({ email }: { email: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    form.current?.reset();
    setFeedback({
      ok: true,
      message: `Si le changement est possible, un email a été envoyé à ${email} : cliquez sur le lien qu’il contient pour approuver le changement. Un second email sera ensuite envoyé à la nouvelle adresse, et l’adresse de votre compte ne changera qu’après cette seconde confirmation.`,
    });
  }

  return (
    <form onSubmit={onSubmit} ref={form} className="grid gap-4">
      <FormFeedback feedback={feedback} />
      <div className="grid gap-2">
        <Label htmlFor="account-email">Nouvelle adresse email</Label>
        <Input id="account-email" name="email" type="email" autoComplete="email" required />
      </div>
      <Button type="submit" disabled={pending} className="w-fit">
        Changer d’adresse
      </Button>
    </form>
  );
}

/** Changes the password. The other sessions are closed, as after a reset. */
export function PasswordForm() {
  const form = useRef<HTMLFormElement>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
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
      <FormFeedback feedback={feedback} />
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
