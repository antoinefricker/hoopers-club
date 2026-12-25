import { Ellipsis, RotateCcw } from 'lucide-react';
import { type ReactElement, useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';

import { CreatePlayDialog } from './create-play-dialog';
import { useEditorContext } from './use-editor-context';

/**
 * The « … » menu of the header of the form, with the actions on the drawing as a whole. Its
 * « Réinitialiser » opens the same dialog as the button of the toolbar. Edit mode only, like the
 * toolbar's: while watching, nothing here changes the drawing.
 */
export function ActionsMenu(): ReactElement | null {
  const { mode } = useEditorContext();
  // `count` re-keys the dialog per open, so each opening starts from the current court.
  const [resetting, setResetting] = useState({ opened: false, count: 0 });

  if (mode !== 'edit') return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Actions sur le dessin"
            title="Actions sur le dessin"
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() => setResetting((r) => ({ opened: true, count: r.count + 1 }))}
          >
            <RotateCcw aria-hidden="true" />
            Réinitialiser
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreatePlayDialog
        key={`reset-${resetting.count}`}
        opened={resetting.opened}
        onClose={() => setResetting((r) => ({ ...r, opened: false }))}
      />
    </>
  );
}
