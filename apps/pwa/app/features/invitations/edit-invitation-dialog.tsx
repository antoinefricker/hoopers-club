import { Pencil } from 'lucide-react';

import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import type { AssignmentChoice } from '~/features/access/assignment-choices';
import type { AssignmentItem } from '~/features/access/assignments-editor';
import { AssignmentsField } from '~/features/access/assignments-field';

import { INVITATIONS_ACTION } from './invite-dialog';
import { useFormDialog } from './use-form-dialog';

type EditInvitationDialogProps = {
  invitation: {
    id: string;
    email: string;
    /** What it gives now, as the role badges show it. */
    assignments: AssignmentItem[];
  };
  /** What the signed-in user may give. */
  choices: AssignmentChoice[];
};

/** Changes the roles a pending invitation gives. The link and the expiry stay the same. */
export function EditInvitationDialog({ invitation, choices }: EditInvitationDialogProps) {
  const { fetcher, open, failure, onOpenChange } = useFormDialog();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          title="Modifier les rôles"
          aria-label={`Modifier les rôles de l’invitation à ${invitation.email}`}
        >
          <Pencil aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <fetcher.Form method="post" action={INVITATIONS_ACTION} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Rôles de l’invitation à {invitation.email}</DialogTitle>
            <DialogDescription>
              Le lien et la date d’expiration ne changent pas, et aucun email n’est envoyé : l’email
              déjà reçu peut indiquer d’anciens rôles. Sans rôle, la personne est lectrice.
            </DialogDescription>
          </DialogHeader>
          {failure && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="intent" value="update" />
          <input type="hidden" name="id" value={invitation.id} />
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm leading-none font-medium">Rôles</legend>
            <AssignmentsField
              choices={choices}
              defaultItems={invitation.assignments}
              emptyMessage="Aucun rôle attribué : ce compte sera lecteur au minimum."
            />
          </fieldset>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Annuler
              </Button>
            </DialogClose>
            <Button type="submit" variant="accent" disabled={fetcher.state !== 'idle'}>
              Enregistrer les rôles
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
