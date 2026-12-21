import { useState } from 'react';
import { Form } from 'react-router';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';

type DeleteAccountCalloutProps = {
  /** The address the person must type to confirm: the one of the account to delete. */
  email: string;
  /** The title of the callout, like « Supprimer mon compte ». */
  title: string;
  /** What is lost, in a short sentence. */
  description: string;
  /** The label of the button that opens the confirmation, and the question of the dialog. */
  buttonLabel: string;
  dialogTitle: string;
  /** The dialog asks for « l’adresse email de votre compte » or « du compte ». */
  confirmationHint: string;
  /** When set, the button is replaced by this message: the account cannot be deleted. */
  blockedReason?: string;
};

/**
 * The delete block of an account, shared by « Mon compte » and the user page: a collapsed error
 * callout whose button opens a confirmation. The person types the address of the account; the
 * route checks it again and receives `intent=delete`.
 */
export function DeleteAccountCallout({
  email,
  title,
  description,
  buttonLabel,
  dialogTitle,
  confirmationHint,
  blockedReason,
}: DeleteAccountCalloutProps) {
  const [confirmation, setConfirmation] = useState('');
  const matches = confirmation.trim().toLowerCase() === email.toLowerCase();

  return (
    <Callout variant="error" title={title} defaultOpen={false} className="p-4">
      <div className="grid gap-3">
        <p className="text-sm">{description}</p>
        {blockedReason ? (
          <p className="text-sm font-medium">{blockedReason}</p>
        ) : (
          <AlertDialog onOpenChange={() => setConfirmation('')}>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" className="w-fit">
                {buttonLabel}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <Form method="post">
                <input type="hidden" name="intent" value="delete" />
                <AlertDialogHeader>
                  <AlertDialogTitle>{dialogTitle}</AlertDialogTitle>
                  <AlertDialogDescription>
                    Cette action est définitive. Pour confirmer, saisissez {confirmationHint} :{' '}
                    <strong>{email}</strong>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="mt-4 grid gap-2">
                  <Label htmlFor="delete-confirmation">Adresse email du compte</Label>
                  <Input
                    id="delete-confirmation"
                    name="confirmation"
                    autoComplete="off"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                </div>
                <AlertDialogFooter className="mt-4">
                  <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
                  <Button type="submit" variant="destructive" disabled={!matches}>
                    Supprimer définitivement
                  </Button>
                </AlertDialogFooter>
              </Form>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </Callout>
  );
}
