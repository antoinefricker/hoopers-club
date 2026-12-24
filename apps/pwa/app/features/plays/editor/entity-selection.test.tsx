import { fixturePlay, P1, P2 } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BALL_RADIUS, DIAMOND_SIDE, TOKEN_SIZE } from '../view/player-symbol';
import { PlayEditor } from './play-editor';
import { enterEditMode, readProbe, renderEditor } from './test-utils/render-editor';
import { B2, threeBalls } from './test-utils/several-balls';
import { stubViewportWidth } from './test-utils/viewport';

beforeEach(() => stubViewportWidth(1440));
afterEach(() => vi.restoreAllMocks());

const renderView = async () => {
  renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
  await enterEditMode();
};

const row = (entityId: string) => screen.getByTestId(`timeline-row-${entityId}`);
const token = (entityId: string) =>
  entityId === 'ball'
    ? screen.getByTestId('ball-token')
    : document.querySelector(`[data-testid="token"][data-player-id="${entityId}"]`);

describe('selecting an entity from the timeline', () => {
  it('selects a player by a press on its name, and marks its row and its token', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId(`row-name-${P2}`));

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: P2 });
    expect(row(P2)).toHaveAttribute('data-selected', 'true');
    expect(token(P2)).toHaveAttribute('data-selected', 'true');
    expect(row(P1)).not.toHaveAttribute('data-selected');
    expect(token(P1)).not.toHaveAttribute('data-selected');
  });

  it('selects the ball by a press on its row', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId('row-gutter-ball'));

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: 'ball' });
    expect(row('ball')).toHaveAttribute('data-selected', 'true');
    expect(token('ball')).toHaveAttribute('data-selected', 'true');
  });

  it('keeps one selection: the next row replaces the last', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId(`row-name-${P1}`));
    await userEvent.click(screen.getByTestId(`row-name-${P2}`));

    expect(row(P1)).not.toHaveAttribute('data-selected');
    expect(row(P2)).toHaveAttribute('data-selected', 'true');
  });

  it('leaves the selection alone when a gutter control is pressed', async () => {
    await renderView();
    await userEvent.click(screen.getByTestId(`row-name-${P1}`));

    await userEvent.click(screen.getAllByRole('button', { name: /^Masquer / })[1]!);

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: P1 });
  });

  it('marks the row and the token of a selected keyframe too', async () => {
    await renderView();

    await userEvent.click(screen.getAllByRole('button', { name: /^Position à / })[0]!);

    const selection = readProbe().selection as { kind: string; entityId: string };
    expect(selection.kind).toBe('keyframe');
    expect(row(selection.entityId)).toHaveAttribute('data-selected', 'true');
    expect(token(selection.entityId)).toHaveAttribute('data-selected', 'true');
  });
});

describe('selecting an entity on the court', () => {
  it('selects the ball, as it does a player', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId('edit-token-ball'));

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: 'ball' });
    expect(row('ball')).toHaveAttribute('data-selected', 'true');
  });

  it('marks the row of a player selected on the court', async () => {
    await renderView();

    await userEvent.click(screen.getByTestId(`edit-token-${P2}`));

    expect(row(P2)).toHaveAttribute('data-selected', 'true');
    expect(token(P2)).toHaveAttribute('data-selected', 'true');
  });
});

describe('selecting one ball of several', () => {
  const ballToken = (id: string) =>
    document.querySelector(`[data-testid="ball-token"][data-token-of="${id}"]`);

  it('selects the ball pressed on the court, and marks its token and no other', async () => {
    renderEditor(threeBalls, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    await userEvent.click(screen.getByTestId(`edit-token-${B2}`));

    expect(readProbe().selection).toEqual({ kind: 'entity', entityId: B2 });
    expect(ballToken(B2)).toHaveAttribute('data-selected', 'true');
    expect(ballToken('ball')).not.toHaveAttribute('data-selected');
  });

  it('moves the mark from one ball to the next', async () => {
    renderEditor(threeBalls, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    await userEvent.click(screen.getByTestId('row-gutter-ball'));
    expect(ballToken('ball')).toHaveAttribute('data-selected', 'true');

    await userEvent.click(screen.getByTestId(`edit-token-${B2}`));
    expect(ballToken('ball')).not.toHaveAttribute('data-selected');
    expect(row('ball')).not.toHaveAttribute('data-selected');
    expect(ballToken(B2)).toHaveAttribute('data-selected', 'true');
  });
});

describe('outlining the reactive area on the court', () => {
  const outline = (entityId: string) =>
    screen.getByTestId(`edit-token-${entityId}`).querySelector('circle')?.getAttribute('stroke');

  it('outlines a target only while the pointer is over it', async () => {
    await renderView();
    expect(outline(P1)).toBe('none');

    await userEvent.hover(screen.getByTestId(`edit-token-${P1}`));
    expect(outline(P1)).toBe('var(--primary)');
    expect(outline(P2)).toBe('none');

    await userEvent.unhover(screen.getByTestId(`edit-token-${P1}`));
    expect(outline(P1)).toBe('none');
  });

  it('outlines the ball the same way', async () => {
    await renderView();

    await userEvent.hover(screen.getByTestId('edit-token-ball'));

    expect(outline('ball')).toBe('var(--primary)');
  });
});

describe('the shape of a reactive area', () => {
  const area = (entityId: string) =>
    screen.getByTestId(`edit-token-${entityId}`).firstElementChild!;

  it('is the offense disc for an offensive player and a larger disc for the ball', async () => {
    await renderView();

    expect(area(P1).tagName).toBe('circle');
    expect(area(P1)).toHaveAttribute('r', String(TOKEN_SIZE / 2));
    expect(area('ball').tagName).toBe('circle');
    expect(Number(area('ball').getAttribute('r'))).toBeGreaterThan(BALL_RADIUS);
  });

  it('is the turned square of a defender', async () => {
    const defended = {
      ...fixturePlay,
      players: fixturePlay.players.map((player) =>
        player.id === P2 ? { ...player, team: 'defense' as const } : player,
      ),
    };
    renderEditor(defended, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    expect(area(P2).tagName).toBe('rect');
    expect(area(P2)).toHaveAttribute('width', String(DIAMOND_SIDE));
    expect(area(P2)).toHaveAttribute('transform', 'rotate(45)');
  });
});
