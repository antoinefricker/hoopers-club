import { describe, expect, it } from 'vitest';

import { smoothOpposite } from './smooth-handle';

const anchor = { x: 10, y: 10 };

describe('smoothOpposite', () => {
  it('puts the other handle on the line through the keyframe, on the other side', () => {
    expect(smoothOpposite(anchor, { x: 12, y: 10 }, { x: 10, y: 13 })).toEqual({ x: 7, y: 10 });
  });

  it('keeps the length of the other handle, whatever the length of the one moved', () => {
    const next = smoothOpposite(anchor, { x: 10, y: 20 }, { x: 14, y: 10 });

    expect(next).toEqual({ x: 10, y: 6 });
  });

  it('gives a handle with no length the length of the one moved', () => {
    expect(smoothOpposite(anchor, { x: 10, y: 12 }, anchor)).toEqual({ x: 10, y: 8 });
  });

  it('follows a handle moved at an angle', () => {
    const next = smoothOpposite(anchor, { x: 13, y: 14 }, { x: 10, y: 15 });

    expect(next?.x).toBeCloseTo(10 - 3, 9);
    expect(next?.y).toBeCloseTo(10 - 4, 9);
  });

  it('leaves the other handle alone when the one moved is on the keyframe', () => {
    expect(smoothOpposite(anchor, anchor, { x: 12, y: 10 })).toBeNull();
  });
});
