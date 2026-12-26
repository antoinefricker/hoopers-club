import { useCallback, useMemo, useSyncExternalStore } from 'react';

import type { StepItem } from './current-step';
import { currentStepKeys } from './current-step';
import { usePathDisplay } from './use-path-display-context';
import { usePlaybackContext } from './use-playback-context';

/**
 * The keys of the steps to draw when the display is « Tracés en cours »: for each player and ball,
 * the movement it is making at the playhead. `null` in the other modes, which draw every step.
 *
 * The clock is an external store whose snapshot is the list of keys and nothing finer, so a layer
 * using this renders when a movement starts or ends and not with every frame.
 */
export function useCurrentSteps(items: readonly StepItem[]): ReadonlySet<string> | null {
  const { subscribe, currentTimeRef } = usePlaybackContext();
  const { mode } = usePathDisplay();
  const following = mode === 'step';

  const subscribeToClock = useCallback(
    (notify: () => void) => (following ? subscribe(() => notify()) : () => {}),
    [following, subscribe],
  );
  const read = () => (following ? currentStepKeys(items, currentTimeRef.current).join('|') : '');
  const snapshot = useSyncExternalStore(subscribeToClock, read, read);

  return useMemo(
    () => (following ? new Set(snapshot === '' ? [] : snapshot.split('|')) : null),
    [following, snapshot],
  );
}
