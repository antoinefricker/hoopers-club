import { fixturePlay, ROOT, SWITCH } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BallId, Play } from '@hoopers-club/core/plays/engine/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { PlayEditor } from './play-editor';
import {
  branchButton,
  enterEditMode,
  leaveEditMode,
  readProbe,
  renderEditor,
} from './test-utils/render-editor';
import { stubViewportWidth } from './test-utils/viewport';

beforeEach(() => stubViewportWidth(1440));

const openAddMenu = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Ajouter' }));

  // By role, not by test id: the three are `menuitem`s inside a `menu`, which is what makes
  // them reachable with the arrow keys and dismissible with Escape.
  return within(await screen.findByRole('menu'));
};
const players = () => readProbe().play.players;
const stepsOfRoot = () => readProbe().play.branches.find((b) => b.id === ROOT)?.steps ?? [];

describe('the add menu', () => {
  it('is offered in edit mode only', async () => {
    // Its three actions all write to the play, and the transport it sits in is rendered while
    // playing too.
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    expect(screen.queryByRole('button', { name: 'Ajouter' })).not.toBeInTheDocument();

    await enterEditMode();
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeInTheDocument();

    await leaveEditMode();
    expect(screen.queryByRole('button', { name: 'Ajouter' })).not.toBeInTheDocument();
  });

  it('gathers the three things a coach adds', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    const menu = await openAddMenu();

    expect(menu.getByRole('menuitem', { name: 'Ajouter une étape' })).toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: 'Ajouter un attaquant' })).toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: 'Ajouter un défenseur' })).toBeInTheDocument();
  });

  it('adds a step at the playhead, named after how many there are', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    const before = stepsOfRoot().length;

    await userEvent.click(
      (await openAddMenu()).getByRole('menuitem', { name: 'Ajouter une étape' }),
    );

    expect(stepsOfRoot()).toHaveLength(before + 1);
    expect(stepsOfRoot().map((s) => s.name)).toContain(`Étape ${before + 1}`);
    expect(stepsOfRoot().every((s) => Number.isFinite(s.t))).toBe(true);
  });

  it('adds a player to either team', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    const before = players().length;

    await userEvent.click(
      (await openAddMenu()).getByRole('menuitem', { name: 'Ajouter un attaquant' }),
    );
    expect(players()).toHaveLength(before + 1);
    expect(players().at(-1)?.team).toBe('offense');

    await userEvent.click(
      (await openAddMenu()).getByRole('menuitem', { name: 'Ajouter un défenseur' }),
    );
    expect(players()).toHaveLength(before + 2);
    expect(players().at(-1)?.team).toBe('defense');
  });

  it('adds no step before the fork of a child branch, and says nothing', async () => {
    // Moved with the control it exercises. The playhead is put at 0 and SWITCH forks at 2, so the
    // mutation refuses; nothing tells the coach. Recorded in limitations.md.
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    // Through the app's own menu: PlayView owns the playback provider, so a test helper that
    // needs it cannot sit beside PlayView as a sibling.
    await userEvent.click(await branchButton('Defence switches'));
    // Picking a variant puts the playhead at its fork, so step back before it.
    await userEvent.click(screen.getByRole('button', { name: 'Étape précédente' }));
    const stepsOfSwitch = () => readProbe().play.branches.find((b) => b.id === SWITCH)?.steps ?? [];

    await userEvent.click(
      (await openAddMenu()).getByRole('menuitem', { name: 'Ajouter une étape' }),
    );

    expect(stepsOfSwitch()).toHaveLength(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes itself once something is added, and on Escape', async () => {
    // Both come from Menu rather than from anything written here; a Popover of buttons had
    // neither, and the close had to be fired by hand on every item.
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    await userEvent.click(
      (await openAddMenu()).getByRole('menuitem', { name: 'Ajouter un attaquant' }),
    );
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

    await openAddMenu();
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('leaves none of the three where they used to live', async () => {
    // One menu, one place. Two ways to add a player is one more than anyone needs to learn.
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    for (const name of ['Ajouter une étape', 'Ajouter un attaquant', 'Ajouter un défenseur']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  describe('the ball entry', () => {
    const BALL_ENTRY = 'Ajouter un ballon';
    const balls = () => readProbe().play.balls ?? [];

    it('adds one ball, numbered after the others, with its row first', async () => {
      renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
      await enterEditMode();

      await userEvent.click((await openAddMenu()).getByRole('menuitem', { name: BALL_ENTRY }));

      const [first, added] = balls();
      expect(first).toEqual({ id: 'ball', number: 1 });
      expect(added?.number).toBe(2);
      // Minted like a player id, with the prefix that makes it a ball.
      expect(added?.id).toMatch(/^ball-[0-9a-f-]{36}$/);
      expect(readProbe().play.rowOrder?.[0]).toBe(added?.id);
      expect(document.querySelectorAll('[data-testid="ball-token"]')).toHaveLength(2);
    });

    it('adds a new ball at each press', async () => {
      renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
      await enterEditMode();

      await userEvent.click((await openAddMenu()).getByRole('menuitem', { name: BALL_ENTRY }));
      await userEvent.click((await openAddMenu()).getByRole('menuitem', { name: BALL_ENTRY }));

      expect(balls().map((b) => b.number)).toEqual([1, 2, 3]);
      expect(new Set(balls().map((b) => b.id)).size).toBe(3);
    });

    it('is disabled at twelve balls, and says why', async () => {
      const full: Play = {
        ...fixturePlay,
        balls: Array.from({ length: 12 }, (_, index) => ({
          id: (index === 0 ? 'ball' : `ball-${index + 1}`) as BallId,
          number: index + 1,
        })),
      };
      renderEditor(full, <PlayEditor />, { wrapPlayback: false });
      await enterEditMode();

      const entry = (await openAddMenu()).getByRole('menuitem', { name: BALL_ENTRY });
      expect(entry).toHaveAttribute('aria-disabled', 'true');
      await userEvent.hover(entry);
      expect(
        (await screen.findAllByText('Un système compte au plus 12 ballons.')).length,
      ).toBeGreaterThan(0);

      await userEvent.click(entry);
      expect(balls()).toHaveLength(12);
    });
  });
});
