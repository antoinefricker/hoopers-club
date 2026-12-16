import { Trash2 } from 'lucide-react';
import type { ReactElement } from 'react';
import { Form } from 'react-router';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';

type DeleteItemButtonProps = {
  /** What the button and the confirm button say, like « Supprimer la page ». */
  label: string;
  /** The question of the dialog, like « Supprimer la page « Équipes » ? ». */
  title: string;
  description: string;
  /** When set, the button stays visible but cannot be used, and the tooltip tells why. */
  disabledReason?: string;
};

/**
 * The delete button of a screen that edits one item on its own page: an icon button that asks
 * before it posts `intent=delete` to the route. The route answers with a redirect to the list.
 */
export function DeleteItemButton({
  label,
  title,
  description,
  disabledReason,
}: DeleteItemButtonProps): ReactElement {
  if (disabledReason) {
    // `aria-disabled` rather than `disabled`: the button keeps the pointer and the focus, which
    // the tooltip needs.
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="destructive"
              size="icon"
              aria-disabled="true"
              aria-label={label}
              className="cursor-not-allowed opacity-50"
              onClick={(event) => event.preventDefault()}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{disabledReason}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive" size="icon" aria-label={label} title={label}>
          <Trash2 aria-hidden="true" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <Form method="post">
          <input type="hidden" name="intent" value="delete" />
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button type="submit" variant="destructive">
                {label}
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
