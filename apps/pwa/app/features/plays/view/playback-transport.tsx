import { ChevronsLeft, ChevronsRight, Pause, Play } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import { Slider } from '~/components/ui/slider';

import {
  adjacentStep,
  SCROLLBAR_GUTTER_PX,
  sliderMax,
  snapToGrid,
  stepMarks,
  TIME_GRID_S,
  TRANSPORT_ROW_HEIGHT_PX,
} from './transport-math';
import { usePlayPauseShortcut } from './use-play-pause-shortcut';
import { usePlaybackContext } from './use-playback-context';
import { usePlaybackTimeContext } from './use-playback-time-context';

const seconds = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** The time as a person reads it: « 2,5 s ». */
export const formatSeconds = (t: number): string => `${seconds.format(t)} s`;

type PlaybackTransportProps = {
  /** Controls drawn first in the row, before the buttons that move the playhead. */
  leading?: ReactNode;
  /**
   * Wraps the scrubber, for a timeline that scales and scrolls the axis. Left out, the scrubber
   * spans the row and shows the whole play.
   */
  frame?: (scrubber: ReactNode) => ReactNode;
  /** The width the buttons take, so the scrubber starts where the rows below begin their axis. */
  gutterWidth?: string;
};

/**
 * The play and pause button, the buttons that jump to the previous and the next step, and the
 * scrubber with a dot at each step. Pressing Space plays and pauses, as the button does.
 */
export function PlaybackTransport({ leading, frame, gutterWidth }: PlaybackTransportProps = {}) {
  const { timeline, end, playEnd, currentTimeRef, isPlaying, play, pause, seek } =
    usePlaybackContext();
  const togglePlayback = isPlaying ? pause : play;
  // Beside the button it mirrors, so the key and the click cannot come to mean different things.
  usePlayPauseShortcut(togglePlayback);
  const { displayTime } = usePlaybackTimeContext();
  const max = sliderMax(end);
  // The track reads in three tones: what has elapsed (the range, in team A's blue), the time
  // the play still has content for (medium grey) and the empty time after it (light grey).
  const availablePct = Math.min(Math.max(playEnd / max, 0), 1) * 100;

  // The clock's seek() does not pause; stopping playback on any manual move is the transport's job.
  const scrubTo = (time: number) => {
    pause();
    // The playhead lands on the grid too: a time read off it is one a person can say.
    seek(snapToGrid(time));
  };

  // Read the live ref, not displayTime: the thumb's value lags by up to a tenth of a second,
  // and a step inside that window would be skipped or repeated.
  const jump = (direction: 1 | -1) => {
    const next = adjacentStep(currentTimeRef.current, timeline.steps, direction, end);
    if (next !== undefined) scrubTo(next);
  };

  // Only the steps the playhead can reach: a dot past the end would sit outside the track.
  const marks = stepMarks(timeline.steps).filter(({ value }) => value <= max);

  const scrubber = (
    // The outer box takes the room the row or the frame gives it and centres the inner one. The
    // marks are placed against the inner box, which is exactly as tall as the slider: against a
    // box that grew with its frame, half of its height is below the slider's track.
    <div className="flex min-w-0 flex-1 flex-col justify-center">
      <div className="relative">
        <Slider
          // Radix keeps the thumb inside the root, so its centre only reaches the ends of the
          // track when the root is wider by half a thumb (6px) on each side. The track keeps the
          // width of the axis, and the thumb is then centred on the time it stands for.
          className="-mx-1.5 w-[calc(100%+0.75rem)]"
          style={{ '--available': `${availablePct}%` } as CSSProperties}
          trackClassName="mx-1.5 bg-[linear-gradient(to_right,color-mix(in_oklch,var(--muted-foreground)_50%,transparent)_var(--available),var(--border)_var(--available))]"
          rangeClassName="bg-[#228be6]"
          min={0}
          max={max}
          step={TIME_GRID_S}
          value={[Math.min(Math.max(displayTime, 0), max)]}
          // Straight to the grid, never to a step: the step buttons are how to land on one.
          onValueChange={([time]) => scrubTo(time ?? 0)}
          thumbLabels={['Position de lecture']}
        />
        {/* The rings (the offense blue, with no fill) show where the steps are. They come after
            the slider so they are drawn over its track, its elapsed part and its thumb, which
            shows through them. They carry no name: the caption over the court names the step the
            playhead has reached. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2">
          {marks.map(({ value }) => (
            <span
              key={value}
              data-testid="step-mark"
              className="absolute size-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#228be6]"
              style={{ left: `${max === 0 ? 0 : (value / max) * 100}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-testid="transport-row"
      className={frame === undefined ? 'flex items-center gap-3' : 'flex items-center'}
      // Framed, the scrubber shares its axis with the tracks below: no gap and no readout between
      // the buttons and the axis, and the same gutter at the end that the tracks keep for their
      // scrollbar.
      style={{
        height: TRANSPORT_ROW_HEIGHT_PX,
        paddingRight: frame === undefined ? undefined : SCROLLBAR_GUTTER_PX,
      }}
    >
      <div className="flex shrink-0 items-center gap-2" style={{ width: gutterWidth }}>
        {leading}
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => jump(-1)}
          aria-label="Étape précédente"
        >
          <ChevronsLeft aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="icon"
          onClick={togglePlayback}
          aria-keyshortcuts="Space"
          aria-label={isPlaying ? 'Pause' : 'Lecture'}
        >
          {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => jump(1)}
          aria-label="Étape suivante"
        >
          <ChevronsRight aria-hidden="true" />
        </Button>
      </div>
      {frame === undefined ? scrubber : frame(scrubber)}
      {frame === undefined && (
        <span className="w-14 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
          {formatSeconds(displayTime)}
        </span>
      )}
    </div>
  );
}
