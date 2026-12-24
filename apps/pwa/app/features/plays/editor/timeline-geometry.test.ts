import { fixturePlay, P1, P2, ROOT } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { PlayerId } from '@hoopers-club/core/plays/engine/index';
import { resolveBranch } from '@hoopers-club/core/plays/engine/index';
import { describe, expect, it } from 'vitest';

import { gridTime, TIME_GRID_S } from '../view/transport-math';
import { B2, B3, threeBalls } from './test-utils/several-balls';
import {
  barResize,
  barResizeStart,
  cellPx,
  gridTicks,
  leftPx,
  rowMoveOf,
  rowsOf,
  spanPx,
  timeFromClientX,
  TRACK_BAR_ATTRIBUTE,
  TRACK_INSET_END_PX,
  TRACK_INSET_START_PX,
} from './timeline-geometry';
import { ZOOM_LEVELS } from './timeline-scale';

describe('rowsOf', () => {
  const timeline = resolveBranch(fixturePlay, ROOT);

  it('produces one row per player plus the ball, ball first', () => {
    // The ball leads: it is the one row a coach never reorders, so it sits where nothing has to
    // move past it, and `play.players` is left to carry the order of everything that does.
    const rows = rowsOf(timeline);

    expect(rows).toHaveLength(fixturePlay.players.length + 1);
    expect(rows[0]?.entityId).toBe('ball');
  });

  it('keeps the players in the order the play holds them', () => {
    expect(
      rowsOf(timeline)
        .slice(1)
        .map((r) => r.entityId),
    ).toEqual(fixturePlay.players.map((p) => p.id));
  });

  it('carries each entity keyframes, in time order', () => {
    const row = rowsOf(timeline).find((r) => r.entityId === P1);

    expect(row?.keyframes.map((k) => k.t)).toEqual([0, 2, 4]);
  });

  it('reads the ball keyframes from anchors, so attachments keep their player', () => {
    const row = rowsOf(timeline).find((r) => r.entityId === 'ball');

    expect(row?.keyframes).toHaveLength(4);
    expect(row?.keyframes.map((k) => k.attachedTo)).toEqual([P1, P1, 'p2', 'p2']);
  });

  it('carries a player number, their name and a team onto the row', () => {
    const row = rowsOf(timeline).find((r) => r.entityId === P1);

    expect(row?.number).toBe('1');
    // The fixture names nobody, which is the usual case: the views fall back to side + number.
    expect(row?.label).toBeUndefined();
    expect(row?.team).toBe('offense');
  });

  it('gives the first ball its number, which names it « Ballon »', () => {
    expect(rowsOf(timeline).find((r) => r.entityId === 'ball')?.number).toBe('1');
  });

  it('gives a player with no track an empty row rather than omitting them', () => {
    const sparse = resolveBranch(
      {
        ...fixturePlay,
        branches: fixturePlay.branches.map((b) =>
          b.id === ROOT ? { ...b, tracks: { ball: b.tracks.ball ?? [] } } : b,
        ),
      },
      ROOT,
    );

    // By id, not by position: the case is about the player keeping a row, and the ball leads
    // the list now.
    expect(rowsOf(sparse)).toHaveLength(fixturePlay.players.length + 1);
    expect(rowsOf(sparse).find((r) => r.entityId === P1)?.keyframes).toEqual([]);
  });
});

describe('rowsOf with several balls', () => {
  const timeline = resolveBranch(threeBalls, ROOT);

  it('gives every ball a row of its own, ahead of the players by default', () => {
    expect(rowsOf(timeline).map((r) => r.entityId)).toEqual(['ball', B2, B3, P1, P2]);
  });

  it('carries the number of each ball as a string, its id and the ball team', () => {
    const row = rowsOf(timeline).find((r) => r.entityId === B3);

    expect(row).toMatchObject({ entityId: B3, number: '3', team: 'ball' });
  });

  it("carries a ball's own name", () => {
    const named = resolveBranch(
      {
        ...threeBalls,
        balls: threeBalls.balls?.map((b) => (b.id === B2 ? { ...b, label: 'Rouge' } : b)),
      },
      ROOT,
    );

    expect(rowsOf(named).find((r) => r.entityId === B2)?.label).toBe('Rouge');
  });

  it("reads each ball's keyframes from its own anchors", () => {
    const row = rowsOf(timeline).find((r) => r.entityId === B3);

    expect(row?.keyframes.map((k) => k.t)).toEqual([0, 1, 1.5]);
    expect(row?.keyframes[0]?.attachedTo).toBe(P2);
  });

  it('follows the row order it is given', () => {
    expect(rowsOf(timeline, [P1, B2, P2, 'ball', B3]).map((r) => r.entityId)).toEqual([
      P1,
      B2,
      P2,
      'ball',
      B3,
    ]);
  });

  it('drops the ids it does not know and appends the rows the order leaves out', () => {
    expect(rowsOf(timeline, [P2, 'p-gone' as PlayerId, B3]).map((r) => r.entityId)).toEqual([
      P2,
      B3,
      'ball',
      B2,
      P1,
    ]);
  });

  it('gives a play with no ball no ball row', () => {
    const empty = resolveBranch({ ...threeBalls, balls: [] }, ROOT);

    expect(rowsOf(empty).map((r) => r.entityId)).toEqual([P1, P2]);
  });
});

describe('rowMoveOf', () => {
  const rows = ['ball', B2, P1, P2];

  it('moves a ball row to the place of the row it is dropped on', () => {
    // Between the two players: dropped on P2, it takes P2's place and P2 moves down.
    expect(rowMoveOf(rows, B2, P2)).toEqual({ entityId: B2, index: 3 });
    expect(rowMoveOf(rows, 'ball', P1)).toEqual({ entityId: 'ball', index: 2 });
  });

  it('moves a player row the same way, past a ball', () => {
    expect(rowMoveOf(rows, P2, 'ball')).toEqual({ entityId: P2, index: 0 });
  });

  it('moves nothing when the row is dropped on itself or on nothing', () => {
    expect(rowMoveOf(rows, B2, B2)).toBeNull();
    expect(rowMoveOf(rows, B2, null)).toBeNull();
    expect(rowMoveOf(rows, B2, 'gone')).toBeNull();
  });
});

const rect = (left: number, width: number) => ({ left, width }) as DOMRect;

describe('timeFromClientX', () => {
  it('reads a pointer against the scale, whatever the box is', () => {
    // jsdom reports every bounding box as 0 wide, and the row's own width no longer matters:
    // 240 px from its left edge is 1 s at 24 px per 0.1 s cell.
    expect(timeFromClientX(340, rect(100, 0), 24, 8)).toBeCloseTo(1.0, 9);
  });

  it('is unmoved by the width of the box', () => {
    expect(timeFromClientX(340, rect(100, 5000), 24, 8)).toBeCloseTo(1.0, 9);
  });

  it('returns 0 for a non-positive or NaN duration', () => {
    // A play with no length has nowhere to point at; without the guard the upper clamp would be NaN.
    expect(timeFromClientX(340, rect(100, 200), 24, -8)).toBe(0);
    expect(timeFromClientX(340, rect(100, 200), 24, Number.NaN)).toBe(0);
  });

  it('returns 0 for a scale that is not usable rather than NaN', () => {
    // A zero scale is what a missing zoom level reads as; dividing by it would give Infinity.
    expect(timeFromClientX(340, rect(100, 200), 0, 8)).toBe(0);
  });

  it('returns 0 for a non-finite position rather than NaN', () => {
    expect(timeFromClientX(Number.NaN, rect(100, 200), 24, 8)).toBe(0);
  });

  it('clamps below zero and never returns NaN', () => {
    expect(timeFromClientX(-500, rect(0, 0), 24, 8)).toBe(0);
  });

  it('clamps at the end of the play', () => {
    expect(timeFromClientX(99999, rect(100, 200), 24, 8)).toBe(8);
  });
});

describe('track inset', () => {
  it('keeps room at the end for a marker on the last time, at every zoom', () => {
    // A marker fills the cell that begins at its time, so one on the very last time hangs a whole
    // cell past the axis. The end inset is the widest cell, so the axis does not move as the
    // coach zooms and the marker is never cut.
    expect(TRACK_INSET_END_PX).toBe(Math.max(...ZOOM_LEVELS));
  });

  it('keeps only a small margin at the start, where a marker does not overhang', () => {
    // The marker begins on its time, so nothing hangs left of t = 0. Every pixel of inset is a
    // pixel the axis does not span, on all the surfaces that share it.
    expect(TRACK_INSET_START_PX).toBeGreaterThan(0);
    expect(TRACK_INSET_START_PX).toBeLessThan(TRACK_INSET_END_PX);
  });
});

describe('cellPx', () => {
  it('is the width of one grid cell at each zoom', () => {
    for (const level of ZOOM_LEVELS) {
      expect(cellPx(level)).toBe(`${level}px`);
    }
  });

  it('is a usable width for a degenerate scale', () => {
    expect(cellPx(Number.NaN)).toBe('0px');
  });
});

describe('gridTicks', () => {
  // Written against TIME_GRID_S rather than its value: a line per authoring cell is the rule,
  // and the cell has been retuned once already.
  const CELLS_PER_SECOND = Math.round(1 / TIME_GRID_S);

  it('puts a line on every authoring cell, from zero to the duration', () => {
    // A minor line marks a time a keyframe can actually take.
    const ticks = gridTicks(2);

    expect(ticks).toHaveLength(2 * CELLS_PER_SECOND + 1);
    expect(ticks.map((tick) => tick.t)).toEqual(ticks.map((_, index) => gridTime(index)));
  });

  it('marks the whole seconds major and the cells between them minor', () => {
    const ticks = gridTicks(2);

    expect(ticks.filter((tick) => tick.major).map((tick) => tick.t)).toEqual([0, 1, 2]);
    expect(ticks.filter((tick) => !tick.major)).toHaveLength(ticks.length - 3);
  });

  it('keeps the times clean rather than letting a cell count drift', () => {
    // 63 cells of 0.1s multiply out to 6.300000000000001, which misses the `% 1 === 0` test.
    const ticks = gridTicks(20);

    expect(ticks.map((tick) => tick.t)).toEqual(ticks.map((tick) => Number(tick.t.toFixed(6))));
    expect(ticks.filter((tick) => tick.major)).toHaveLength(21);
  });

  it('stops short of the duration when it is not a whole number of cells', () => {
    const ticks = gridTicks(1 + TIME_GRID_S / 2);

    expect(ticks.at(-1)?.t).toBe(1);
  });

  it('drops the sub-second cells on a play too long to draw them all', () => {
    // 240 lines is the cutoff, so the shortest play that crosses it is 240 cells long.
    const ticks = gridTicks(240 * TIME_GRID_S);

    expect(ticks.every((tick) => tick.major)).toBe(true);
    expect(ticks).toHaveLength(240 / CELLS_PER_SECOND + 1);
  });

  it('has no grid for a duration that is not a positive number', () => {
    expect(gridTicks(0)).toEqual([]);
    expect(gridTicks(-1)).toEqual([]);
    expect(gridTicks(Number.NaN)).toEqual([]);
    expect(gridTicks(Number.POSITIVE_INFINITY)).toEqual([]);
  });
});

describe('placing a time', () => {
  it('is a distance, not a share', () => {
    expect(leftPx(2.5, 24)).toBe('600px');
    expect(spanPx(1, 2.5, 24)).toBe('360px');
  });

  it('gives a span that starts where it ends no width', () => {
    expect(spanPx(3, 3, 24)).toBe('0px');
  });

  it('survives a scale that is not usable rather than writing NaN', () => {
    // A missing zoom level reads as a zero scale, and `NaNpx` would be dropped by the browser.
    expect(leftPx(2, Number.NaN)).toBe('0px');
    expect(spanPx(2, 4, Number.NaN)).toBe('0px');
  });
});

describe('barResize', () => {
  // The handle sits in a slot of the bar it resizes, which is the relationship the helper encodes:
  // it finds the bar, and leaves the slot alone.
  const handleInBar = () => {
    const bar = document.createElement('div');
    bar.setAttribute(TRACK_BAR_ATTRIBUTE, '');
    const slot = document.createElement('div');
    const handle = document.createElement('button');
    slot.appendChild(handle);
    bar.appendChild(slot);

    return { bar, slot, handle };
  };

  it('writes the width of the bar the handle sits on, not the handle', () => {
    const { bar, slot, handle } = handleInBar();

    barResize(2, 4, 24).place(handle, 6);

    expect(bar.style.width).toBe('960px');
    expect(slot.style.width).toBe('');
    expect(handle.style.width).toBe('');
  });

  it('puts the bar back to where the span ended when a drag is abandoned', () => {
    const { bar, handle } = handleInBar();
    barResize(2, 4, 24).place(handle, 6);

    barResize(2, 4, 24).restore(handle);

    expect(bar.style.width).toBe('480px');
  });

  it('measures from the span start, which a drag of the end never moves', () => {
    const { bar, handle } = handleInBar();

    barResize(4, 6, 24).place(handle, 8);

    expect(bar.style.width).toBe('960px');
  });

  it('writes nothing for a handle with no bar rather than throwing', () => {
    // The drag only previews; the commit that follows reads the model, not the DOM.
    const orphan = document.createElement('button');

    expect(() => barResize(2, 4, 24).place(orphan, 6)).not.toThrow();
    expect(() => barResize(2, 4, 24).restore(orphan)).not.toThrow();
  });
});

describe('barResizeStart', () => {
  it('moves the left edge of the bar the handle sits on, through its slot', () => {
    const bar = document.createElement('div');
    bar.setAttribute(TRACK_BAR_ATTRIBUTE, '');
    const slot = document.createElement('div');
    const handle = document.createElement('button');
    slot.appendChild(handle);
    bar.appendChild(slot);

    barResizeStart(6, 2, 24).place(handle, 4);

    expect(bar.style.left).toBe('960px');
    expect(bar.style.width).toBe('480px');
    expect(slot.style.left).toBe('');
    expect(slot.style.width).toBe('');
  });
});
