import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SCREEN_1,
  STEP_ENTRY,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BranchId, PlayerId, ScreenId, StepId } from '@hoopers-club/core/plays/engine/index';
import { validatePlay } from '@hoopers-club/core/plays/engine/index';
import { describe, expect, it } from 'vitest';

import {
  addScreen,
  addStep,
  descendantsOf,
  forkBranch,
  moveStep,
  removeBranch,
  removeScreen,
  removeStep,
  renameStep,
  resizeStepStart,
  setScreenDuration,
  setStepDuration,
} from './structure';

const NEW_STEP = 'step-new' as StepId;
const steps = (play: typeof fixturePlay, id = ROOT) =>
  play.branches.find((b) => b.id === id)?.steps ?? [];
const screens = (play: typeof fixturePlay, id = ROOT) =>
  play.branches.find((b) => b.id === id)?.screens ?? [];

describe('addStep', () => {
  it('adds a named step on the branch, in time order', () => {
    const play = addStep(fixturePlay, ROOT, 1, 'Dribble up', NEW_STEP);

    expect(steps(play).map((s) => s.name)).toEqual(['Dribble up', 'Entry pass']);
    expect(validatePlay(play)).toEqual([]);
  });

  it('does not mutate its input', () => {
    const snapshot = structuredClone(fixturePlay);
    addStep(fixturePlay, ROOT, 1, 'Dribble up', NEW_STEP);

    expect(fixturePlay).toEqual(snapshot);
  });

  it('refuses a non-finite, negative or before-fork time', () => {
    expect(addStep(fixturePlay, ROOT, Number.NaN, 'Bad', NEW_STEP)).toEqual(fixturePlay);
    expect(addStep(fixturePlay, ROOT, Infinity, 'Bad', NEW_STEP)).toEqual(fixturePlay);
    expect(addStep(fixturePlay, ROOT, -1, 'Bad', NEW_STEP)).toEqual(fixturePlay);
    expect(addStep(fixturePlay, SWITCH, 1, 'Bad', NEW_STEP)).toEqual(fixturePlay);
  });
});

describe('renameStep and moveStep', () => {
  it('renames a step', () => {
    expect(steps(renameStep(fixturePlay, STEP_ENTRY, 'Skip pass'))[0]?.name).toBe('Skip pass');
  });

  it('moves a step and keeps ascending order', () => {
    // On SWITCH, a leaf branch, so no child bounds the move.
    const first = 'first' as StepId;
    const withTwo = addStep(
      addStep(fixturePlay, SWITCH, 3, 'First', first),
      SWITCH,
      3.5,
      'Later',
      NEW_STEP,
    );
    const play = moveStep(withTwo, first, 3.8);

    expect(steps(play, SWITCH).map((s) => s.id)).toEqual([NEW_STEP, first]);
  });

  it('refuses a non-finite or negative time', () => {
    expect(moveStep(fixturePlay, STEP_ENTRY, Number.NaN)).toEqual(fixturePlay);
    expect(moveStep(fixturePlay, STEP_ENTRY, -1)).toEqual(fixturePlay);
  });

  // SWITCH forks from STEP_ENTRY and its earliest object sits at t = 2.
  it('refuses to move a fork step later than anything its child branch owns', () => {
    expect(moveStep(fixturePlay, STEP_ENTRY, 3)).toEqual(fixturePlay);
  });

  it('allows a fork step to land exactly on its child branch earliest object, and earlier', () => {
    expect(steps(moveStep(fixturePlay, STEP_ENTRY, 2))[0]?.t).toBe(2);
    expect(steps(moveStep(fixturePlay, STEP_ENTRY, 1.5))[0]?.t).toBe(1.5);
    expect(validatePlay(moveStep(fixturePlay, STEP_ENTRY, 1.5))).toEqual([]);
  });

  it('refuses to move a step before the fork of the branch that owns it', () => {
    const own = 'switch-step' as StepId;
    const play = addStep(fixturePlay, SWITCH, 3, 'Own', own);

    expect(moveStep(play, own, 1)).toEqual(play);
    expect(steps(moveStep(play, own, 2), SWITCH).find((s) => s.id === own)?.t).toBe(2);
  });

  it('refuses an unknown step', () => {
    expect(moveStep(fixturePlay, 'ghost' as StepId, 1)).toEqual(fixturePlay);
  });
});

describe('removeStep', () => {
  it('removes an unreferenced step', () => {
    const withStep = addStep(fixturePlay, ROOT, 1, 'Extra', NEW_STEP);

    expect(steps(removeStep(withStep, NEW_STEP)).map((s) => s.id)).toEqual([STEP_ENTRY]);
  });

  it('refuses to remove a step a branch forks from', () => {
    expect(removeStep(fixturePlay, STEP_ENTRY)).toEqual(fixturePlay);
  });
});

describe('addScreen', () => {
  it('adds a screen linking two players', () => {
    const play = addScreen(fixturePlay, ROOT, 1, P2, P1, 'screen-new' as ScreenId);

    expect(
      screens(play).some((s) => s.screenerId === P2 && s.beneficiaryId === P1 && s.t === 1),
    ).toBe(true);
    expect(validatePlay(play)).toEqual([]);
  });

  it('refuses a screener who screens themselves', () => {
    expect(addScreen(fixturePlay, ROOT, 1, P1, P1, 'screen-new' as ScreenId)).toEqual(fixturePlay);
  });

  it('refuses an unknown player', () => {
    const ghost = 'ghost' as PlayerId;

    expect(addScreen(fixturePlay, ROOT, 1, ghost, P1, 'screen-new' as ScreenId)).toEqual(
      fixturePlay,
    );
    expect(addScreen(fixturePlay, ROOT, 1, P1, ghost, 'screen-new' as ScreenId)).toEqual(
      fixturePlay,
    );
  });

  it('refuses a non-finite, negative or before-fork time', () => {
    const id = 'screen-new' as ScreenId;

    expect(addScreen(fixturePlay, ROOT, Number.NaN, P2, P1, id)).toEqual(fixturePlay);
    expect(addScreen(fixturePlay, ROOT, -1, P2, P1, id)).toEqual(fixturePlay);
    expect(addScreen(fixturePlay, SWITCH, 1, P2, P1, id)).toEqual(fixturePlay);
  });
});

describe('setScreenDuration and removeScreen', () => {
  it('sets the duration', () => {
    expect(screens(setScreenDuration(fixturePlay, SCREEN_1, 2.5))[0]?.duration).toBe(2.5);
  });

  it('refuses a non-positive or non-finite duration', () => {
    expect(setScreenDuration(fixturePlay, SCREEN_1, 0)).toEqual(fixturePlay);
    expect(setScreenDuration(fixturePlay, SCREEN_1, -1)).toEqual(fixturePlay);
    expect(setScreenDuration(fixturePlay, SCREEN_1, Number.NaN)).toEqual(fixturePlay);
    expect(setScreenDuration(fixturePlay, SCREEN_1, Infinity)).toEqual(fixturePlay);
  });

  it('removes a screen', () => {
    expect(screens(removeScreen(fixturePlay, SCREEN_1))).toEqual([]);
  });
});

describe('forkBranch', () => {
  it('creates a branch with an empty ball track that forks from the step', () => {
    const id = 'variant' as BranchId;
    const play = forkBranch(fixturePlay, ROOT, STEP_ENTRY, 'Variant', id);
    const created = play.branches.find((b) => b.id === id);

    expect(created?.parentId).toBe(ROOT);
    expect(created?.forkStepId).toBe(STEP_ENTRY);
    expect(created?.tracks).toEqual({ ball: [] });
    expect(validatePlay(play)).toEqual([]);
  });

  it('refuses a fork step that is not on the parent chain', () => {
    expect(
      forkBranch(fixturePlay, ROOT, 'ghost' as StepId, 'Variant', 'variant' as BranchId),
    ).toEqual(fixturePlay);
  });

  it('refuses a duplicate branch id', () => {
    expect(forkBranch(fixturePlay, ROOT, STEP_ENTRY, 'Dup', SWITCH)).toEqual(fixturePlay);
  });
});

describe('removeBranch', () => {
  it('removes the branch and every descendant', () => {
    const grandchild = 'grandchild' as BranchId;
    const withGrandchild = forkBranch(fixturePlay, SWITCH, STEP_ENTRY, 'Deeper', grandchild);

    const play = removeBranch(withGrandchild, SWITCH);

    expect(play.branches.map((b) => b.id)).toEqual([ROOT]);
    expect(validatePlay(play)).toEqual([]);
  });

  it('refuses to remove the root branch', () => {
    expect(removeBranch(fixturePlay, ROOT)).toEqual(fixturePlay);
  });

  it('lists descendants without the branch itself', () => {
    expect(descendantsOf(fixturePlay, ROOT)).toContain(SWITCH);
    expect(descendantsOf(fixturePlay, ROOT)).not.toContain(ROOT);
  });
});

describe('setStepDuration', () => {
  it('sets the duration of the step that owns it', () => {
    const play = setStepDuration(fixturePlay, STEP_ENTRY, 1.5);

    expect(steps(play).find((s) => s.id === STEP_ENTRY)?.duration).toBe(1.5);
  });

  it('refuses a duration that is not a positive number', () => {
    // The caller is a drag, which can land on zero width at the limits of a short play.
    for (const duration of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(setStepDuration(fixturePlay, STEP_ENTRY, duration)).toBe(fixturePlay);
    }
  });

  it('leaves a play without that step untouched', () => {
    expect(setStepDuration(fixturePlay, 'nope' as StepId, 1)).toBe(fixturePlay);
  });

  it('caps nothing itself: the view owns the bounds', () => {
    // The handle already knows the next step and the play's length, and validatePlay reports a
    // window that overruns either. Capping here too would be a second, divergent rule.
    const play = setStepDuration(fixturePlay, STEP_ENTRY, 99);

    expect(steps(play).find((s) => s.id === STEP_ENTRY)?.duration).toBe(99);
  });
});

describe('resizeStepStart', () => {
  const entry = (play: typeof fixturePlay) => steps(play).find((s) => s.id === STEP_ENTRY);

  it('moves the start and makes the duration what is left before the end', () => {
    const play = resizeStepStart(fixturePlay, STEP_ENTRY, 1.5, 4);

    expect(entry(play)?.t).toBe(1.5);
    expect(entry(play)?.duration).toBeCloseTo(2.5, 9);
  });

  it('keeps the end where it was when the start moves later', () => {
    // A step no branch forks from, which the model lets move anywhere above its floor.
    const free = setStepDuration(
      addStep(fixturePlay, ROOT, 1, 'Dribble up', NEW_STEP),
      NEW_STEP,
      2,
    );
    const play = resizeStepStart(free, NEW_STEP, 2.5, 3);
    const moved = steps(play).find((s) => s.id === NEW_STEP);

    expect(moved?.t).toBe(2.5);
    expect((moved?.t ?? 0) + (moved?.duration ?? 0)).toBeCloseTo(3, 9);
  });

  it('refuses a start past the ceiling of a step a branch forks from, leaving its duration alone', () => {
    // The fixture's step is the one the switch branch forks from, which stops it at that branch's
    // first keyframe: `moveStep` refuses, and the duration must not change with a start that did not.
    const before = setStepDuration(fixturePlay, STEP_ENTRY, 1);
    const after = resizeStepStart(before, STEP_ENTRY, 3, 4);

    expect(after).toBe(before);
    expect(entry(after)?.duration).toBe(1);
  });

  it('refuses a window with no length, and writes nothing', () => {
    for (const end of [2, 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(resizeStepStart(fixturePlay, STEP_ENTRY, 2, end)).toBe(fixturePlay);
    }
    expect(resizeStepStart(fixturePlay, STEP_ENTRY, Number.NaN, 4)).toBe(fixturePlay);
  });

  it('refuses a start the step could not be retimed to, leaving its duration alone', () => {
    const before = setStepDuration(fixturePlay, STEP_ENTRY, 1);
    // Before time zero a branch has no step: `moveStep` refuses, and the duration must not change
    // with a start that did not.
    const after = resizeStepStart(before, STEP_ENTRY, -1, 4);

    expect(after).toBe(before);
    expect(entry(after)?.duration).toBe(1);
  });

  it('leaves a play without that step untouched', () => {
    expect(resizeStepStart(fixturePlay, 'nope' as StepId, 1, 4)).toBe(fixturePlay);
  });

  it('does not mutate its input', () => {
    const snapshot = structuredClone(fixturePlay);
    resizeStepStart(fixturePlay, STEP_ENTRY, 1.5, 4);

    expect(fixturePlay).toEqual(snapshot);
  });
});
