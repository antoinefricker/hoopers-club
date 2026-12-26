import type { Step } from '@hoopers-club/core/plays/engine/index';

/** The seconds a step covers, from its own time up to the next step's, or the end of the play. */
export interface StepWindow {
  from: number;
  to: number;
}

const byTime = (steps: readonly Step[]): Step[] => [...steps].sort((a, b) => a.t - b.t);

/**
 * The index, among the steps ordered by time, of the step the time is in: the last one that has
 * started. `-1` before the first step, and for a play with none, where no step is current.
 * A time that is not a number is in no step.
 */
export function stepIndexAt(steps: readonly Step[], t: number): number {
  if (!Number.isFinite(t)) return -1;

  return byTime(steps).reduce((found, step, index) => (step.t <= t ? index : found), -1);
}

/**
 * The window of the step at `index` (of the steps ordered by time), or `null` when no step is
 * current: the whole play is then the window, so a mode that shows only the current step never
 * leaves the court empty before the first step or in a play that has none.
 *
 * `Step.duration` is how long the name is shown, not what the step covers, so it is left out.
 */
export function stepWindow(
  steps: readonly Step[],
  index: number,
  playDuration: number,
): StepWindow | null {
  const ordered = byTime(steps);
  const step = ordered[index];
  if (step === undefined) return null;

  const next = ordered.find((candidate) => candidate.t > step.t);

  return { from: step.t, to: next?.t ?? Math.max(playDuration, step.t) };
}

/** True when `[fromT, toT]` overlaps the window; a null window holds everything. */
export const overlaps = (window: StepWindow | null, fromT: number, toT: number): boolean =>
  window === null || (toT > window.from && fromT < window.to);

/** True when the instant is in the window; the end is open, the start is not. */
export const contains = (window: StepWindow | null, t: number): boolean =>
  window === null || (t >= window.from && t < window.to);
