import { type BranchId, branchPathOf, type Play } from '@hoopers-club/core/plays/engine/index';
import { useCallback } from 'react';

import { usePlaybackContext } from './use-playback-context';

/**
 * Shows a branch and puts the playhead where it starts: the step it forks from, on the timeline
 * of that branch (0 for the base). The shared opening before it is the parent's, so it is not what
 * was picked. Playback state is left alone: someone watching keeps watching.
 */
export function useGoToBranch(play: Play): (branchId: BranchId) => void {
  const { selectBranch, seek } = usePlaybackContext();

  return useCallback(
    (branchId) => {
      selectBranch(branchId);
      seek(branchPathOf(play, branchId).at(-1)?.start ?? 0);
    },
    [play, selectBranch, seek],
  );
}
