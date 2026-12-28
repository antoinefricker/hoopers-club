import { Blocks } from 'lucide-react';
import type { ReactElement } from 'react';

import { blockUi } from './block-ui';

type BlockTypeLabelProps = {
  type: string;
  /** Overrides the label of the registry, for a type the web side does not know. */
  label?: string;
};

/** The icon and the label of a block type: one place for the card, the add menu and the rules. */
export function BlockTypeLabel({ type, label }: BlockTypeLabelProps): ReactElement {
  const ui = blockUi[type];
  const Icon = ui?.icon ?? Blocks;

  return (
    <span className="inline-flex items-center gap-2">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      {label ?? ui?.label ?? type}
    </span>
  );
}
