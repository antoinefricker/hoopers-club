import { useCallback, useSyncExternalStore } from 'react';

import type { StepWindow } from './step-window';
import { stepIndexAt, stepWindow } from './step-window';
import { usePathDisplay } from './use-path-display-context';
import { usePlaybackContext } from './use-playback-context';

/**
 * The seconds the court shows paths for: the window of the step the playhead is in when the
 * display is « Étape en cours », and `null` (the whole play) otherwise.
 *
 * The clock is an external store whose snapshot is the index of the step and nothing finer, so
 * a layer using this renders when a step is crossed and not with every frame.
 */
export function useStepWindow(): StepWindow | null {
  const { timeline, subscribe, currentTimeRef } = usePlaybackContext();
  const { mode } = usePathDisplay();
  const following = mode === 'step';

  const subscribeToClock = useCallback(
    (notify: () => void) => (following ? subscribe(() => notify()) : () => {}),
    [following, subscribe],
  );
  const stepIndex = useSyncExternalStore(
    subscribeToClock,
    () => (following ? stepIndexAt(timeline.steps, currentTimeRef.current) : -1),
    () => -1,
  );

  return following ? stepWindow(timeline.steps, stepIndex, timeline.duration) : null;
}
