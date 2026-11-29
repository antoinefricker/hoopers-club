import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { authClient } from '~/lib/auth.client';

import { EmailForm, NameForm, PasswordForm } from './account-forms';

vi.mock('~/lib/auth.client', () => ({
  authClient: { updateUser: vi.fn(), changeEmail: vi.fn(), changePassword: vi.fn() },
}));

const updateUser = authClient.updateUser as unknown as Mock;
const changeEmail = authClient.changeEmail as unknown as Mock;
const changePassword = authClient.changePassword as unknown as Mock;

const ok = { data: {}, error: null };

function renderForm(Component: () => React.ReactElement) {
  const Stub = createRoutesStub([{ path: '/compte', Component, loader: () => null }]);
  return render(<Stub initialEntries={['/compte']} />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('NameForm', () => {
  it('shows the current name and saves a new one', async () => {
    updateUser.mockResolvedValue(ok);
    const person = userEvent.setup();
    renderForm(() => <NameForm name="Camille" />);

    const field = await screen.findByLabelText('Nom');
    expect(field).toHaveValue('Camille');
    await person.clear(field);
    await person.type(field, '  Camille Martin  ');
    await person.click(screen.getByRole('button', { name: 'Enregistrer le nom' }));

    expect(updateUser).toHaveBeenCalledWith({ name: 'Camille Martin' });
    expect(await screen.findByRole('status')).toHaveTextContent('Votre nom a été enregistré.');
  });

  it('shows a French error when saving fails', async () => {
    updateUser.mockResolvedValue({ data: null, error: { status: 429 } });
    const person = userEvent.setup();
    renderForm(() => <NameForm name="Camille" />);

    await person.click(await screen.findByRole('button', { name: 'Enregistrer le nom' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de tentatives.');
  });
});

describe('EmailForm', () => {
  it('asks for the change and explains the two confirmations, naming the current address', async () => {
    changeEmail.mockResolvedValue(ok);
    const person = userEvent.setup();
    renderForm(() => <EmailForm email="camille@club.example" />);

    await person.type(
      await screen.findByLabelText('Nouvelle adresse email'),
      '  New@Club.Example ',
    );
    await person.click(screen.getByRole('button', { name: 'Changer d’adresse' }));

    expect(changeEmail).toHaveBeenCalledWith({
      newEmail: 'new@club.example',
      callbackURL: '/compte?email=confirm',
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(
      'Si le changement est possible, un email a été envoyé à camille@club.example',
    );
    expect(status).toHaveTextContent('seconde confirmation');
    expect(screen.getByLabelText('Nouvelle adresse email')).toHaveValue('');
  });

  it('gives the same answer whatever the address, never saying whether it is taken', async () => {
    changeEmail.mockResolvedValue(ok);
    const person = userEvent.setup();
    renderForm(() => <EmailForm email="camille@club.example" />);

    await person.type(await screen.findByLabelText('Nouvelle adresse email'), 'taken@club.example');
    await person.click(screen.getByRole('button', { name: 'Changer d’adresse' }));

    expect(await screen.findByRole('status')).not.toHaveTextContent(/déjà|existe|utilisée|pris/);
  });

  it('refuses the address the account already has, without calling the server', async () => {
    const person = userEvent.setup();
    renderForm(() => <EmailForm email="camille@club.example" />);

    await person.type(
      await screen.findByLabelText('Nouvelle adresse email'),
      'CAMILLE@club.example',
    );
    await person.click(screen.getByRole('button', { name: 'Changer d’adresse' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cette adresse est déjà celle de votre compte.',
    );
    expect(changeEmail).not.toHaveBeenCalled();
  });

  it('shows a French error when the request fails', async () => {
    changeEmail.mockResolvedValue({ data: null, error: { status: 429 } });
    const person = userEvent.setup();
    renderForm(() => <EmailForm email="camille@club.example" />);

    await person.type(await screen.findByLabelText('Nouvelle adresse email'), 'new@club.example');
    await person.click(screen.getByRole('button', { name: 'Changer d’adresse' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de tentatives.');
  });
});

describe('PasswordForm', () => {
  async function fill(
    person: ReturnType<typeof userEvent.setup>,
    current: string,
    next: string,
    confirmation: string,
  ) {
    await person.type(await screen.findByLabelText('Mot de passe actuel'), current);
    await person.type(screen.getByLabelText('Nouveau mot de passe'), next);
    await person.type(screen.getByLabelText('Confirmer le nouveau mot de passe'), confirmation);
    await person.click(screen.getByRole('button', { name: 'Changer de mot de passe' }));
  }

  it('changes the password with the current one and closes the other sessions', async () => {
    changePassword.mockResolvedValue(ok);
    const person = userEvent.setup();
    renderForm(() => <PasswordForm />);

    await fill(person, 'the-current-password', 'a-brand-new-password', 'a-brand-new-password');

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'the-current-password',
      newPassword: 'a-brand-new-password',
      revokeOtherSessions: true,
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Vos autres connexions ont été fermées.',
    );
    expect(screen.getByLabelText('Mot de passe actuel')).toHaveValue('');
  });

  it('shows a French error for a wrong current password, and keeps what was typed', async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { code: 'INVALID_PASSWORD', status: 400 },
    });
    const person = userEvent.setup();
    renderForm(() => <PasswordForm />);

    await fill(person, 'not-the-right-one', 'a-brand-new-password', 'a-brand-new-password');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Le mot de passe actuel est incorrect.',
    );
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue('a-brand-new-password');
  });

  it('refuses a short password and two different passwords without calling the server', async () => {
    const person = userEvent.setup();
    renderForm(() => <PasswordForm />);

    // The browser's minlength would block a short password, so submit the form directly.
    const form = (await screen.findByLabelText('Mot de passe actuel')).closest('form')!;
    await person.type(screen.getByLabelText('Mot de passe actuel'), 'the-current-password');
    await person.type(screen.getByLabelText('Nouveau mot de passe'), 'short');
    await person.type(screen.getByLabelText('Confirmer le nouveau mot de passe'), 'short');
    form.noValidate = true;
    await person.click(screen.getByRole('button', { name: 'Changer de mot de passe' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('au moins 12 caractères');

    await person.clear(screen.getByLabelText('Nouveau mot de passe'));
    await person.type(screen.getByLabelText('Nouveau mot de passe'), 'a-brand-new-password');
    await person.click(screen.getByRole('button', { name: 'Changer de mot de passe' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Les deux mots de passe ne sont pas identiques.',
    );

    expect(changePassword).not.toHaveBeenCalled();
  });
});
