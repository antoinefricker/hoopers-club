import { describe, expect, it } from 'vitest';

import { fixturePlay, P1, P2 } from './__fixtures__/play';
import { ballLabel, ballsOf, isBallId, MAX_BALLS, rowOrderOf } from './ball';
import type { BallId, EntityId } from './types';

const b2 = 'ball-3f2' as BallId;

describe('isBallId', () => {
  it('recognises the first ball and the ones added later', () => {
    expect(isBallId('ball')).toBe(true);
    expect(isBallId('ball-3f2')).toBe(true);
  });

  it('rejects players and look-alikes', () => {
    expect(isBallId('p1')).toBe(false);
    expect(isBallId('ballistic')).toBe(false);
  });
});

describe('ballsOf', () => {
  it('reads a play without a list as one ball', () => {
    expect(ballsOf(fixturePlay)).toEqual([{ id: 'ball', number: 1 }]);
  });

  it('returns the list of the play when it has one', () => {
    const balls = [
      { id: 'ball' as BallId, number: 1 },
      { id: b2, number: 2 },
    ];
    expect(ballsOf({ ...fixturePlay, balls })).toEqual(balls);
  });
});

describe('rowOrderOf', () => {
  it('lists the balls first, then the players, when the play has no order', () => {
    expect(rowOrderOf(fixturePlay)).toEqual(['ball', P1, P2]);
  });

  it('keeps a complete order as it is', () => {
    const rowOrder: EntityId[] = [P2, 'ball', P1];
    expect(rowOrderOf({ ...fixturePlay, rowOrder })).toEqual(rowOrder);
  });

  it('drops unknown ids and appends the missing ones in default order', () => {
    const play = {
      ...fixturePlay,
      balls: [
        { id: 'ball' as BallId, number: 1 },
        { id: b2, number: 2 },
      ],
      rowOrder: ['gone' as EntityId, P2, 'ball' as EntityId],
    };
    expect(rowOrderOf(play)).toEqual([P2, 'ball', b2, P1]);
  });

  it('lists an id once', () => {
    expect(rowOrderOf({ ...fixturePlay, rowOrder: [P1, P1] })).toEqual([P1, 'ball', P2]);
  });
});

describe('ballLabel', () => {
  it('names the first ball and numbers the others', () => {
    expect(ballLabel({ id: 'ball' as BallId, number: 1 })).toBe('Ballon');
    expect(ballLabel({ id: b2, number: 2 })).toBe('Ballon 2');
  });

  it('prefers the label the coach wrote', () => {
    expect(ballLabel({ id: b2, number: 2, label: 'Médecine-ball' })).toBe('Médecine-ball');
  });
});

describe('MAX_BALLS', () => {
  it('is twelve', () => {
    expect(MAX_BALLS).toBe(12);
  });
});
