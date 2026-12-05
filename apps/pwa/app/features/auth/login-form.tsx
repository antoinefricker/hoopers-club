import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { authClient } from '~/lib/auth.client';
import { safeRedirect } from '~/lib/safe-redirect';

import { authErrorMessage } from './auth-errors';

type LoginFormProps = {
  /** Whether the Google client is configured. */
  googleEnabled: boolean;
  /** The page to return to after signing in. It is checked before use. */
  redirectTo?: string | null;
};

/** The three ways to sign in: password, one-time password by email, and Google. */
export function LoginForm({ googleEnabled, redirectTo }: LoginFormProps) {
  const target = safeRedirect(redirectTo, '/compte');

  return (
    <div className="grid gap-6">
      <Tabs defaultValue="password">
        <TabsList className="w-full">
          <TabsTrigger value="password">Mot de passe</TabsTrigger>
          <TabsTrigger value="code">Code par email</TabsTrigger>
        </TabsList>
        <TabsContent value="password" className="pt-4">
          <PasswordForm target={target} />
        </TabsContent>
        <TabsContent value="code" className="pt-4">
          <CodeForm target={target} />
        </TabsContent>
      </Tabs>

      {googleEnabled && <GoogleButton target={target} />}
    </div>
  );
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function PasswordForm({ target }: { target: string }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);

    const { error } = await authClient.signIn.email({
      email: String(form.get('email')),
      password: String(form.get('password')),
    });

    if (error) {
      setError(authErrorMessage(error));
      setPending(false);
      return;
    }
    await navigate(target);
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <FormError message={error} />
      <div className="grid gap-2">
        <Label htmlFor="password-email">Adresse email</Label>
        <Input
          id="password-email"
          name="email"
          type="email"
          autoComplete="username"
          required
          aria-invalid={error ? true : undefined}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password-password">Mot de passe</Label>
        <Input
          id="password-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={error ? true : undefined}
        />
      </div>
      <Button type="submit" disabled={pending}>
        Se connecter
      </Button>
      <Link to="/auth/reinitialiser-mot-de-passe" className="text-sm underline underline-offset-4">
        Mot de passe oublié ?
      </Link>
    </form>
  );
}

function CodeForm({ target }: { target: string }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = String(new FormData(event.currentTarget).get('email'));
    setPending(true);
    setError(null);

    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: address,
      type: 'sign-in',
    });

    setPending(false);
    // The answer is the same for every address, so it never reveals which ones have an account.
    if (error) {
      setError(authErrorMessage(error));
      return;
    }
    setEmail(address);
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email) return;
    const otp = String(new FormData(event.currentTarget).get('otp')).trim();
    setPending(true);
    setError(null);

    const { error } = await authClient.signIn.emailOtp({ email, otp });

    if (error) {
      setError(authErrorMessage(error));
      setPending(false);
      return;
    }
    await navigate(target);
  }

  if (email === null) {
    return (
      <form onSubmit={requestCode} className="grid gap-4">
        <FormError message={error} />
        <div className="grid gap-2">
          <Label htmlFor="code-email">Adresse email</Label>
          <Input id="code-email" name="email" type="email" autoComplete="username" required />
        </div>
        <Button type="submit" disabled={pending}>
          Recevoir un code
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={verifyCode} className="grid gap-4">
      <Alert role="status">
        <AlertDescription>
          Si l’adresse {email} correspond à un compte, un code à 6 chiffres vient d’être envoyé.
        </AlertDescription>
      </Alert>
      <FormError message={error} />
      <div className="grid gap-2">
        <Label htmlFor="code-otp">Code reçu par email</Label>
        <Input
          id="code-otp"
          name="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          aria-invalid={error ? true : undefined}
        />
      </div>
      <Button type="submit" disabled={pending}>
        Se connecter
      </Button>
      <Button
        type="button"
        variant="link"
        onClick={() => {
          setEmail(null);
          setError(null);
        }}
      >
        Utiliser une autre adresse ou demander un nouveau code
      </Button>
    </form>
  );
}

function GoogleButton({ target }: { target: string }) {
  const [error, setError] = useState<string | null>(null);

  async function signInWithGoogle() {
    setError(null);
    const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: target });
    if (error) setError(authErrorMessage(error));
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        ou
        <span className="h-px flex-1 bg-border" />
      </div>
      <FormError message={error} />
      <Button type="button" variant="outline" onClick={signInWithGoogle}>
        Continuer avec Google
      </Button>
    </div>
  );
}
