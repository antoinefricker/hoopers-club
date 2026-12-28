import { Plus } from 'lucide-react';
import { type ReactElement, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

import { BlockTypeLabel } from './block-type-label';
import { blockUi } from './block-ui';

type AddBlockMenuProps = {
  /** The block types the person may add. */
  types: readonly string[];
  /** When the layout is full, the menu says so and stays closed. */
  full: boolean;
  onAdd(type: string): void;
};

/** A round « + » button that opens a list of the block types that may be added. */
export function AddBlockMenu({ types, full, onAdd }: AddBlockMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const offered = types.filter((type) => blockUi[type]);

  return (
    <div className="grid justify-items-center gap-2">
      <div>
        <Popover open={open && !full} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="accent"
              size="icon-lg"
              className="rounded-full"
              aria-label="Ajouter un bloc"
              title="Ajouter un bloc"
              disabled={full || offered.length === 0}
            >
              <Plus aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="center" className="w-56 p-1">
            <ul className="grid gap-0.5">
              {offered.map((type) => (
                <li key={type}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full justify-start"
                    onClick={() => {
                      onAdd(type);
                      setOpen(false);
                    }}
                  >
                    <BlockTypeLabel type={type} />
                  </Button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
      {full && (
        <p className="text-sm text-muted-foreground">
          Une mise en page ne peut pas contenir plus de 50 blocs.
        </p>
      )}
    </div>
  );
}
