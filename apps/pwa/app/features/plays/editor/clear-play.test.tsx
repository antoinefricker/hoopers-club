import { fixturePlay } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PlayEditor } from './play-editor';
import { enterEditMode, readProbe, renderEditor } from './test-utils/render-editor';

const renderView = async () => {
  renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
  await enterEditMode();
};

const askToClear = () => userEvent.click(screen.getByRole('button', { name: 'Vider' }));

describe('clearing a system', () => {
  it('asks first, and changes nothing while the coach is still deciding', async () => {
    await renderView();
    await askToClear();

    expect(
      await screen.findByRole('alertdialog', { name: 'Vider le dessin ?' }),
    ).toBeInTheDocument();
    expect(readProbe().play.players).toHaveLength(fixturePlay.players.length);
  });

  it('changes nothing when the confirmation is dismissed', async () => {
    await renderView();
    await askToClear();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }));

    const { play } = readProbe();
    expect(play.players).toHaveLength(fixturePlay.players.length);
    expect(play.branches).toHaveLength(fixturePlay.branches.length);
  });

  it('empties the court once the coach confirms, and keeps the system itself', async () => {
    await renderView();
    await askToClear();
    await userEvent.click(screen.getByRole('button', { name: 'Tout effacer' }));

    const { play } = readProbe();
    expect(play.players).toEqual([]);
    expect(play.branches).toHaveLength(1);
    expect(play.branches[0]?.steps).toEqual([]);
    // Still the same system: the id and the name are the ones it had.
    expect(play.id).toBe(fixturePlay.id);
    expect(play.name).toBe(fixturePlay.name);
    expect(play.rootBranchId).toBe(fixturePlay.rootBranchId);
  });

  it('leaves the court drawable rather than pointing at a branch that is gone', async () => {
    await renderView();
    await askToClear();
    await userEvent.click(screen.getByRole('button', { name: 'Tout effacer' }));

    // Nothing remounts — the play id never changed — so the branch on screen is put back by
    // hand. If it were not, resolving a branch that no longer exists would throw.
    expect(screen.getByRole('img', { name: /Schéma du système/ })).toBeInTheDocument();
    expect(screen.queryAllByTestId('token')).toHaveLength(0);
  });

  it('offers no clearing while watching', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });

    expect(screen.getByRole('button', { name: 'Mode édition' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vider' })).not.toBeInTheDocument();
  });
});
