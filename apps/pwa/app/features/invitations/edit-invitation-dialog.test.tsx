import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, data } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import type { AssignmentChoice } from '../access/assignment-choices';
import { EditInvitationDialog } from './edit-invitation-dialog';

const choices: AssignmentChoice[] = [
  { role: 'manager', label: 'Gestionnaire', scopes: [{ value: 'global', label: 'Global' }] },
  {
    role: 'editor',
    label: 'Éditeur',
    scopes: [
      { value: 'global', label: 'Global' },
      { value: 'scope-1', label: 'Partenaires' },
    ],
  },
];
const invitation = {
  id: 'inv-1',
  email: 'coach@club.example',
  assignments: [
    { value: 'manager:global', role: 'manager' as const, scope: null },
    { value: 'editor:scope-1', role: 'editor' as const, scope: 'Partenaires' },
  ],
};

function renderDialog(answer: () => unknown) {
  const submissions: [string, string][][] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/invitations',
      Component: () => <EditInvitationDialog invitation={invitation} choices={choices} />,
      action: async ({ request }) => {
        submissions.push([...(await request.formData()).entries()] as [string, string][]);
        return answer();
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/invitations']} />);
  return submissions;
}

const open = (person: ReturnType<typeof userEvent.setup>) =>
  person.click(
    screen.getByRole('button', { name: 'Modifier les rôles de l’invitation à coach@club.example' }),
  );

describe('EditInvitationDialog', () => {
  it('opens with one badge per current assignment', async () => {
    const person = userEvent.setup();
    renderDialog(() => null);

    await open(person);

    expect(
      await screen.findByRole('button', { name: 'Retirer le rôle Gestionnaire · global' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    ).toBeVisible();
    expect(screen.getByText(/aucun email n’est envoyé/)).toBeInTheDocument();
  });

  it('posts the new set with the id of the invitation, and tells the success in a toast', async () => {
    const person = userEvent.setup();
    const submissions = renderDialog(() => ({
      ok: true,
      message: 'Les rôles de l’invitation ont été modifiés.',
    }));
    await open(person);
    await person.click(
      await screen.findByRole('button', { name: 'Retirer le rôle Gestionnaire · global' }),
    );

    await person.click(screen.getByRole('button', { name: 'Enregistrer les rôles' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        [
          ['intent', 'update'],
          ['id', 'inv-1'],
          ['assignment', 'editor:scope-1'],
        ],
      ]),
    );
    const toast = await findToast();
    expect(toast).toHaveTextContent('Les rôles de l’invitation ont été modifiés.');
    expect(toast).toHaveAttribute('data-type', 'success');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says that the account will be a reader at least once every role is taken back', async () => {
    const person = userEvent.setup();
    renderDialog(() => null);
    await open(person);
    const message = 'Aucun rôle attribué : ce compte sera lecteur au minimum.';
    await screen.findByRole('button', { name: 'Retirer le rôle Gestionnaire · global' });
    expect(screen.queryByText(message)).not.toBeInTheDocument();

    await person.click(
      screen.getByRole('button', { name: 'Retirer le rôle Gestionnaire · global' }),
    );
    await person.click(
      screen.getByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    );

    expect(screen.getByText(message)).toBeVisible();
  });

  it('can post no assignment at all: a plain viewer invitation', async () => {
    const person = userEvent.setup();
    const submissions = renderDialog(() => ({ ok: true, message: 'Fait.' }));
    await open(person);
    await person.click(
      await screen.findByRole('button', { name: 'Retirer le rôle Gestionnaire · global' }),
    );
    await person.click(
      screen.getByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    );

    await person.click(screen.getByRole('button', { name: 'Enregistrer les rôles' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        [
          ['intent', 'update'],
          ['id', 'inv-1'],
        ],
      ]),
    );
  });

  it('tells a failure inside the dialog, not in a toast', async () => {
    const person = userEvent.setup();
    renderDialog(() => data({ ok: false, message: 'Cette invitation a expiré.' }, { status: 400 }));
    await open(person);

    await person.click(await screen.findByRole('button', { name: 'Enregistrer les rôles' }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Cette invitation a expiré.',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
