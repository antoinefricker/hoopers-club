import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, data } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import type { AssignmentChoice } from '../access/assignment-choices';
import { InviteDialog } from './invite-dialog';

const options: AssignmentChoice[] = [
  {
    role: 'editor',
    label: 'Éditeur',
    scopes: [
      { value: 'global', label: 'Global' },
      { value: 'scope-1', label: 'Partenaires' },
    ],
  },
  { role: 'manager', label: 'Gestionnaire', scopes: [{ value: 'global', label: 'Global' }] },
  { role: 'member', label: 'Membre', scopes: [{ value: 'global', label: 'Global' }] },
];

/** The dialog sits on another page, and posts to the invitations route. */
function renderDialog(answer: () => unknown) {
  const submissions: [string, string][][] = [];
  const Stub = createRoutesStub([
    { path: '/admin/utilisateurs', Component: () => <InviteDialog options={options} /> },
    {
      path: '/admin/invitations',
      action: async ({ request }) => {
        submissions.push([...(await request.formData()).entries()] as [string, string][]);
        return answer();
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/utilisateurs']} />);
  return submissions;
}

async function fillAndSend(person: ReturnType<typeof userEvent.setup>) {
  await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));
  await person.type(await screen.findByLabelText('Adresse email à inviter'), 'new@club.example');
  await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
  await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-1');
  await person.click(screen.getByRole('button', { name: 'Ajouter' }));
  await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));
}

describe('InviteDialog', () => {
  it('posts the invitation to the invitations route, from another page', async () => {
    const person = userEvent.setup();
    const submissions = renderDialog(() => ({ ok: true, message: 'Envoyée.' }));

    await fillAndSend(person);

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        [
          ['intent', 'create'],
          ['email', 'new@club.example'],
          ['assignment', 'editor:scope-1'],
        ],
      ]),
    );
  });

  it('posts one assignment per chosen pair, and none for a plain viewer', async () => {
    const person = userEvent.setup();
    const submissions = renderDialog(() =>
      // A failure is shown in the dialog: a success would leave a toast for the next test.
      data({ ok: false, message: 'Échec.' }, { status: 400 }),
    );
    await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));
    await person.type(await screen.findByLabelText('Adresse email à inviter'), 'new@club.example');
    await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));
    await vi.waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions[0]).toEqual([
      ['intent', 'create'],
      ['email', 'new@club.example'],
    ]);
  });

  it('says that the account is a reader at least while no role is chosen', async () => {
    const person = userEvent.setup();
    renderDialog(() => null);
    await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));

    expect(
      await screen.findByText('Aucun rôle attribué : ce compte sera lecteur au minimum.'),
    ).toBeVisible();

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect(
      screen.queryByText('Aucun rôle attribué : ce compte sera lecteur au minimum.'),
    ).not.toBeInTheDocument();
  });

  it('posts several assignments', async () => {
    const person = userEvent.setup();
    const submissions = renderDialog(() =>
      // A failure is shown in the dialog: a success would leave a toast for the next test.
      data({ ok: false, message: 'Échec.' }, { status: 400 }),
    );
    await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));
    await person.type(await screen.findByLabelText('Adresse email à inviter'), 'new@club.example');
    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-1');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));
    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'member');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));

    await vi.waitFor(() =>
      expect(submissions[0]?.filter(([name]) => name === 'assignment')).toEqual([
        ['assignment', 'editor:scope-1'],
        ['assignment', 'member:global'],
      ]),
    );
  });

  it('closes and tells the success in a toast', async () => {
    const person = userEvent.setup();
    renderDialog(() => ({ ok: true, message: 'L’invitation a été envoyée à new@club.example.' }));

    await fillAndSend(person);

    const toast = await findToast();
    expect(toast).toHaveTextContent('L’invitation a été envoyée à new@club.example.');
    expect(toast).toHaveAttribute('data-type', 'success');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the dialog open and tells a failure inside it, not in a toast', async () => {
    const person = userEvent.setup();
    renderDialog(() =>
      data(
        { ok: false, message: 'Cette adresse a déjà une invitation en attente.' },
        { status: 400 },
      ),
    );

    await fillAndSend(person);

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('déjà une invitation');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Adresse email à inviter')).toHaveValue('new@club.example');
  });

  it('does not show an old failure when it is opened again', async () => {
    const person = userEvent.setup();
    renderDialog(() => data({ ok: false, message: 'Échec.' }, { status: 400 }));

    await fillAndSend(person);
    await screen.findByRole('alert');
    await person.click(screen.getByRole('button', { name: 'Annuler' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));

    await screen.findByRole('dialog');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
