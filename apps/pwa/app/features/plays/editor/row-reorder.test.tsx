import { fixturePlay, P1, P2 } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { readProbe, renderEditor } from './test-utils/render-editor';
import { stubViewportWidth } from './test-utils/viewport';
import { Timeline } from './timeline';

beforeEach(() => stubViewportWidth(1440));

const order = () => readProbe().play.players.map((p) => p.id);
const rowOrder = () =>
  screen
    .getAllByTestId(/^timeline-row-/)
    .map((r) => r.getAttribute('data-testid')?.replace('timeline-row-', ''));
const handleFor = (entityId: string) =>
  within(screen.getByTestId(`timeline-row-${entityId}`)).getByRole('button', {
    name: /^Réordonner/,
  });

describe('reordering rows', () => {
  it("gives every row a handle, the ball's included", () => {
    renderEditor(fixturePlay, <Timeline />);

    expect(handleFor(P1)).toBeInTheDocument();
    expect(handleFor(P2)).toBeInTheDocument();
    // A ball is a row like any other: the coach puts it where it reads best.
    expect(handleFor('ball')).toHaveAccessibleName('Réordonner Ballon');
  });

  it('names the player its handle would move', () => {
    renderEditor(fixturePlay, <Timeline />);

    // Side and number, not the bare number: both teams number 1..5, so "Reorder 1" named two.
    expect(handleFor(P1)).toHaveAccessibleName('Réordonner Attaque 1');
  });

  it('puts the ball at the head of the list by default', () => {
    renderEditor(fixturePlay, <Timeline />);

    expect(rowOrder()[0]).toBe('ball');
  });

  // What is NOT here: a case that actually reorders. dnd-kit decides what a move passes by
  // measuring nodes, through layout and a ResizeObserver that reports; jsdom has no layout and
  // the suite's observer is an inert stub, so neither the pointer nor the keyboard finds a
  // neighbour. Stubbing per-row rects and `scrollIntoView` was tried and changed nothing.
  // Recorded in limitations.md; the gesture itself is verified in a browser.
  it('leaves the order alone when a drag is abandoned', async () => {
    renderEditor(fixturePlay, <Timeline />);
    const user = userEvent.setup();

    handleFor(P1).focus();
    await user.keyboard('{ }');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Escape}');

    expect(order()).toEqual([P1, P2]);
  });

  it('follows the stored row order, and keeps it when a drag is abandoned', async () => {
    renderEditor({ ...fixturePlay, rowOrder: [P1, 'ball', P2] }, <Timeline />);
    const user = userEvent.setup();
    expect(rowOrder()).toEqual([P1, 'ball', P2]);

    handleFor('ball').focus();
    await user.keyboard('{ }');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Escape}');

    expect(readProbe().play.rowOrder).toEqual([P1, 'ball', P2]);
    expect(rowOrder()).toEqual([P1, 'ball', P2]);
  });
});
