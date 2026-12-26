import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { CourtDisplayControls } from './court-display-controls';
import { PathDisplayContextProvider } from './path-display-context-provider';
import { usePathDisplay } from './use-path-display-context';
import { ViewStateContext } from './use-view-state-context';

function Mode() {
  const { mode, handles } = usePathDisplay();

  return <output data-testid="state">{`${mode}/${handles}`}</output>;
}

function renderControls(editing: boolean, extra?: ReactNode) {
  return render(
    <ViewStateContext value={{ editing }}>
      <PathDisplayContextProvider>
        <CourtDisplayControls />
        <Mode />
        {extra}
      </PathDisplayContextProvider>
    </ViewStateContext>,
  );
}

afterEach(() => window.localStorage.clear());

describe('the court display controls', () => {
  it('names the current display on the button and opens on the current step', () => {
    renderControls(false);

    expect(
      screen.getByRole('button', { name: 'Affichage des tracés : tracés en cours' }),
    ).toBeInTheDocument();
  });

  it('offers the three displays and changes it', async () => {
    const user = userEvent.setup();
    renderControls(false);

    await user.click(screen.getByRole('button', { name: /Affichage des tracés/ }));
    expect(screen.getAllByRole('radio').map((radio) => radio.id)).toEqual([
      'path-mode-all',
      'path-mode-step',
      'path-mode-none',
    ]);
    expect(screen.getByRole('radio', { name: 'Tracés en cours' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Aucun tracé' }));

    expect(screen.getByTestId('state')).toHaveTextContent('none/false');
    expect(
      screen.getByRole('button', { name: 'Affichage des tracés : aucun tracé' }),
    ).toBeInTheDocument();
  });

  it('has no handles button while the play is only watched', () => {
    renderControls(false);

    expect(screen.queryByRole('button', { name: /poignées/ })).toBeNull();
  });

  it('toggles the handles while editing', async () => {
    const user = userEvent.setup();
    renderControls(true);

    await user.click(screen.getByRole('button', { name: 'Afficher les poignées' }));

    expect(screen.getByRole('button', { name: 'Masquer les poignées' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('state')).toHaveTextContent('step/true');
  });

  it('disables the handles button when no path is drawn, and says why', async () => {
    const user = userEvent.setup();
    renderControls(true);

    await user.click(screen.getByRole('button', { name: /Affichage des tracés/ }));
    await user.click(screen.getByRole('radio', { name: 'Aucun tracé' }));
    await act(async () => {});

    const handles = screen.getByRole('button', { name: 'Afficher les poignées', hidden: true });
    expect(handles).toBeDisabled();
    expect(handles).toHaveAttribute('title', 'Aucun tracé n’est affiché');
  });
});
