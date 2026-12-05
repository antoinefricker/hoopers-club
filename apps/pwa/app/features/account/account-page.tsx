import { Form, Link } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';

import { EmailForm, NameForm, PasswordForm } from './account-forms';

type AccountPageProps = {
  user: { name: string; email: string };
  /** The roles of the user as a person reads them, without the base role. */
  roles: string[];
  /** The user just followed a confirmation link of an email change. */
  emailConfirmed: boolean;
  /** Shown inside the administration, which brings its own frame, link and sign-out button. */
  embedded?: boolean;
};

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function AccountPage({ user, roles, emailConfirmed, embedded = false }: AccountPageProps) {
  const Frame = embedded ? 'div' : 'main';
  return (
    <Frame
      className={
        embedded ? 'grid max-w-2xl gap-6' : 'container mx-auto grid max-w-2xl gap-6 p-4 pt-12'
      }
    >
      <div>
        <h1 className="text-3xl font-bold">Mon compte</h1>
        <p className="mt-2">
          Connecté en tant que <strong>{user.email}</strong>.
        </p>
      </div>

      {emailConfirmed && (
        <Alert role="status">
          <AlertDescription>
            Votre confirmation a été prise en compte. Si le changement d’adresse n’est pas encore
            terminé, un email a été envoyé à la nouvelle adresse.
          </AlertDescription>
        </Alert>
      )}

      <Section
        title="Vos rôles"
        description="Les rôles sont attribués par les responsables du club."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">Utilisateur</Badge>
          {roles.map((role) => (
            <Badge key={role} variant="secondary">
              {role}
            </Badge>
          ))}
        </div>
        {roles.length > 0 && !embedded && (
          <p className="mt-4">
            <Link to="/admin" className="underline underline-offset-4">
              Aller à l’administration
            </Link>
          </p>
        )}
      </Section>

      <Section title="Votre nom">
        <NameForm name={user.name} />
      </Section>

      <Section
        title="Adresse email"
        description="Le changement demande deux confirmations par email, pour protéger votre compte."
      >
        <EmailForm email={user.email} />
      </Section>

      <Section
        title="Mot de passe"
        description="Changer de mot de passe ferme vos autres connexions."
      >
        <PasswordForm />
      </Section>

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
