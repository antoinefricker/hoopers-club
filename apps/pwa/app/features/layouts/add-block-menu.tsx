import { type ReactElement, useState } from 'react';

import { Button } from '~/components/ui/button';

import { BlockTypeLabel } from './block-type-label';
import { blockUi } from './block-ui';

type AddBlockMenuProps = {
  /** The block types the person may add. */
  types: readonly string[];
  /** When the layout is full, the menu says so and stays closed. */
  full: boolean;
  onAdd(type: string): void;
};

/** A button that opens the list of the block types that may be added. */
export function AddBlockMenu({ types, full, onAdd }: AddBlockMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const offered = types.filter((type) => blockUi[type]);

  return (
    <div className="grid gap-2">
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={full || offered.length === 0}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Ajouter un bloc
        </Button>
      </div>
      {full && (
        <p className="text-sm text-muted-foreground">
          Une mise en page ne peut pas contenir plus de 50 blocs.
        </p>
      )}
      {open && !full && (
        <ul className="flex flex-wrap gap-2">
          {offered.map((type) => (
            <li key={type}>
              <Button
                type="button"
                size="sm"
                variant="secondary"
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
      )}
    </div>
  );
}
