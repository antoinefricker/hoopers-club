import { fixturePlay } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlayEditor } from './play-editor';
import { branchButton, enterEditMode, renderEditor } from './test-utils/render-editor';
import { playheadTime } from './test-utils/transport';
import { stubViewportWidth } from './test-utils/viewport';

const breadcrumb = () => screen.findByRole('navigation', { name: 'Variante affichée' });

beforeEach(() => {
  stubViewportWidth(1440);
});
afterEach(() => vi.restoreAllMocks());

describe('the variant breadcrumb', () => {
  it('sits in the row of the variants button and shows the base alone at first', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();

    const nav = await breadcrumb();
    const row = screen.getByRole('button', { name: 'Variantes' }).parentElement;
    expect(row).toContainElement(nav);
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Base']);
  });

  it('lists the base and every variant down to the one on screen', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    await userEvent.click(await branchButton('Defence switches'));

    const buttons = within(await breadcrumb()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Base', 'Defence switches']);
    expect(buttons[1]).toHaveAttribute('aria-current', 'true');
  });

  it('shows the variant picked and puts the playhead where it departs', async () => {
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await enterEditMode();
    await userEvent.click(await branchButton('Defence switches'));
    const nav = await breadcrumb();

    // The fixture's variant forks from the base's step at 2 s.
    await userEvent.click(within(nav).getByRole('button', { name: 'Defence switches' }));
    expect(playheadTime()).toBe(2);

    await userEvent.click(within(nav).getByRole('button', { name: 'Base' }));
    expect(playheadTime()).toBe(0);
    const buttons = within(await breadcrumb()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Base']);
    expect(buttons[0]).toHaveAttribute('aria-current', 'true');
  });
});
