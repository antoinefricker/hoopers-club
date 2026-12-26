import type { ReactNode } from 'react';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import {
  readPathDisplay,
  readServerPathDisplay,
  subscribePathDisplay,
  writePathDisplay,
} from './path-display-storage';
import type { PathMode } from './use-path-display-context';
import { PathDisplayContext } from './use-path-display-context';

/**
 * Holds how the court draws its paths. A view aid, not play data: nothing here reaches the model.
 *
 * The display lives in the browser's storage, read as an external store: the page is rendered on
 * the server first, with the default, and React swaps in what was remembered once it hydrates,
 * so the two renders never disagree.
 */
export function PathDisplayContextProvider({ children }: { children: ReactNode }) {
  const display = useSyncExternalStore(
    subscribePathDisplay,
    readPathDisplay,
    readServerPathDisplay,
  );

  const setMode = useCallback(
    (mode: PathMode) => writePathDisplay({ ...readPathDisplay(), mode }),
    [],
  );
  const setHandles = useCallback(
    (handles: boolean) => writePathDisplay({ ...readPathDisplay(), handles }),
    [],
  );

  const value = useMemo(
    () => ({ ...display, setMode, setHandles }),
    [display, setMode, setHandles],
  );

  return <PathDisplayContext.Provider value={value}>{children}</PathDisplayContext.Provider>;
}
