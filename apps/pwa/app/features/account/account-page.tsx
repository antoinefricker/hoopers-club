import { Form, Link } from 'react-router';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { type ActionResult, useActionToast } from '~/hooks/use-action-toast';
import { useFlashToast } from '~/hooks/use-flash-toast';

import { EmailForm, NameForm, PasswordForm } from './account-forms';
import { DeleteAccountCallout } from './delete-account-callout';

type AccountPageProps = {
  user: { name: string; email: string };
  /** What the user wrote about themselves, empty when nothing. */
  bio: string;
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
  bio,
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
      <h1 className="text-3xl font-bold">Mon compte</h1>

      <Callout aria-labelledby="account-info-title" className="grid gap-6 p-4">
        <div>
          <h2 id="account-info-title" className="text-base font-medium">
            Mes informations
          </h2>
        </div>
        <NameForm name={user.name} bio={bio}>
          {roles.length > 0 && (
            <div className="order-last grid gap-2 lg:order-none lg:col-span-12 lg:row-start-3">
              <h3 className="text-sm font-medium">Vos rôles</h3>
              <div className="flex flex-wrap items-center gap-2">
                {roles.map((role) => (
                  <Badge key={role} variant="secondary">
                    {role}
                  </Badge>
                ))}
              </div>
              {!embedded && (
                <p className="text-sm">
                  <Link to="/admin" className="underline underline-offset-4">
                    Aller à l’administration
                  </Link>
                </p>
              )}
            </div>
          )}
          <div className="lg:col-span-6 lg:col-start-7 lg:row-start-1">
            <EmailForm email={user.email} />
          </div>
        </NameForm>
      </Callout>

      <Callout title="Changement de mot de passe" defaultOpen={false} className="p-4">
        <p className="mb-4 text-sm text-muted-foreground">
          Changer de mot de passe ferme vos autres connexions.
        </p>
        <PasswordForm />
      </Callout>

      <DeleteAccountCallout
        email={user.email}
        title="Supprimer mon compte"
        description="Votre compte, vos connexions et vos rôles sont supprimés pour toujours. Les contenus que vous avez créés sont conservés."
        buttonLabel="Supprimer mon compte"
        dialogTitle="Supprimer votre compte ?"
        confirmationHint="l’adresse email de votre compte"
        blockedReason={
          canDelete
            ? undefined
            : 'Vous êtes l’unique administrateur : donnez ce rôle à une autre personne avant de supprimer votre compte.'
        }
      />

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
