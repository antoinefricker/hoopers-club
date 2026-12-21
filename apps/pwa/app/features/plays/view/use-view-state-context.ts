import type { EntityId } from '@hoopers-club/core/plays/engine/index';
import { createContext, useContext } from 'react';

/**
 * What the court needs to know about whoever is around it. Watching a play needs nothing, so
 * with no provider the court is simply watched. The editor provides this to say that the play is
 * being authored and which entity is selected, which keeps the player free of the editor.
 */
export interface ViewState {
  /** True while the play is authored: the whole timeline can be reached, and entities can be hidden. */
  editing: boolean;
  /** The player or the ball the editor has selected, drawn with a shadow. */
  selectedEntityId?: EntityId | undefined;
}

export const WATCHING: ViewState = { editing: false };

export const ViewStateContext = createContext<ViewState | null>(null);

/** The view state of the nearest provider, or the one of a play that is only watched. */
export function useViewState(): ViewState {
  return useContext(ViewStateContext) ?? WATCHING;
}
