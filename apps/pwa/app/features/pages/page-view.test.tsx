import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { PageView } from './page-view';

const page = {
  id: 'p1',
  title: 'Nos équipes',
  path: 'equipes',
  publicationStatus: 'published' as const,
};
const blocks = [
  { id: 'b1', type: 'markdown', data: { markdown: 'Bienvenue chez les **Hoopers**' } },
  { id: 'b2', type: 'separator', data: {} },
];

function renderView(props: Partial<Parameters<typeof PageView>[0]> = {}) {
  const Stub = createRoutesStub([
    {
      path: '/equipes',
      Component: () => (
        <PageView page={page} blocks={blocks} unpublished={false} canEdit={false} {...props} />
      ),
    },
  ]);
  render(<Stub initialEntries={['/equipes']} />);
}

describe('PageView', () => {
  it('shows the title as the main heading, then the blocks', async () => {
    renderView();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nos équipes' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Hoopers')).toBeInTheDocument();
  });

  it('shows no banner and no edit link to an ordinary reader', async () => {
    renderView();
    await screen.findByRole('heading', { level: 1 });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Modifier cette page' })).not.toBeInTheDocument();
  });

  it('tells an editor that a draft is not public, and links to its form', async () => {
    renderView({
      page: { ...page, publicationStatus: 'draft' },
      unpublished: true,
      canEdit: true,
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Brouillon');
    expect(screen.getByRole('status')).toHaveTextContent(
      'seules les personnes qui peuvent la modifier',
    );
    expect(screen.getByRole('link', { name: 'Modifier cette page' })).toHaveAttribute(
      'href',
      '/admin/pages/p1',
    );
  });

  it('calls a withdrawn, expired or scheduled page "Non publiée"', async () => {
    renderView({
      page: { ...page, publicationStatus: 'withdrawn' },
      unpublished: true,
      canEdit: true,
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Non publiée');
  });
});
