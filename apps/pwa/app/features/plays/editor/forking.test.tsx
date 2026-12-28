import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { Play, StepId } from '@hoopers-club/core/plays/engine/index';
import { validatePlay } from '@hoopers-club/core/plays/engine/index';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setKeyframe } from './mutations';
import { PlayEditor } from './play-editor';
import {
  branchButton,
  branchMenu,
  dragElement,
  enterEditMode,
  readProbe,
  renderEditor,
  trackOf,
} from './test-utils/render-editor';
import { playheadTime } from './test-utils/transport';
import { stubViewportWidth } from './test-utils/viewport';
import { spanPx } from './timeline-geometry';
import { ZOOM_LEVELS } from './timeline-scale';

const STEP_LATE = 'step-late' as StepId;

// Two steps on the root, so a variant forked from the WRONG one is distinguishable.
const twoSteps: Play = {
  ...fixturePlay,
  branches: fixturePlay.branches.map((b) =>
    b.id === ROOT ? { ...b, steps: [...b.steps, { id: STEP_LATE, t: 3, name: 'Late cut' }] } : b,
  ),
};

beforeEach(() => {
  stubViewportWidth(1440);
});
afterEach(() => vi.restoreAllMocks());

describe('forking a branch', () => {
  it('creates a variant with empty tracks from the chosen step, and selects it', async () => {
    renderEditor(twoSteps, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    await userEvent.click(await branchButton('Bifurquer à partir de Base'));
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Bifurquer à partir de l’étape' }),
      'Late cut',
    );
    await userEvent.click(screen.getByRole('textbox', { name: 'Nom de la variante' }));
    await userEvent.keyboard('Weak side');
    await userEvent.click(screen.getByRole('button', { name: 'Créer' }));

    const play = readProbe().play;
    expect(play.branches).toHaveLength(twoSteps.branches.length + 1);
    const created = play.branches.find((b) => b.name === 'Weak side');
    expect(created?.tracks).toEqual({});
    expect(created?.parentId).toBe(ROOT);
    expect(created?.forkStepId).toBe(STEP_LATE);
    expect(validatePlay(play)).toEqual([]);
    // The coach lands in what they just made.
    expect(await branchButton('Weak side')).toHaveAttribute('aria-current', 'true');
    expect(await branchButton('Base')).not.toHaveAttribute('aria-current');
  });

  it('does not create a variant without a name', async () => {
    renderEditor(twoSteps, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    await userEvent.click(await branchButton('Bifurquer à partir de Base'));

    expect(screen.getByRole('button', { name: 'Créer' })).toBeDisabled();
  });

  it('keeps the root delete button, disabled, and tells why on hover', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    const root = await branchButton('Supprimer Base');
    expect(root).toHaveAttribute('aria-disabled', 'true');
    await userEvent.hover(root);
    expect(
      (await screen.findAllByText('La base ne peut pas être supprimée.')).length,
    ).toBeGreaterThan(0);

    // Clicking it does not open the confirmation.
    await userEvent.click(root);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await branchButton('Supprimer Defence switches')).not.toHaveAttribute('aria-disabled');
  });

  it('keeps the fork button, disabled, on a branch without a step', async () => {
    const noSteps: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.filter((b) => b.id === ROOT).map((b) => ({ ...b, steps: [] })),
    };
    renderEditor(noSteps, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    const fork = await branchButton('Bifurquer à partir de Base');
    expect(fork).toHaveAttribute('aria-disabled', 'true');
    await userEvent.hover(fork);
    expect(
      (await screen.findAllByText(/aucune étape à partir de laquelle bifurquer/)).length,
    ).toBeGreaterThan(0);

    await userEvent.click(fork);
    expect(screen.queryByRole('dialog', { name: 'Créer une variante' })).not.toBeInTheDocument();
  });

  it('offers no fork or delete action outside edit mode', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });

    const branches = await branchMenu();
    expect(
      branches.queryByRole('button', { name: /^Bifurquer à partir de/ }),
    ).not.toBeInTheDocument();
    expect(branches.queryByRole('button', { name: /^Supprimer / })).not.toBeInTheDocument();
  });

  it('falls back to the root when the selected branch is deleted', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    await userEvent.click(await branchButton('Defence switches'));

    await userEvent.click(await branchButton('Supprimer Defence switches'));
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer' }));

    expect(readProbe().play.branches.some((b) => b.id === SWITCH)).toBe(false);
    expect(await branchButton('Base')).toHaveAttribute('aria-current', 'true');
  });
});

describe('the pre-fork lock', () => {
  it('dims exactly the region before the fork on a child branch', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    await userEvent.click(await branchButton('Defence switches'));

    // Forks at t = 2, so the mask covers the first two seconds of the axis — a distance at the
    // timeline's scale, not a share of the panel.
    expect(screen.getByTestId('pre-fork-mask').style.width).toBe(
      spanPx(0, 2, ZOOM_LEVELS[0] ?? 24),
    );
  });

  it('shows no mask on the root branch', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    expect(screen.queryByTestId('pre-fork-mask')).not.toBeInTheDocument();
  });

  it('leaves the markers before the fork undraggable', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    await userEvent.click(await branchButton('Defence switches'));

    // P2's marker at the fork instant is inherited: it renders, but carries no drag handle.
    const inherited = within(screen.getByTestId(`timeline-row-${P2}`)).getAllByRole('button', {
      name: /^Position à/,
    });
    const [first] = inherited;
    expect(first).toHaveAttribute('data-inherited', 'true');
    const before = readProbe().play;
    await dragElement(first as HTMLElement);

    expect(readProbe().play).toEqual(before);
    expect((first as HTMLElement).style.touchAction).not.toBe('none');
  });

  it('refuses a keyframe written before the fork even if the UI is bypassed', () => {
    // The guard that matters is in the mutation, not the mask: a presentation bug must not be
    // able to produce `keyframe-before-fork`.
    const written = setKeyframe(fixturePlay, SWITCH, P1, 0.5, { x: 1, y: 1 });

    expect(written).toEqual(fixturePlay);
    expect(trackOf(written, SWITCH, P1).some((k) => k.t === 0.5)).toBe(false);
  });
});

// P1 is the only entity that runs to t = 4, so retiming its last keyframe shortens the play.
const shortenable: Play = {
  ...fixturePlay,
  branches: fixturePlay.branches
    .filter((b) => b.id === ROOT)
    .map((b) => ({
      ...b,
      tracks: {
        ...b.tracks,
        [P2]: (b.tracks[P2] ?? []).filter((k) => k.t <= 2),
        ball: (b.tracks.ball ?? []).filter((k) => k.t <= 2),
      },
    })),
};

describe('shortening a play', () => {
  it('clamps the playhead when retiming moves the last keyframe earlier', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const marker = this.tagName === 'BUTTON';
      const width = marker ? 0 : 1200;

      return {
        left: 0,
        width,
        right: width,
        top: 0,
        bottom: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      };
    });
    renderEditor(shortenable, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    const markers = within(screen.getByTestId(`timeline-row-${P1}`)).getAllByRole('button', {
      name: /^Position à/,
    });
    const last = markers.at(-1);
    if (last === undefined) throw new Error('expected a last marker');

    // Selecting a marker seeks to it: the playhead is now at the end.
    await userEvent.click(last);
    expect(playheadTime()).toBe(4);

    await dragElement(last);

    const longest = Math.max(...trackOf(readProbe().play, ROOT, P1).map((k) => k.t));
    expect(longest).toBeLessThan(4);
    expect(playheadTime()).toBeLessThanOrEqual(longest);
  });
});
