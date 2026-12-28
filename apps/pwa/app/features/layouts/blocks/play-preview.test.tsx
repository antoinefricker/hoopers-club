import { hornsPlay } from '@hoopers-club/core/plays/samples/horns';
import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { PlayPreview } from './play-preview';

function renderPreview(playId: string | null, answer: unknown) {
  const Stub = createRoutesStub([
    { path: '/page', Component: () => <PlayPreview data={{ playId }} /> },
    { path: '/admin/systemes/apercu/:id', loader: () => answer },
  ]);
  return render(<Stub initialEntries={['/page']} />);
}

describe('PlayPreview', () => {
  it('shows the play as visitors see it', async () => {
    renderPreview('p1', { play: { id: 'p1', title: 'Horns', document: hornsPlay } });

    expect(await screen.findByText('Horns')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lecture' })).toBeInTheDocument();
  });

  it('says so when no play is picked', () => {
    renderPreview(null, { play: null });

    expect(screen.getByText(/Aucun système choisi/)).toBeInTheDocument();
  });

  it('says so when the play is not published or out of reach', async () => {
    renderPreview('p1', { play: null });

    expect(
      await screen.findByText(/n’est pas publié ou vous ne pouvez pas le voir/),
    ).toBeInTheDocument();
  });
});
