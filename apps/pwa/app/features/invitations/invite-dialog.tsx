import { Plus } from 'lucide-react';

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
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import type { AssignmentChoice } from '~/features/access/assignment-choices';
import { AssignmentsField } from '~/features/access/assignments-field';

import { useFormDialog } from './use-form-dialog';

/** The route that holds the invitation action. The dialog posts there from any page. */
export const INVITATIONS_ACTION = '/admin/invitations';

/**
 * A button that opens the invitation form in a dialog. It posts to the invitations route without
 * leaving the page, so it can sit on any screen of the administration.
 */
export function InviteDialog({ options }: { options: AssignmentChoice[] }) {
  const { fetcher, open, failure, onOpenChange } = useFormDialog();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="accent">
          <Plus aria-hidden="true" />
          Créer une invitation
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <fetcher.Form method="post" action={INVITATIONS_ACTION} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Nouvelle invitation</DialogTitle>
            <DialogDescription>
              La personne reçoit un lien par email pour créer son compte, avec les rôles choisis.
              Sans rôle, elle est lectrice.
            </DialogDescription>
          </DialogHeader>
          {failure && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="intent" value="create" />
          <div className="grid gap-2">
            <Label htmlFor="invite-email">Adresse email à inviter</Label>
            <Input id="invite-email" name="email" type="email" required />
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm leading-none font-medium">Rôles</legend>
            <AssignmentsField
              choices={options}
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
              Envoyer l’invitation
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}
