import { Form, Link } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { AuthCard } from '~/features/auth/auth-card';
import { MIN_PASSWORD_LENGTH } from '~/features/auth/auth-errors';

export type AcceptInvitationProps = {
  invitation: {
    email: string;
    inviterName: string | null;
    /** The roles it gives as a person reads them. Empty for a plain account. */
    roleLabels: string[];
  };
  /** An error to show above the form. */
  message?: string;
};

/** Shown for a link that is unknown, expired, used or revoked: the same page for all of them. */
export function InvalidInvitation() {
  return (
    <AuthCard title="Lien d’invitation invalide">
      <div className="grid gap-4">
        <Alert variant="destructive">
          <AlertDescription>
            Ce lien n’est plus valable : il a peut-être expiré ou déjà servi. Demandez une nouvelle
            invitation à la personne qui vous l’a envoyée.
          </AlertDescription>
        </Alert>
        <Link to="/auth/connexion" className="text-sm underline underline-offset-4">
          Aller à la connexion
        </Link>
      </div>
    </AuthCard>
  );
}

/** The page of an invitation: the invitee chooses a name and a password. */
export function AcceptInvitation({ invitation, message }: AcceptInvitationProps) {
  return (
    <AuthCard
      title="Créer votre compte"
      description={`${invitation.inviterName ?? 'Un responsable du club'} vous invite à rejoindre HoopersClub.`}
    >
      <Form method="post" className="grid gap-4">
        {message && (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-2">
          <Label htmlFor="invitation-email">Adresse email</Label>
          <Input id="invitation-email" value={invitation.email} readOnly autoComplete="username" />
        </div>
        {invitation.roleLabels.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {invitation.roleLabels.length > 1 ? 'Rôles prévus' : 'Rôle prévu'} :{' '}
            {invitation.roleLabels.join(', ')}.
          </p>
        )}
        <div className="grid gap-2">
          <Label htmlFor="invitation-name">Votre nom</Label>
          <Input id="invitation-name" name="name" autoComplete="name" required maxLength={100} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="invitation-password">Mot de passe</Label>
          <Input
            id="invitation-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            required
          />
          <p className="text-sm text-muted-foreground">{MIN_PASSWORD_LENGTH} caractères minimum.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="invitation-confirmation">Confirmer le mot de passe</Label>
          <Input
            id="invitation-confirmation"
            name="confirmation"
            type="password"
            autoComplete="new-password"
            required
          />
        </div>
        <Button type="submit">Créer mon compte</Button>
      </Form>
    </AuthCard>
  );
}
