import type { EntityId } from '@hoopers-club/core/plays/engine/index';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';

import { HiddenEntitiesContext } from './use-hidden-entities-context';
import { useViewState } from './use-view-state-context';

const NOTHING_HIDDEN: ReadonlySet<EntityId> = new Set();

/**
 * Holds which entities the court leaves out, so a crowded play can be read a few tokens at a
 * time. It is a view aid, not play data: nothing here reaches the model.
 *
 * The edit-mode rule lives here rather than in the court's layers, so they need not know the
 * mode. What was hidden is kept while the mode changes, so a trip through play mode and back
 * returns the court as the coach left it.
 */
export function HiddenEntitiesContextProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState<ReadonlySet<EntityId>>(NOTHING_HIDDEN);
  // The court renders without an editor around it, and then nothing can be hidden because
  // nothing offers to hide it.
  const { editing } = useViewState();

  const value = useMemo(
    () => ({
      hidden: editing ? hidden : NOTHING_HIDDEN,
      toggleHidden: (entityId: EntityId) =>
        setHidden((current) => {
          const next = new Set(current);
          if (!next.delete(entityId)) next.add(entityId);

          return next;
        }),
      // A toggle, not a one-way isolate: the second press has to undo the first, or a coach who
      // isolated a player has to click every other row to get the play back. "Already alone" is
      // read from the others rather than from a stored "isolated" id, so hiding or showing a row
      // by hand in between leaves the next press meaning what the court actually shows.
      isolate: (entityId: EntityId, every: readonly EntityId[]) =>
        setHidden((current) => {
          const others = every.filter((id) => id !== entityId);

          return others.some((id) => !current.has(id)) ? new Set(others) : NOTHING_HIDDEN;
        }),
    }),
    [editing, hidden],
  );

  return <HiddenEntitiesContext.Provider value={value}>{children}</HiddenEntitiesContext.Provider>;
}
