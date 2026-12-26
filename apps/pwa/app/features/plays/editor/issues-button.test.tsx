import { fixturePlay, P1, ROOT, SWITCH } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { Play, PlayerId } from '@hoopers-club/core/plays/engine/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { usePlaybackContext } from '../view/use-playback-context';
import { IssuesButton } from './issues-button';
import { readProbe, renderEditor } from './test-utils/render-editor';

// A ball attached to a player who is not in `players`: exactly one `unknown-player-reference`.
const danglingBall: Play = {
  ...fixturePlay,
  branches: fixturePlay.branches.map((b) =>
    b.id === ROOT
      ? { ...b, tracks: { ...b.tracks, ball: [{ t: 0, attachedTo: 'ghost' as PlayerId }] } }
      : b,
  ),
};

// A screen that names an unknown player: its issue carries the screen's id, which selects nothing.
const danglingScreen: Play = {
  ...fixturePlay,
  branches: fixturePlay.branches.map((b) =>
    b.id === ROOT
      ? { ...b, screens: b.screens.map((sc) => ({ ...sc, screenerId: 'ghost' as PlayerId })) }
      : b,
  ),
};

// A duplicated player id: the issue's entityId is that player, so its row is actionable.
const duplicatePlayer: Play = {
  ...fixturePlay,
  players: [...fixturePlay.players, ...fixturePlay.players.slice(0, 1)],
};

// A keyframe on the variant before its fork (t = 2): the issue carries the variant's branch id.
const keyframeBeforeFork: Play = {
  ...fixturePlay,
  branches: fixturePlay.branches.map((b) =>
    b.id === SWITCH
      ? { ...b, tracks: { ...b.tracks, [P1]: [{ t: 1, position: { x: 6, y: 9 } }] } }
      : b,
  ),
};

function ShownBranch() {
  const { branchId } = usePlaybackContext();

  return <output data-testid="shown-branch">{branchId}</output>;
}

describe('IssuesButton', () => {
  const openMenu = () => userEvent.click(screen.getByRole('button', { name: /Problèmes/ }));

  it('reports nothing for a valid play: disabled, named for none, and no mark', () => {
    renderEditor(fixturePlay, <IssuesButton />);

    expect(screen.getByRole('button', { name: 'Problèmes (0)' })).toBeDisabled();
    expect(screen.queryByTestId('issue-count')).not.toBeInTheDocument();
  });

  it('opens no menu while it is disabled', async () => {
    renderEditor(fixturePlay, <IssuesButton />);

    await openMenu();

    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('writes the number of issues on the mark, and is enabled', () => {
    renderEditor(danglingBall, <IssuesButton />);

    expect(screen.getByTestId('issue-count')).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Problèmes (1)' })).toBeEnabled();
  });

  it('is closed by default so it never blocks editing', () => {
    renderEditor(danglingBall, <IssuesButton />);

    expect(screen.getByRole('button', { name: /Problèmes/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('lists each issue message once opened', async () => {
    renderEditor(danglingBall, <IssuesButton />);

    await openMenu();

    expect(await screen.findAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem')).toHaveTextContent(/ghost/);
    expect(screen.getByRole('button', { name: /Problèmes/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('closes on a second press of the button', async () => {
    renderEditor(danglingBall, <IssuesButton />);
    await openMenu();
    await screen.findByRole('listitem');

    await openMenu();

    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
  });

  it('closes on Escape', async () => {
    renderEditor(danglingBall, <IssuesButton />);
    await openMenu();
    await screen.findByRole('listitem');

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
  });

  it('draws the ids of a message as code, without the marks around them', async () => {
    renderEditor(duplicatePlayer, <IssuesButton />);
    await openMenu();

    const row = await screen.findByRole('button', { name: /Identifiant de joueur en double/ });

    expect(row).toHaveTextContent('Identifiant de joueur en double : Attaque 1 (p1)');
    expect(within(row).getByText(P1).tagName).toBe('CODE');
  });

  it('selects the player a row names, and closes', async () => {
    renderEditor(duplicatePlayer, <IssuesButton />);
    await openMenu();

    await userEvent.click(
      await screen.findByRole('button', { name: /Identifiant de joueur en double/ }),
    );

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: P1 });
    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
  });

  it('selects the branch a row names', async () => {
    renderEditor(
      keyframeBeforeFork,
      <>
        <IssuesButton />
        <ShownBranch />
      </>,
    );
    expect(screen.getByTestId('shown-branch')).toHaveTextContent(ROOT);
    await openMenu();

    await userEvent.click(await screen.findByRole('button', { name: /avant le point de départ/ }));

    expect(screen.getByTestId('shown-branch')).toHaveTextContent(SWITCH);
  });

  it('gives a row that names no player or branch no button', async () => {
    renderEditor(danglingScreen, <IssuesButton />);
    await openMenu();
    await screen.findByRole('listitem');

    // The only button left, besides the mode switch the harness mounts, is the one that opened
    // the menu.
    const buttons = screen.getAllByRole('button', { name: (name) => !/^Mode /.test(name) });
    expect(buttons).toHaveLength(1);
  });
});
