import { describe, expect, it } from 'vitest';

import { shiftTransition } from './shift-transition';

const animated = 'transform 100ms ease-out';

describe('shiftTransition', () => {
  it('lasts longer for a longer distance, so that the speed stays the same', () => {
    expect(shiftTransition(animated, { x: 0, y: 160 })).toBe('transform 100ms ease-out');
    expect(shiftTransition(animated, { x: 0, y: 192 })).toBe('transform 120ms ease-out');
  });

  it('stays between the shortest and the longest duration', () => {
    expect(shiftTransition(animated, { x: 0, y: 10 })).toBe('transform 40ms ease-out');
    expect(shiftTransition(animated, { x: 0, y: 900 })).toBe('transform 120ms ease-out');
  });

  it('leaves alone what is not an animation', () => {
    expect(shiftTransition(undefined, { x: 0, y: 120 })).toBeUndefined();
    expect(shiftTransition('transform 0ms linear', { x: 0, y: 120 })).toBe('transform 0ms linear');
    expect(shiftTransition(animated, null)).toBe(animated);
  });
});
