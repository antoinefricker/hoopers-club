import { useLayoutEffect, useRef } from 'react';

import { stepLabelAt } from './transport-math';
import { usePlaybackContext } from './use-playback-context';

/**
 * Names the step the playhead has reached, over the court.
 *
 * It writes its own text through a ref rather than rendering from state, the way `TokenLayer`
 * writes its transforms: the court does no per-frame React work, and a caption that re-rendered
 * with the clock would drag the whole court panel along at the frame rate. The write is skipped
 * unless the name actually changed, which over a play is a handful of times.
 *
 * Nothing is named before the first step — a play can open on movement that belongs to no step
 * yet — nor once a step's display window has closed, so the caption is empty there rather than
 * carrying a placeholder.
 */
export function StepCaption() {
  const { timeline, subscribe, currentTimeRef } = usePlaybackContext();
  const ref = useRef<HTMLParagraphElement | null>(null);

  // Layout effect so the first paint already names the right step, rather than flashing empty.
  useLayoutEffect(() => {
    const paint = (t: number) => {
      const node = ref.current;
      if (node === null) return;
      const name = stepLabelAt(t, timeline.steps, timeline.duration)?.name ?? '';
      if (node.textContent === name) return;

      node.textContent = name;
      // The caption carries a background and padding, so an empty one would sit on the floor
      // as a blank tile instead of disappearing.
      // 'block', not '': the `hidden` class is still on the element, so clearing the inline style
      // would hand control back to it and the caption would never show.
      node.style.display = name === '' ? 'none' : 'block';
    };

    paint(currentTimeRef.current);

    return subscribe(paint);
  }, [timeline, subscribe, currentTimeRef]);

  return (
    <p
      ref={ref}
      data-testid="step-caption"
      // Over the floor, which is mid-toned: a panel behind the text rather than the text alone,
      // so it stays legible wherever the court's markings fall under it. Hidden until the first
      // step is reached; `paint` takes it from here.
      className="pointer-events-none absolute top-2 left-2 hidden rounded-md bg-background px-2 py-0.5 text-lg font-semibold shadow-lg"
    />
  );
}
