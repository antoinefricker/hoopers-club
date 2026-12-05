import { Link } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { AuthCard } from '~/features/auth/auth-card';
import { authErrorMessage } from '~/features/auth/auth-errors';
import { NewPasswordForm, RequestPasswordResetForm } from '~/features/auth/reset-password-forms';

import type { Route } from './+types/auth.reinitialiser-mot-de-passe';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Mot de passe oublié – HoopersClub' }];
}

// Better Auth sends the user back here with `?token=…`, or with `?error=INVALID_TOKEN`
// when the link is invalid or has expired.
export function loader({ request }: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  return { token: params.get('token'), error: params.get('error') };
}

export default function ResetPassword({ loaderData }: Route.ComponentProps) {
  const { token, error } = loaderData;

  if (error) {
    return (
      <AuthCard title="Lien invalide">
        <div className="grid gap-4">
          <Alert variant="destructive">
            <AlertDescription>{authErrorMessage({ code: error })}</AlertDescription>
          </Alert>
          <Link
            to="/auth/reinitialiser-mot-de-passe"
            className="text-sm underline underline-offset-4"
          >
            Faire une nouvelle demande
          </Link>
        </div>
      </AuthCard>
    );
  }

  if (token) {
    return (
      <AuthCard title="Nouveau mot de passe" description="Choisissez un nouveau mot de passe.">
        <NewPasswordForm token={token} />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Mot de passe oublié"
      description="Saisissez votre adresse email pour recevoir un lien de réinitialisation."
    >
      <RequestPasswordResetForm />
    </AuthCard>
  );
}
