import type { BranchId, Play } from '@hoopers-club/core/plays/engine/index';
import { contentEnd, resolveBranch } from '@hoopers-club/core/plays/engine/index';
import { type ReactNode, useMemo, useState } from 'react';

import { usePlaybackClock } from './use-playback-clock';
import { PlaybackContext } from './use-playback-context';
import { PlaybackTimeContext } from './use-playback-time-context';
import { useViewState } from './use-view-state-context';

interface Props {
  play: Play;
  children: ReactNode;
}

export function PlaybackContextProvider({ play, children }: Props) {
  const [branchId, setBranchId] = useState<BranchId>(play.rootBranchId);
  const timeline = useMemo(() => resolveBranch(play, branchId), [play, branchId]);
  // With no editor around it the play is only watched. Authoring lets the playhead reach the whole
  // timeline; watching stops at the last keyframe. Playing stops there in both cases.
  const { editing } = useViewState();
  const playEnd = contentEnd(timeline);
  const end = editing ? timeline.duration : playEnd;
  const {
    currentTimeRef,
    displayTime,
    isPlaying,
    play: start,
    pause,
    seek,
    subscribe,
  } = usePlaybackClock(end, playEnd);

  // Split by update rate: everything here is stable between branch switches and transport
  // actions, so consumers that only need the timeline do not re-render as time advances.
  const value = useMemo(
    () => ({
      timeline,
      branchId,
      end,
      playEnd,
      selectBranch: setBranchId,
      currentTimeRef,
      isPlaying,
      play: start,
      pause,
      seek,
      subscribe,
    }),
    [timeline, branchId, end, playEnd, currentTimeRef, isPlaying, start, pause, seek, subscribe],
  );
  const timeValue = useMemo(() => ({ displayTime }), [displayTime]);

  return (
    <PlaybackContext value={value}>
      <PlaybackTimeContext value={timeValue}>{children}</PlaybackTimeContext>
    </PlaybackContext>
  );
}
