import { Form, Link } from 'react-router';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { type ActionResult, useActionToast } from '~/hooks/use-action-toast';
import { useFlashToast } from '~/hooks/use-flash-toast';

import { DeleteAccount, EmailForm, NameForm, PasswordForm } from './account-forms';

type AccountPageProps = {
  user: { name: string; email: string };
  /** The roles of the user as a person reads them, without the base role. */
  roles: string[];
  /** The user just followed a confirmation link of an email change. */
  emailConfirmed: boolean;
  /** Whether the account may be deleted: the last admin cannot leave. */
  canDelete: boolean;
  /** What the last submit of the page answered (a refused deletion). */
  result?: ActionResult | null;
  /** Shown inside the administration, which brings its own frame, link and sign-out button. */
  embedded?: boolean;
};

export function AccountPage({
  user,
  roles,
  emailConfirmed,
  canDelete,
  result,
  embedded = false,
}: AccountPageProps) {
  useActionToast(result);
  useFlashToast(
    emailConfirmed
      ? 'Votre confirmation a été prise en compte. Si le changement d’adresse n’est pas encore terminé, un email a été envoyé à la nouvelle adresse.'
      : null,
    'email',
  );
  const Frame = embedded ? 'div' : 'main';
  return (
    <Frame className={embedded ? 'grid gap-6' : 'container mx-auto grid max-w-2xl gap-6 p-4 pt-12'}>
      <div>
        <h1 className="text-3xl font-bold">Mon compte</h1>
        <p className="mt-2">
          Connecté en tant que <strong>{user.email}</strong>.
        </p>
      </div>

      <Callout aria-labelledby="account-info-title" className="grid gap-6 p-4">
        <div>
          <h2 id="account-info-title" className="text-base font-medium">
            Mes informations
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Le changement d’adresse demande deux confirmations par email, pour protéger votre
            compte.
          </p>
        </div>
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Vos rôles</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Lecteur</Badge>
            {roles.map((role) => (
              <Badge key={role} variant="secondary">
                {role}
              </Badge>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Les rôles sont attribués par les responsables du club.
          </p>
          {roles.length > 0 && !embedded && (
            <p className="text-sm">
              <Link to="/admin" className="underline underline-offset-4">
                Aller à l’administration
              </Link>
            </p>
          )}
        </div>
        <NameForm name={user.name} />
        <EmailForm email={user.email} />
      </Callout>

      <Callout title="Changement de mot de passe" defaultOpen={false} className="p-4">
        <p className="mb-4 text-sm text-muted-foreground">
          Changer de mot de passe ferme vos autres connexions.
        </p>
        <PasswordForm />
      </Callout>

      <DeleteAccount email={user.email} canDelete={canDelete} />

      {!embedded && (
        <Form method="post" action="/auth/deconnexion">
          <Button type="submit" variant="outline">
            Se déconnecter
          </Button>
        </Form>
      )}
    </Frame>
  );
}
