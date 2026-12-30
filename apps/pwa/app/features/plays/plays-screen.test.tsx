import type { PlayListItem } from '@hoopers-club/core/plays/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { type PlayFilters, playsPageUrl, PlaysScreen } from './plays-screen';

const item = (overrides: Partial<PlayListItem> = {}): PlayListItem => ({
  id: 'p1',
  title: 'Horns',
  court: 'fiba',
  extent: 'half',
  publicationStatus: 'published',
  scopes: [],
  minRole: 'public',
  updatedAt: new Date('2026-12-01T10:30:00Z'),
  canPublish: true,
  canDelete: true,
  ...overrides,
});

const noFilters: PlayFilters = { query: '', status: '', scope: '' };

type Overrides = {
  plays?: PlayListItem[];
  filters?: PlayFilters;
  total?: number;
  page?: number;
  deleted?: boolean;
  result?: { ok: boolean; message: string };
};

function renderScreen({
  plays = [item()],
  filters = noFilters,
  total = plays.length,
  page = 1,
  deleted = false,
  result,
}: Overrides = {}) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/systemes',
      Component: () => (
        <PlaysScreen
          page={{ plays, total, page, pageSize: 20 }}
          filters={filters}
          scopes={[{ id: 's1', label: 'Jeunes' }]}
          deleted={deleted}
          result={result}
        />
      ),
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()));
        return null;
      },
    },
    { path: '/admin/systemes/nouveau', Component: () => <p>Formulaire</p> },
  ]);
  render(<Stub initialEntries={['/admin/systemes']} />);
  return { submissions };
}

const row = (title: string) => screen.getByRole('row', { name: new RegExp(title) });

describe('PlaysScreen', () => {
  it('lists each play with its court, its state, its audience and its scope', () => {
    renderScreen({ plays: [item({ minRole: 'member', scopes: [{ id: 's1', label: 'Jeunes' }] })] });

    const line = within(row('Horns'));
    expect(line.getByRole('link', { name: 'Horns' })).toHaveAttribute('href', '/admin/systemes/p1');
    expect(line.getByText('FIBA · Demi-terrain')).toBeInTheDocument();
    // A published play gets the compact badge: the label is only for screen readers.
    expect(line.getByText('Publié')).toHaveClass('sr-only');
    expect(line.getByText('01/12/2026 11:30')).toBeInTheDocument();
    expect(line.getByText('Membre')).toBeInTheDocument();
    expect(line.getByText('Jeunes')).toBeInTheDocument();
  });

  it('shows the audience and the scope as plain text, and nothing for a public play with no scope', () => {
    renderScreen({
      plays: [
        item({ id: 'a', title: 'Ouvert' }),
        item({
          id: 'b',
          title: 'Réservé',
          minRole: 'editor',
          scopes: [{ id: 's1', label: 'Jeunes' }],
        }),
      ],
    });

    const open = within(row('Ouvert'));
    expect(open.queryByText('Public')).not.toBeInTheDocument();
    expect(open.queryByText('Aucun périmètre')).not.toBeInTheDocument();
    const cells = within(row('Réservé')).getAllByRole('cell');
    expect(cells[3]).toHaveTextContent(/^Éditeur$/);
    expect(cells[4]).toHaveTextContent(/^Jeunes$/);
  });

  it('lists several scopes as names separated by commas, with the full list in a tooltip', () => {
    renderScreen({
      plays: [
        item({
          id: 'a',
          title: 'Partagé',
          scopes: [
            { id: 's1', label: 'Jeunes' },
            { id: 's2', label: 'Partenaires' },
          ],
        }),
      ],
    });

    const cell = within(row('Partagé')).getAllByRole('cell')[4]!;
    expect(cell).toHaveTextContent(/^Jeunes, Partenaires$/);
    expect(within(cell).getByTitle('Jeunes, Partenaires')).toBeInTheDocument();
  });

  it('shows a play that is not published with its full badge', () => {
    renderScreen({
      plays: [
        item({ id: 'a', title: 'Alpha', publicationStatus: 'draft' }),
        item({ id: 'b', title: 'Bravo', publicationStatus: 'withdrawn' }),
      ],
    });

    expect(within(row('Alpha')).getByText('Brouillon')).not.toHaveClass('sr-only');
    expect(within(row('Bravo')).getByText('Retiré')).not.toHaveClass('sr-only');
  });

  it('sizes the audience and scope columns and hides the label of the actions column', () => {
    renderScreen();

    for (const name of ['Visible par', 'Périmètre']) {
      expect(screen.getByRole('columnheader', { name })).toHaveClass(
        'w-[180px]',
        'min-w-[180px]',
        'max-w-[180px]',
      );
    }
    const actions = screen.getByRole('columnheader', { name: 'Actions' });
    expect(actions).toHaveClass('w-px');
    expect(within(actions).getByText('Actions')).toHaveClass('sr-only');
  });

  it('links to the creation of a play and explains plays in a help dialog', async () => {
    const user = userEvent.setup();
    renderScreen();

    expect(screen.getByRole('link', { name: 'Nouveau système' })).toHaveAttribute(
      'href',
      '/admin/systemes/nouveau',
    );
    await user.click(screen.getByRole('button', { name: 'Aide sur les systèmes de jeu' }));
    expect(screen.getByText(/schéma animé/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByText(/schéma animé/)).not.toBeInTheDocument();
  });

  it('says so when there is nothing', () => {
    renderScreen({ plays: [] });
    expect(screen.getByText('Aucun système pour le moment.')).toBeInTheDocument();
  });

  it('says that nothing matches when a filter is set', () => {
    renderScreen({ plays: [], filters: { ...noFilters, query: 'zzz' } });
    expect(screen.getByText('Aucun système ne correspond à cette recherche.')).toBeInTheDocument();
  });

  it('keeps the filters and the search in the address of each page', () => {
    expect(playsPageUrl(noFilters, 1)).toBe('/admin/systemes');
    expect(playsPageUrl({ query: 'horns', status: 'draft', scope: 'global' }, 3)).toBe(
      '/admin/systemes?q=horns&statut=draft&perimetre=global&page=3',
    );
  });

  it('offers the scopes in the filter, with the plays that have none', () => {
    renderScreen();
    expect(
      within(screen.getByLabelText('Périmètre'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tous', 'Aucun périmètre', 'Jeunes']);
  });

  it('duplicates a play by posting its id', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();

    await user.click(screen.getByRole('button', { name: 'Dupliquer le système Horns' }));
    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toEqual({ intent: 'duplicate', id: 'p1' });
  });

  it('asks before deleting, and posts the delete once confirmed', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();

    await user.click(screen.getByRole('button', { name: 'Supprimer le système Horns' }));
    expect(screen.getByText('Supprimer le système « Horns » ?')).toBeInTheDocument();
    expect(submissions).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Supprimer le système' }));

    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toEqual({ intent: 'delete', id: 'p1' });
  });

  it('does not offer to delete a play the person cannot delete', () => {
    renderScreen({ plays: [item({ canDelete: false })] });
    expect(screen.queryByRole('button', { name: /Supprimer le système/ })).not.toBeInTheDocument();
  });

  it('shows the result of an action as a toast', async () => {
    renderScreen({ result: { ok: false, message: 'Ce système n’existe plus.' } });
    const toast = await findToast();
    expect(toast).toHaveTextContent('Ce système n’existe plus.');
    expect(toast).toHaveAttribute('data-type', 'error');
  });

  it('confirms a deletion carried by the address', async () => {
    renderScreen({ deleted: true });
    const toast = await findToast();
    expect(toast).toHaveTextContent('Le système a été supprimé.');
    expect(toast).toHaveAttribute('data-type', 'success');
  });
});
