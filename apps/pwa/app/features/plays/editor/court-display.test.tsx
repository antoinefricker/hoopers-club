import { fixturePlay } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { PlayEditor } from './play-editor';
import { enterEditMode, leaveEditMode, renderEditor } from './test-utils/render-editor';
import { stubViewportWidth } from './test-utils/viewport';

afterEach(() => window.localStorage.clear());

describe('the display controls of the editor', () => {
  it('has the path display in both modes and the handles button only while editing', async () => {
    stubViewportWidth(1440);
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });

    expect(screen.getByRole('button', { name: /Affichage des tracés/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /poignées/ })).toBeNull();

    await enterEditMode();

    expect(screen.getByRole('button', { name: 'Afficher les poignées' })).toBeVisible();
  });

  it('keeps the choice across a trip between the two modes', async () => {
    stubViewportWidth(1440);
    renderEditor(fixturePlay, <PlayEditor />, { wrapPlayback: false });
    await userEvent.click(screen.getByRole('button', { name: /Affichage des tracés/ }));
    await userEvent.click(screen.getByRole('radio', { name: 'Tous les tracés' }));

    await enterEditMode();
    await leaveEditMode();

    expect(
      screen.getByRole('button', { name: 'Affichage des tracés : tous les tracés' }),
    ).toBeVisible();
  });
});
