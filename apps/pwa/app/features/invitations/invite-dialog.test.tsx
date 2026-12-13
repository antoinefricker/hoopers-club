import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, data } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { InviteDialog } from './invite-dialog';

const options = [{ value: 'editor:scope-1', label: 'Éditeur · Partenaires' }];

/** The dialog sits on another page, and posts to the invitations route. */
function renderDialog(answer: () => unknown) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    { path: '/admin/utilisateurs', Component: () => <InviteDialog options={options} /> },
    {
      path: '/admin/invitations',
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()) as Record<string, string>);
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
  await person.selectOptions(screen.getByLabelText('Rôle'), 'editor:scope-1');
  await person.click(screen.getByRole('button', { name: 'Envoyer l’invitation' }));
}

describe('InviteDialog', () => {
  it('posts the invitation to the invitations route, from another page', async () => {
    const person = userEvent.setup();
    const submissions = renderDialog(() => ({ ok: true, message: 'Envoyée.' }));

    await fillAndSend(person);

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        { intent: 'create', email: 'new@club.example', assignment: 'editor:scope-1' },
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
