import type { Play } from '@hoopers-club/core/plays/engine/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { useHiddenEntitiesContext } from '../view/use-hidden-entities-context';
import { PlayEditor } from './play-editor';
import {
  enterEditMode,
  LivePlayback,
  readProbe,
  renderEditor,
  trackOf,
} from './test-utils/render-editor';
import { B2, B3, P1, P2, ROOT, threeBalls } from './test-utils/several-balls';
import { stubViewportWidth } from './test-utils/viewport';
import { Timeline } from './timeline';

beforeEach(() => stubViewportWidth(1440));

const rowFor = (entityId: string) => screen.getByTestId(`timeline-row-${entityId}`);
const rowIds = () =>
  screen
    .getAllByTestId(/^timeline-row-/)
    .map((r) => r.getAttribute('data-testid')?.replace('timeline-row-', ''));
const nameOf = (entityId: string) => screen.getByTestId(`row-name-${entityId}`);
const ballToken = (id: string) =>
  document.querySelector(`[data-testid="ball-token"][data-token-of="${id}"]`);
const ballPaths = (id: string) =>
  document.querySelectorAll(`[data-testid="ball-path"][data-ball-id="${id}"]`);

const openRowMenu = async (entityId: string) => {
  await userEvent.click(within(rowFor(entityId)).getByRole('button', { name: /^Actions pour/ }));

  return within(await screen.findByTestId(`row-menu-${entityId}`));
};

const renderView = async (play: Play = threeBalls) => {
  renderEditor(play, <PlayEditor />, { wrapPlayback: false });
  await enterEditMode();
};

describe('one timeline row per ball', () => {
  it('gives every ball its own row, the balls first by default', () => {
    renderEditor(threeBalls, <Timeline />);

    expect(rowIds()).toEqual(['ball', B2, B3, P1, P2]);
  });

  it('calls the first ball « Ballon » and the next ones by their number', () => {
    renderEditor(threeBalls, <Timeline />);

    expect(nameOf('ball')).toHaveTextContent('Ballon');
    expect(nameOf(B2)).toHaveTextContent('Ballon 2');
    expect(nameOf(B3)).toHaveTextContent('Ballon 3');
  });

  it('calls a renamed ball by its name', () => {
    renderEditor(
      {
        ...threeBalls,
        balls: threeBalls.balls?.map((b) => (b.id === B2 ? { ...b, label: 'Rouge' } : b)),
      },
      <Timeline />,
    );

    expect(nameOf(B2)).toHaveTextContent('Rouge');
  });

  it('follows the row order of the play, balls and players mixed', () => {
    renderEditor({ ...threeBalls, rowOrder: [P1, B2, P2, 'ball', B3] }, <Timeline />);

    expect(rowIds()).toEqual([P1, B2, P2, 'ball', B3]);
  });

  it('shows no ball row for a play with no ball', () => {
    renderEditor({ ...threeBalls, balls: [] }, <Timeline />);

    expect(rowIds()).toEqual([P1, P2]);
  });

  it("reads each ball's possession and flights from that ball's own keyframes", () => {
    renderEditor(threeBalls, <Timeline />);

    // B3: held by P2 from 0 to 1, then shot to the court at 1.5.
    const third = within(rowFor(B3));
    expect(third.getAllByTestId(/^possession-/).map((b) => b.dataset['testid'])).toEqual([
      'possession-0',
    ]);
    expect(third.getByTestId('possession-0')).toHaveTextContent('Attaque 2');
    expect(third.getAllByTestId(/^flight-/).map((f) => f.textContent)).toEqual(['Tir']);

    // B2 rolls loose from one point to another: nobody holds it, nobody shot it.
    expect(within(rowFor(B2)).queryAllByTestId(/^(possession|flight)-/)).toHaveLength(0);

    // The first ball is the fixture's, unchanged by the others.
    const first = within(rowFor('ball'));
    expect(first.getAllByTestId(/^possession-/)).toHaveLength(2);
    expect(first.getAllByTestId(/^flight-/).map((f) => f.textContent)).toEqual(['Passe']);
  });

  it('draws a dribble on the row of a player who moves holding any ball', () => {
    renderEditor(threeBalls, <Timeline />);

    // P2 moves from 0 to 2 holding B3 until 1, then from 2 holding the first ball.
    expect(
      within(rowFor(P2))
        .getAllByTestId(/^dribble-/)
        .map((d) => d.dataset['testid']),
    ).toEqual(['dribble-0', 'dribble-2']);
    expect(
      within(rowFor(P1))
        .getAllByTestId(/^dribble-/)
        .map((d) => d.dataset['testid']),
    ).toEqual(['dribble-0']);
  });
});

describe('the keyframe markers of a ball row', () => {
  it('name the ball they belong to', () => {
    renderEditor(threeBalls, <Timeline />);

    const marker = (entityId: string, name: string) =>
      within(screen.getByTestId(`timeline-track-${entityId}`)).getByRole('button', { name });
    expect(marker('ball', 'Ballon tenu à 0 s')).toBeInTheDocument();
    expect(marker(B2, 'Ballon 2 libre à 0 s')).toBeInTheDocument();
    expect(marker(B3, 'Ballon 3 tenu à 0 s')).toBeInTheDocument();
  });
});

describe('the controls of a ball row', () => {
  it('has a drag handle named after the ball, as a player row does', () => {
    renderEditor(threeBalls, <Timeline />);

    expect(
      within(rowFor(B2)).getByRole('button', { name: 'Réordonner Ballon 2' }),
    ).toBeInTheDocument();
    expect(within(rowFor('ball')).getByRole('button', { name: 'Réordonner Ballon' })).toBeVisible();
  });

  it('offers « Renommer » and « Supprimer » in its menu', async () => {
    await renderView();

    const menu = await openRowMenu(B2);

    expect(menu.getByRole('menuitem', { name: 'Renommer Ballon 2' })).toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: 'Supprimer Ballon 2' })).toBeInTheDocument();
    expect(menu.queryByRole('menuitem', { name: /^Retirer le joueur/ })).not.toBeInTheDocument();
  });
});

describe('renaming a ball from its row', () => {
  const openRename = async (entityId: string) => {
    const menu = await openRowMenu(entityId);
    await userEvent.click(menu.getByRole('menuitem', { name: /^Renommer/ }));

    return screen.getByRole('textbox', { name: 'Nom' });
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

  it('opens a dialog titled for a ball, offering its number as the placeholder', async () => {
    await renderView();

    const field = await openRename(B2);

    expect(screen.getByRole('dialog', { name: 'Renommer le ballon' })).toBeInTheDocument();
    expect(field).toHaveAttribute('placeholder', 'Ballon 2');
  });

  it('writes the name onto the ball and shows it on the row', async () => {
    await renderView();

    await userEvent.type(await openRename(B2), 'Rouge');
    await save();

    expect(readProbe().play.balls?.find((b) => b.id === B2)?.label).toBe('Rouge');
    expect(readProbe().play.players.every((p) => p.label === undefined)).toBe(true);
    await waitFor(() => expect(nameOf(B2)).toHaveTextContent('Rouge'));
  });

  it('takes the name back when the field is cleared', async () => {
    await renderView({
      ...threeBalls,
      balls: threeBalls.balls?.map((b) => (b.id === B2 ? { ...b, label: 'Rouge' } : b)),
    });

    const field = await openRename(B2);
    expect(field).toHaveValue('Rouge');
    await userEvent.clear(field);
    await save();

    expect(readProbe().play.balls?.find((b) => b.id === B2)).toEqual({ id: B2, number: 2 });
    await waitFor(() => expect(nameOf(B2)).toHaveTextContent('Ballon 2'));
  });
});

describe('removing a ball from its row', () => {
  const askToRemove = async (entityId: string) => {
    const menu = await openRowMenu(entityId);
    await userEvent.click(menu.getByRole('menuitem', { name: /^Supprimer/ }));

    return within(await screen.findByRole('alertdialog'));
  };

  it('asks first, and leaves the ball alone when cancelled', async () => {
    await renderView();

    const dialog = await askToRemove(B2);
    expect(dialog.getByText('Supprimer Ballon 2 ?')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Annuler' }));

    expect(readProbe().play.balls?.map((b) => b.id)).toEqual(['ball', B2, B3]);
  });

  it('confirms with the light destructive button', async () => {
    await renderView();

    const dialog = await askToRemove(B2);

    expect(dialog.getByRole('button', { name: 'Supprimer' })).toHaveClass('bg-destructive/10');
  });

  it('removes the ball, its track and its row once confirmed', async () => {
    await renderView();

    const dialog = await askToRemove(B2);
    await userEvent.click(dialog.getByRole('button', { name: 'Supprimer' }));

    const play = readProbe().play;
    expect(play.balls?.map((b) => b.id)).toEqual(['ball', B3]);
    expect(trackOf(play, ROOT, B2)).toEqual([]);
    await waitFor(() => expect(screen.queryByTestId(`timeline-row-${B2}`)).toBeNull());
    expect(ballToken(B2)).toBeNull();
  });

  it('does not keep the removed ball selected', async () => {
    await renderView();
    await userEvent.click(screen.getByTestId(`row-gutter-${B2}`));
    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: B2 });

    const dialog = await askToRemove(B2);
    await userEvent.click(dialog.getByRole('button', { name: 'Supprimer' }));

    expect(readProbe().selection).toBeNull();
  });

  it('does not keep the removed ball hidden', async () => {
    // The set of hidden entities is not drawn anywhere once the row is gone, so it is read here.
    function HiddenProbe() {
      const { hidden } = useHiddenEntitiesContext();

      return <output data-testid="hidden">{[...hidden].sort().join(',')}</output>;
    }
    renderEditor(
      threeBalls,
      <LivePlayback>
        <Timeline />
        <HiddenProbe />
      </LivePlayback>,
      { wrapPlayback: false, mode: 'edit' },
    );
    await userEvent.click(within(rowFor(B2)).getByRole('button', { name: 'Masquer Ballon 2' }));
    await userEvent.click(within(rowFor(B3)).getByRole('button', { name: 'Masquer Ballon 3' }));
    expect(screen.getByTestId('hidden')).toHaveTextContent([B2, B3].sort().join(','));

    const dialog = await askToRemove(B2);
    await userEvent.click(dialog.getByRole('button', { name: 'Supprimer' }));

    await waitFor(() => expect(screen.queryByTestId(`timeline-row-${B2}`)).toBeNull());
    expect(screen.getByTestId('hidden').textContent).toBe(B3);
  });
});

describe('a ball row and the court', () => {
  it('selects the ball token from its row, for any ball', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId(`row-gutter-${B2}`));

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: B2 });
    expect(rowFor(B2)).toHaveAttribute('data-selected', 'true');
    expect(ballToken(B2)).toHaveAttribute('data-selected', 'true');
    expect(ballToken('ball')).not.toHaveAttribute('data-selected');
  });

  it('marks the row of a ball selected on the court', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId(`edit-token-${B3}`));

    expect(rowFor(B3)).toHaveAttribute('data-selected', 'true');
    expect(rowFor('ball')).not.toHaveAttribute('data-selected');
  });

  it("hides the second ball and its path through its row's eye, and only that ball", async () => {
    await renderView();
    expect(ballToken(B2)).not.toBeNull();
    expect(ballPaths(B2).length).toBeGreaterThan(0);

    await userEvent.click(within(rowFor(B2)).getByRole('button', { name: 'Masquer Ballon 2' }));

    expect(ballToken(B2)).toBeNull();
    expect(ballPaths(B2)).toHaveLength(0);
    expect(ballToken('ball')).not.toBeNull();
    expect(ballToken(B3)).not.toBeNull();
    expect(screen.getByTestId(`timeline-row-${B2}`)).toBeInTheDocument();
  });
});
