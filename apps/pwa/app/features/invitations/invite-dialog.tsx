import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useFetcher } from 'react-router';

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
import { NativeSelect, NativeSelectOption } from '~/components/ui/native-select';
import { type ActionResult, useActionToast } from '~/hooks/use-action-toast';

import type { InvitationOption } from './invitation-options';

/** The route that holds the invitation action. The dialog posts there from any page. */
export const INVITATIONS_ACTION = '/admin/invitations';

/**
 * A button that opens the invitation form in a dialog. It posts to the invitations route without
 * leaving the page, so it can sit on any screen of the administration.
 */
export function InviteDialog({ options }: { options: InvitationOption[] }) {
  const fetcher = useFetcher<ActionResult>();
  const [open, setOpen] = useState(false);
  // The answers already dealt with: a success that closed the dialog, or a failure that was shown
  // and is not shown again when the dialog opens anew.
  const [handled, setHandled] = useState<ActionResult | undefined>(undefined);
  const result = fetcher.data;

  // A success is a toast, because the page behind can be read once the dialog is closed.
  useActionToast(result?.ok ? result : undefined);
  if (result?.ok && result !== handled) {
    setHandled(result);
    setOpen(false);
  }

  // A failure is told inside the dialog: the page behind it cannot be read.
  const failure = result && !result.ok && result !== handled ? result : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setHandled(result);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="accent">
          <Plus aria-hidden="true" />
          Créer une invitation
        </Button>
      </DialogTrigger>
      <DialogContent>
        <fetcher.Form method="post" action={INVITATIONS_ACTION} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Nouvelle invitation</DialogTitle>
            <DialogDescription>
              La personne reçoit un lien par email pour créer son compte, avec le rôle choisi.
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
          <div className="grid gap-2">
            <Label htmlFor="invite-role">Rôle</Label>
            <NativeSelect id="invite-role" name="assignment" defaultValue="" className="w-full">
              <NativeSelectOption value="">Lecteur (aucun rôle supplémentaire)</NativeSelectOption>
              {options.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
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
