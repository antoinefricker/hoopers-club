import { CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';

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

type HelpDialogProps = {
  /** The accessible name of the help button, for example "Aide sur les redirections". */
  label: string;
  /** The title of the dialog. */
  title: string;
  /** The explanation shown in the dialog. */
  children: ReactNode;
};

/** The introduction of a screen, in a dialog opened by a help button next to its title. */
export function HelpDialog({ label, title, children }: HelpDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" title="Aide" aria-label={label}>
          <CircleHelp aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Fermer
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
