import { fixturePlay } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { fullCourtViewBox, halfCourtViewBox } from '../view/geometry/court';
import { PlayEditor } from './play-editor';
import { branchMenu, enterEditMode, readProbe, renderEditor } from './test-utils/render-editor';
import { playheadTime } from './test-utils/transport';

const renderView = async () => {
  renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
  await enterEditMode();
};

const openDialog = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Actions sur le dessin' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Réinitialiser' }));

  return screen.getByRole('dialog');
};

describe('the mode button', () => {
  it('offers only the mode the coach is not in, and announces its shortcut', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    const toEdit = screen.getByRole('button', { name: 'Mode édition' });

    expect(toEdit).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+E');
    expect(screen.queryByRole('button', { name: 'Mode lecture' })).not.toBeInTheDocument();

    await userEvent.click(toEdit);

    expect(screen.getByRole('button', { name: 'Mode lecture' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mode édition' })).not.toBeInTheDocument();
  });

  it('keeps the drawing tools out of the way while watching', () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });

    expect(screen.queryByRole('button', { name: 'Actions sur le dessin' })).not.toBeInTheDocument();
  });
});

describe('the reset dialog', () => {
  it('warns that the open drawing will be replaced', async () => {
    await renderView();
    await openDialog();

    expect(screen.getByText(/sera remplacé/)).toBeInTheDocument();
  });

  it('changes nothing when it is cancelled', async () => {
    await renderView();
    const dialog = await openDialog();
    await userEvent.click(screen.getByRole('radio', { name: '3 contre 3' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    expect(readProbe().play.id).toBe(fixturePlay.id);
  });

  it('replaces the drawing with the court and the lineup asked for, and keeps the name', async () => {
    await renderView();
    const dialog = await openDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Demi-terrain FIBA' }));
    await userEvent.click(screen.getByRole('radio', { name: '3 contre 3' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Réinitialiser' }));

    const { play } = readProbe();
    expect(play.name).toBe(fixturePlay.name);
    expect(play.extent).toBe('half');
    expect(play.players).toHaveLength(6);
    expect(play.duration).toBe(8);
  });

  it('draws the half the new drawing declares', async () => {
    await renderView();
    const dialog = await openDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Demi-terrain FIBA' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Réinitialiser' }));

    const viewBox = screen.getByRole('img', { name: /Schéma du système/ }).getAttribute('viewBox');
    expect(viewBox).toBe(halfCourtViewBox('fiba', 'right'));
    expect(viewBox).not.toBe(fullCourtViewBox('fiba'));
  });

  it('draws a play that declares no extent on the whole floor', () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });

    expect(screen.getByRole('img', { name: /Schéma du système/ })).toHaveAttribute(
      'viewBox',
      fullCourtViewBox('fiba'),
    );
  });
});

describe('replacing the drawing while a variant is open and the clock has moved', () => {
  it('comes up on its own root with the playhead back at zero', async () => {
    // The guard is `PlayEditor`'s `key={play.id}` on the playback provider. Without it the clock
    // and the selected branch outlive the play they pointed into, and the next resolve is handed
    // a branch id the new system has never heard of.
    await renderView();
    await userEvent.click((await branchMenu()).getByRole('button', { name: 'Defence switches' }));
    await userEvent.click(screen.getByRole('button', { name: 'Étape suivante' }));
    expect(playheadTime()).toBeGreaterThan(0);

    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Réinitialiser' }));

    const { play } = readProbe();
    expect(play.branches).toHaveLength(1);
    expect(play.rootBranchId).toBe(play.branches[0]?.id);
    expect(playheadTime()).toBe(0);
  });
});
