import type { ViewBlock } from '@hoopers-club/core/layouts/types';
import type { ReactElement } from 'react';

import { blockUi } from './block-ui';

/** Renders the blocks a viewer received, in order. A type with no view is left out. */
export function LayoutView({ blocks }: { blocks: ViewBlock[] }): ReactElement {
  return (
    <div className="grid gap-6">
      {blocks.map((block) => {
        const ui = blockUi[block.type];
        return ui ? <ui.View key={block.id} data={block.data} /> : null;
      })}
    </div>
  );
}
