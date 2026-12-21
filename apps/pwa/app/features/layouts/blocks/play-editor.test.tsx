import type { Actor } from '@hoopers-club/core/access/types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { PlayEditor } from './play-editor';

const actor: Actor = { userId: 'u1', assignments: [{ role: 'editor', scopeId: null }] };
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

function renderEditor(playId: string | null, plays = [{ id: P1, title: 'Horns' }]) {
  const onChange = vi.fn();
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <PlayEditor data={{ playId }} onChange={onChange} blockMinRole="public" actor={actor} />
      ),
    },
    { path: '/admin/systemes/choix', loader: () => ({ plays }) },
  ]);
  render(<Stub initialEntries={['/']} />);
  return { onChange };
}

describe('PlayEditor', () => {
  it('lists the published plays and stores the one that is picked', async () => {
    const { onChange } = renderEditor(null);

    const select = await screen.findByLabelText('Système de jeu');
    await screen.findByRole('option', { name: 'Horns' });
    await userEvent.selectOptions(select, 'Horns');

    expect(onChange).toHaveBeenCalledWith({ playId: P1 });
    expect(
      screen.getByText('Ce bloc n’apparaît pas tant qu’aucun système n’est choisi.'),
    ).toBeInTheDocument();
  });

  it('clears the choice', async () => {
    const { onChange } = renderEditor(P1);

    const select = await screen.findByLabelText('Système de jeu');
    await screen.findByRole('option', { name: 'Horns' });
    await userEvent.selectOptions(select, 'Choisissez un système');

    expect(onChange).toHaveBeenCalledWith({ playId: null });
  });

  it('keeps a choice that is no longer listed visible, and says so', async () => {
    renderEditor(P2);

    expect(
      await screen.findByRole('option', { name: 'Système non publié ou indisponible' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Système de jeu')).toHaveValue(P2);
    expect(screen.getByText(/n’est pas publié ou vous ne pouvez pas le voir/)).toBeInTheDocument();
  });
});
