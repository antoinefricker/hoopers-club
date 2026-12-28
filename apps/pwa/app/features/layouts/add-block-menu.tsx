import { cn } from 'cn';
import { Plus } from 'lucide-react';
import { type ReactElement, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';

import { BlockTypeLabel } from './block-type-label';
import { blockUi } from './block-ui';

type AddBlockMenuProps = {
  /** The block types the person may add. */
  types: readonly string[];
  /** When the layout is full, the button is disabled. */
  full: boolean;
  /** What the button says to screen readers: where the block will go. */
  label: string;
  /**
   * `always`: a big button, always shown (the end of the layout, or an empty layout). `between`: a small button in a thin
   * strip between two blocks, shown only while the pointer is over the strip or the keyboard
   * focus is in it (always shown on a touch screen, which has no hover).
   */
  variant?: 'always' | 'between';
  onAdd(type: string): void;
};

/** A round « + » button that opens a list of the block types that may be added. */
export function AddBlockMenu({
  types,
  full,
  label,
  variant = 'always',
  onAdd,
}: AddBlockMenuProps): ReactElement {
  const [open, setOpen] = useState(false);
  const offered = types.filter((type) => blockUi[type]);
  const between = variant === 'between';

  return (
    <div className={cn('group flex justify-center', between && 'relative h-4 items-center')}>
      <Popover open={open && !full} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="accent"
            size={between ? 'icon' : 'icon-lg'}
            className={cn(
              'rounded-full',
              between &&
                'absolute z-10 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100',
            )}
            aria-label={label}
            title={label}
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
  );
}
