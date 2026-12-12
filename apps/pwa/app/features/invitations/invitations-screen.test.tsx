import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import {
  type InvitationRow,
  type InvitationsActionData,
  InvitationsScreen,
} from './invitations-screen';

const rows: InvitationRow[] = [
  {
    id: 'inv-1',
    email: 'coach@club.example',
    roleLabel: 'Éditeur · Partenaires',
    inviterName: 'Camille Martin',
    expiresAt: new Date('2026-12-08T10:00:00Z'),
    status: 'pending',
  },
  {
    id: 'inv-2',
    email: 'parent@club.example',
    roleLabel: null,
    inviterName: null,
    expiresAt: new Date('2026-11-01T10:00:00Z'),
    status: 'expired',
  },
];

const options = [
  { value: 'manager:global', label: 'Gestionnaire · global' },
  { value: 'editor:scope-1', label: 'Éditeur · Partenaires' },
];

function renderScreen(
  overrides: {
    invitations?: InvitationRow[];
    result?: InvitationsActionData;
    options?: typeof options;
    total?: number;
    page?: number;
  } = {},
) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/invitations',
      Component: () => (
        <InvitationsScreen
          invitations={overrides.invitations ?? rows}
          options={overrides.options ?? options}
          total={overrides.total ?? (overrides.invitations ?? rows).length}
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
  it('lists the invitations with role, sender, expiry and state', () => {
    renderScreen();

    const pending = screen.getByRole('row', { name: /coach@club.example/ });
    expect(within(pending).getByText('Éditeur · Partenaires')).toBeInTheDocument();
    expect(within(pending).getByText('Camille Martin')).toBeInTheDocument();
    expect(within(pending).getByText('08/12/2026')).toBeInTheDocument();
    expect(within(pending).getByText('En attente')).toBeInTheDocument();

    const expired = screen.getByRole('row', { name: /parent@club.example/ });
    expect(within(expired).getByText('Lecteur')).toBeInTheDocument();
    expect(within(expired).getByText('Expirée')).toBeInTheDocument();
  });

  it('says so when there is no invitation', () => {
    renderScreen({ invitations: [] });

    expect(screen.getByText('Aucune invitation en attente.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the answer of an action', async () => {
    renderScreen({
      result: { ok: false, message: 'Cette adresse a déjà une invitation en attente' },
    });

    expect(await findToast()).toHaveTextContent('déjà une invitation en attente');
  });

  it('invites a plain user by default, and sends the chosen role otherwise', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();
    const role = screen.getByLabelText('Rôle');
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Lecteur (aucun rôle supplémentaire)',
      'Gestionnaire · global',
      'Éditeur · Partenaires',
    ]);

    await person.type(screen.getByLabelText('Adresse email à inviter'), 'new@club.example');
    await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));
    await vi.waitFor(() =>
      expect(submissions).toEqual([
        { intent: 'create', email: 'new@club.example', assignment: '' },
      ]),
    );

    await person.selectOptions(role, 'editor:scope-1');
    await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));
    await vi.waitFor(() =>
      expect(submissions[1]).toEqual({
        intent: 'create',
        email: 'new@club.example',
        assignment: 'editor:scope-1',
      }),
    );
  });

  it('offers only the roles it is given', () => {
    renderScreen({ options: [] });

    expect(within(screen.getByLabelText('Rôle')).getAllByRole('option')).toHaveLength(1);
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
