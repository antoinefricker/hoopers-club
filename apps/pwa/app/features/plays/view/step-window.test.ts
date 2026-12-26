import type { Step } from '@hoopers-club/core/plays/engine/index';
import { describe, expect, it } from 'vitest';

import { contains, overlaps, stepIndexAt, stepWindow } from './step-window';

const step = (id: string, t: number, duration?: number): Step => ({
  id: id as Step['id'],
  t,
  name: id,
  ...(duration === undefined ? {} : { duration }),
});
const steps = [step('b', 4), step('a', 1, 0.5)];

describe('stepIndexAt', () => {
  it('is -1 before the first step and for a play with no step', () => {
    expect(stepIndexAt(steps, 0.5)).toBe(-1);
    expect(stepIndexAt([], 3)).toBe(-1);
  });

  it('counts through the steps ordered by time, whatever the order they are stored in', () => {
    expect(stepIndexAt(steps, 1)).toBe(0);
    expect(stepIndexAt(steps, 3.9)).toBe(0);
    expect(stepIndexAt(steps, 4)).toBe(1);
    expect(stepIndexAt(steps, 99)).toBe(1);
  });

  it('is in no step for a time that is not a number', () => {
    expect(stepIndexAt(steps, Number.NaN)).toBe(-1);
  });
});

describe('stepWindow', () => {
  it('runs from the step to the next one, ignoring how long its name is shown', () => {
    expect(stepWindow(steps, 0, 8)).toEqual({ from: 1, to: 4 });
  });

  it('runs the last step to the end of the play', () => {
    expect(stepWindow(steps, 1, 8)).toEqual({ from: 4, to: 8 });
  });

  it('is the whole play (null) when no step is current', () => {
    expect(stepWindow(steps, -1, 8)).toBeNull();
    expect(stepWindow([], 0, 8)).toBeNull();
  });
});

describe('what a window holds', () => {
  const window = { from: 1, to: 4 };

  it('overlaps a span that crosses either edge or sits inside, not one that only touches', () => {
    expect(overlaps(window, 0, 2)).toBe(true);
    expect(overlaps(window, 3, 6)).toBe(true);
    expect(overlaps(window, 2, 3)).toBe(true);
    expect(overlaps(window, 0, 1)).toBe(false);
    expect(overlaps(window, 4, 5)).toBe(false);
  });

  it('contains an instant from its start up to, not including, its end', () => {
    expect(contains(window, 1)).toBe(true);
    expect(contains(window, 4)).toBe(false);
  });

  it('holds everything when there is no window', () => {
    expect(overlaps(null, 0, 1)).toBe(true);
    expect(contains(null, 99)).toBe(true);
  });
});
