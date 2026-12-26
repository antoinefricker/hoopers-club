import { createContext, useContext } from 'react';

/**
 * Which paths the court draws: the ones of the step the playhead is in, every one, or none.
 * `step` is the default, so a crowded system opens readable.
 */
export type PathMode = 'step' | 'all' | 'none';

export const PATH_MODES: readonly PathMode[] = ['step', 'all', 'none'];

export interface PathDisplay {
  mode: PathMode;
  /** Edit mode only: draws the control points of the selected player's curves. */
  handles: boolean;
}

export const DEFAULT_PATH_DISPLAY: PathDisplay = { mode: 'step', handles: false };

export interface PathDisplayContextValue extends PathDisplay {
  setMode: (mode: PathMode) => void;
  setHandles: (handles: boolean) => void;
}

export const PathDisplayContext = createContext<PathDisplayContextValue | null>(null);

const NOOP = () => {};

/** What is shown with no provider above: the default, which nothing offers to change. */
const UNMANAGED: PathDisplayContextValue = {
  ...DEFAULT_PATH_DISPLAY,
  setMode: NOOP,
  setHandles: NOOP,
};

/**
 * The display of the nearest provider. It does not throw without one: the court layers render
 * on their own in tests and in the public block, and then the default applies.
 */
export function usePathDisplay(): PathDisplayContextValue {
  return useContext(PathDisplayContext) ?? UNMANAGED;
}
