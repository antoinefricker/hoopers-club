import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import type { AssignmentChoice } from '../access/assignment-choices';
import {
  type InvitationFilters,
  type InvitationRow,
  type InvitationsActionData,
  type InvitationSorting,
  invitationsPageUrl,
  InvitationsScreen,
} from './invitations-screen';

const rows: InvitationRow[] = [
  {
    id: 'inv-1',
    email: 'coach@club.example',
    assignments: [
      { value: 'editor:scope-1', role: 'editor', scope: 'Partenaires' },
      { value: 'member:global', role: 'member', scope: null },
    ],
    inviterName: 'Camille Martin',
    expiresAt: new Date('2026-12-08T10:00:00Z'),
    status: 'pending',
  },
  {
    id: 'inv-2',
    email: 'parent@club.example',
    assignments: [],
    inviterName: null,
    expiresAt: new Date('2026-11-01T10:00:00Z'),
    status: 'expired',
  },
];

const options: AssignmentChoice[] = [
  { role: 'manager', label: 'Gestionnaire', scopes: [{ value: 'global', label: 'Global' }] },
  {
    role: 'editor',
    label: 'Éditeur',
    scopes: [
      { value: 'global', label: 'Global' },
      { value: 'scope-1', label: 'Partenaires' },
    ],
  },
  { role: 'member', label: 'Membre', scopes: [{ value: 'global', label: 'Global' }] },
];

function renderScreen(
  overrides: {
    invitations?: InvitationRow[];
    result?: InvitationsActionData;
    options?: typeof options;
    total?: number;
    expiredCount?: number;
    page?: number;
    filters?: InvitationFilters;
    sorting?: InvitationSorting;
  } = {},
) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/invitations',
      Component: () => (
        <InvitationsScreen
          invitations={overrides.invitations ?? rows}
          filters={overrides.filters ?? { query: '', role: '', scope: '' }}
          sorting={overrides.sorting}
          scopes={[{ id: 'scope-1', label: 'Partenaires' }]}
          options={overrides.options ?? options}
          total={overrides.total ?? (overrides.invitations ?? rows).length}
          expiredCount={overrides.expiredCount ?? 0}
          page={overrides.page ?? 1}
          pageSize={20}
          result={overrides.result}
        />
      ),
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()) as Record<string, string>);
        return null;
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/invitations']} />);
  return submissions;
}

describe('InvitationsScreen', () => {
  it('lists the invitations with role, sender and expiry', () => {
    renderScreen();

    const pending = screen.getByRole('row', { name: /coach@club.example/ });
    // Compact role badges: grey with the scope on a scope, blue and icon only when global.
    const scoped = within(pending).getByTitle('Éditeur · Partenaires');
    expect(scoped).toHaveAttribute('data-variant', 'secondary');
    expect(scoped).toHaveTextContent('Éditeur · Partenaires');
    const global = within(pending).getByTitle('Membre');
    expect(global).toHaveAttribute('data-variant', 'info');
    expect(global).toHaveTextContent('Membre');
    expect(within(pending).getByText('Camille Martin')).toBeInTheDocument();
    expect(within(pending).getByText('08/12/2026')).toBeInTheDocument();
    expect(within(pending).getByText('08/12/2026')).not.toHaveClass('text-destructive');
    expect(within(pending).queryByText('En attente')).not.toBeInTheDocument();

    const expired = screen.getByRole('row', { name: /parent@club.example/ });
    expect(within(expired).getByText('Lecteur')).toBeInTheDocument();
    expect(within(expired).getByText('01/11/2026')).toHaveClass('text-destructive');
    expect(screen.queryByRole('columnheader', { name: 'État' })).not.toBeInTheDocument();
  });

  it('sorts by the latest expiry first, and marks that column', () => {
    renderScreen();

    expect(screen.getByRole('columnheader', { name: 'Expiration' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(screen.getByRole('columnheader', { name: 'Email' })).not.toHaveAttribute('aria-sort');
  });

  it('makes the three headers links that sort, flipping the column in use', () => {
    renderScreen({
      filters: { query: 'coach', role: '', scope: '' },
      sorting: { sort: 'expiration', direction: 'desc' },
    });

    // The column in use flips; the others start with their natural direction. The filters stay.
    expect(screen.getByRole('link', { name: 'Expiration' })).toHaveAttribute(
      'href',
      '/admin/invitations?q=coach&ordre=asc',
    );
    expect(screen.getByRole('link', { name: 'Email' })).toHaveAttribute(
      'href',
      '/admin/invitations?q=coach&tri=email',
    );
    expect(screen.getByRole('link', { name: 'Auteur' })).toHaveAttribute(
      'href',
      '/admin/invitations?q=coach&tri=inviter',
    );
  });

  it('shows the direction of the column in use', () => {
    renderScreen({ sorting: { sort: 'email', direction: 'desc' } });

    expect(screen.getByRole('columnheader', { name: 'Email' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    // Descending now, so the link goes back to ascending, which is the natural order of an address.
    expect(screen.getByRole('link', { name: 'Email' })).toHaveAttribute(
      'href',
      '/admin/invitations?tri=email',
    );
  });

  it('tells in a tooltip that a red date is expired', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.hover(screen.getByText('01/11/2026'));

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Expirée');
  });

  it('says so when there is no invitation', () => {
    renderScreen({ invitations: [] });

    expect(screen.getByText('Aucune invitation en attente.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('offers a search on the email and the role and scope filters, with the current values', () => {
    renderScreen({ filters: { query: 'coach', role: 'editor', scope: 'scope-1' } });

    const search = screen.getByRole('search');
    expect(
      within(search).getByRole('searchbox', { name: 'Rechercher par adresse email' }),
    ).toHaveValue('coach');
    expect(within(search).getByRole('combobox', { name: 'Rôle' })).toHaveValue('editor');
    expect(within(search).getByRole('combobox', { name: 'Périmètre' })).toHaveValue('scope-1');
    expect(within(search).getByRole('option', { name: 'Global' })).toBeInTheDocument();
    expect(within(search).getByRole('option', { name: 'Partenaires' })).toBeInTheDocument();
  });

  it('says that nothing matches when a search or a filter gives no result', () => {
    renderScreen({ invitations: [], filters: { query: '', role: 'editor', scope: '' } });

    expect(
      screen.getByText('Aucune invitation ne correspond à cette recherche.'),
    ).toBeInTheDocument();
  });

  it('keeps the search and the filters in the link of a page', () => {
    expect(invitationsPageUrl({ query: 'coach', role: 'editor', scope: 'global' }, 2)).toBe(
      '/admin/invitations?q=coach&role=editor&perimetre=global&page=2',
    );
    expect(invitationsPageUrl({ query: '', role: '', scope: '' }, 1)).toBe('/admin/invitations');
    expect(
      invitationsPageUrl({ query: '', role: '', scope: '' }, 2, {
        sort: 'email',
        direction: 'desc',
      }),
    ).toBe('/admin/invitations?tri=email&ordre=desc&page=2');
  });

  it('shows the answer of an action', async () => {
    renderScreen({
      result: { ok: false, message: 'Cette adresse a déjà une invitation en attente' },
    });

    expect(await findToast()).toHaveTextContent('déjà une invitation en attente');
  });

  it('invites a plain viewer by default, with the roles and scopes the user may give on offer', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();
    await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));
    const role = await screen.findByLabelText('Rôle à ajouter');
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Choisir un rôle…', 'Gestionnaire', 'Éditeur', 'Membre']);

    await person.type(screen.getByLabelText('Adresse email à inviter'), 'new@club.example');
    await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));
    await vi.waitFor(() =>
      expect(submissions).toEqual([{ intent: 'create', email: 'new@club.example' }]),
    );
  });

  it('edits the roles of a pending invitation only, from a row action', async () => {
    const person = userEvent.setup();
    renderScreen();

    expect(
      screen.getByRole('button', {
        name: 'Modifier les rôles de l’invitation à coach@club.example',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: 'Modifier les rôles de l’invitation à parent@club.example',
      }),
    ).not.toBeInTheDocument();

    await person.click(
      screen.getByRole('button', {
        name: 'Modifier les rôles de l’invitation à coach@club.example',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: 'Retirer le rôle Membre · global' }),
    ).toBeVisible();
  });

  it('resends an invitation', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.click(
      screen.getByRole('button', { name: 'Renvoyer l’invitation à parent@club.example' }),
    );

    await vi.waitFor(() => expect(submissions).toEqual([{ intent: 'resend', id: 'inv-2' }]));
  });

  it('asks for a confirmation before cancelling, and sends nothing when it is declined', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.click(
      screen.getByRole('button', { name: 'Annuler l’invitation à coach@club.example' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText('Annuler l’invitation à coach@club.example ?'),
    ).toBeInTheDocument();
    await person.click(within(dialog).getByRole('button', { name: 'Conserver l’invitation' }));
    expect(submissions).toEqual([]);

    await person.click(
      screen.getByRole('button', { name: 'Annuler l’invitation à coach@club.example' }),
    );
    await person.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Annuler l’invitation',
      }),
    );
    await vi.waitFor(() => expect(submissions).toEqual([{ intent: 'revoke', id: 'inv-1' }]));
  });

  it('hides the delete button when no invitation is expired', () => {
    renderScreen({ expiredCount: 0 });

    expect(
      screen.queryByRole('button', { name: /Supprimer les invitations expirées/ }),
    ).not.toBeInTheDocument();
  });

  it('deletes the expired invitations after a confirmation, and sends nothing when declined', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen({ expiredCount: 2 });

    await person.click(
      screen.getByRole('button', { name: 'Supprimer les invitations expirées (2)' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Supprimer les 2 invitations expirées ?')).toBeInTheDocument();
    await person.click(within(dialog).getByRole('button', { name: 'Conserver' }));
    expect(submissions).toEqual([]);

    await person.click(
      screen.getByRole('button', { name: 'Supprimer les invitations expirées (2)' }),
    );
    await person.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Supprimer',
      }),
    );
    await vi.waitFor(() => expect(submissions).toEqual([{ intent: 'revoke-expired' }]));
  });

  it('says which invitations are shown and links to the pages, as the other lists do', () => {
    renderScreen({ total: 45, page: 2 });

    expect(screen.getByText('Invitations 21 à 40 sur 45')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'href',
      '/admin/invitations',
    );
    expect(within(nav).getByRole('link', { name: 'Page 2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Page 3' })).toHaveAttribute(
      'href',
      '/admin/invitations?page=3',
    );
  });
});
