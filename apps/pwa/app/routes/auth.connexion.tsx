import { redirect } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { AuthCard } from '~/features/auth/auth-card';
import { LoginForm } from '~/features/auth/login-form';
import { env } from '~/lib/env.server';
import { safeRedirect } from '~/lib/safe-redirect';
import { getUser } from '~/lib/session.server';

import type { Route } from './+types/auth.connexion';

export function meta(_args: Route.MetaArgs) {
  return [{ title: 'Connexion – HoopersClub' }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const redirectTo = safeRedirect(url.searchParams.get('redirectTo'), '/compte');

  if (await getUser(request)) {
    throw redirect(redirectTo);
  }
  return {
    redirectTo,
    googleEnabled: env.GOOGLE_CLIENT_ID !== undefined,
    passwordChanged: url.searchParams.get('reset') === 'ok',
  };
}

export default function Login({ loaderData }: Route.ComponentProps) {
  return (
    <AuthCard title="Connexion" description="Accédez à votre compte HoopersClub.">
      <div className="grid gap-4">
        {loaderData.passwordChanged && (
          <Alert role="status">
            <AlertDescription>
              Votre mot de passe a été modifié. Vous pouvez vous connecter.
            </AlertDescription>
          </Alert>
        )}
        <LoginForm googleEnabled={loaderData.googleEnabled} redirectTo={loaderData.redirectTo} />
      </div>
    </AuthCard>
  );
}
