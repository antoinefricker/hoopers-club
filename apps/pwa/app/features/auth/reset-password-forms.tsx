import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { authClient } from '~/lib/auth.client';

import { authErrorMessage, MIN_PASSWORD_LENGTH } from './auth-errors';

/** Asks for an email address and sends the reset link. */
export function RequestPasswordResetForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email'));
    setPending(true);
    setError(null);

    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: '/auth/reinitialiser-mot-de-passe',
    });

    setPending(false);
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <div className="grid gap-4">
        <Alert role="status">
          <AlertDescription>
            Si cette adresse correspond à un compte, un email vient de lui être envoyé avec un lien
            pour choisir un nouveau mot de passe.
          </AlertDescription>
        </Alert>
        <Link to="/auth/connexion" className="text-sm underline underline-offset-4">
          Retour à la connexion
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-2">
        <Label htmlFor="reset-email">Adresse email</Label>
        <Input id="reset-email" name="email" type="email" autoComplete="username" required />
      </div>
      <Button type="submit" disabled={pending}>
        Envoyer le lien
      </Button>
      <Link to="/auth/connexion" className="text-sm underline underline-offset-4">
        Retour à la connexion
      </Link>
    </form>
  );
}

/** Chooses a new password with the token from the emailed link. */
export function NewPasswordForm({ token }: { token: string }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get('password'));

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`);
      return;
    }
    if (newPassword !== String(form.get('confirmation'))) {
      setError('Les deux mots de passe ne sont pas identiques.');
      return;
    }

    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token });

    if (error) {
      setError(authErrorMessage(error));
      setPending(false);
      return;
    }
    await navigate('/auth/connexion?reset=ok');
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-2">
        <Label htmlFor="new-password">Nouveau mot de passe</Label>
        <Input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          required
        />
        <p className="text-sm text-muted-foreground">{MIN_PASSWORD_LENGTH} caractères minimum.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="new-password-confirmation">Confirmer le mot de passe</Label>
        <Input
          id="new-password-confirmation"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
        />
      </div>
      <Button type="submit" variant="accent" disabled={pending}>
        Enregistrer le mot de passe
      </Button>
    </form>
  );
}
