import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { AssignmentChoice } from './assignment-choices';
import { AssignmentsField } from './assignments-field';

const choices: AssignmentChoice[] = [
  { role: 'admin', label: 'Administrateur', scopes: [{ value: 'global', label: 'Global' }] },
  {
    role: 'editor',
    label: 'Éditeur',
    scopes: [
      { value: 'global', label: 'Global' },
      { value: 'scope-1', label: 'Partenaires' },
      { value: 'scope-2', label: 'Équipe jeunes' },
    ],
  },
  { role: 'member', label: 'Membre', scopes: [{ value: 'scope-1', label: 'Partenaires' }] },
];

/** What the field posts: one `assignment` value per chosen row. */
function posted(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLInputElement>('input[name="assignment"]'),
    (input) => input.value,
  );
}

const options = (select: HTMLElement) =>
  Array.from(select.querySelectorAll('option'), (option) => option.textContent);

describe('AssignmentsField', () => {
  it('starts with no row, and says nothing is given until a role is added', () => {
    const { container } = render(<AssignmentsField choices={choices} />);

    expect(screen.queryByLabelText(/^Rôle/)).not.toBeInTheDocument();
    expect(posted(container)).toEqual([]);
  });

  it('adds a row with a role select and a scope select, and posts the pair', async () => {
    const person = userEvent.setup();
    const { container } = render(<AssignmentsField choices={choices} />);

    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));
    await person.selectOptions(screen.getByLabelText('Rôle 1'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre 1'), 'scope-2');

    expect(posted(container)).toEqual(['editor:scope-2']);
  });

  it('offers the scopes of the chosen role only, and keeps the scope when the new role allows it', async () => {
    const person = userEvent.setup();
    render(<AssignmentsField choices={choices} />);
    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));

    await person.selectOptions(screen.getByLabelText('Rôle 1'), 'editor');
    expect(options(screen.getByLabelText('Périmètre 1'))).toEqual([
      'Global',
      'Partenaires',
      'Équipe jeunes',
    ]);
    await person.selectOptions(screen.getByLabelText('Périmètre 1'), 'scope-1');
    await person.selectOptions(screen.getByLabelText('Rôle 1'), 'member');

    expect(options(screen.getByLabelText('Périmètre 1'))).toEqual(['Partenaires']);
    expect(screen.getByLabelText('Périmètre 1')).toHaveValue('scope-1');
  });

  it('fixes the scope on « Global » and disables it for an admin', async () => {
    const person = userEvent.setup();
    const { container } = render(<AssignmentsField choices={choices} />);
    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));
    await person.selectOptions(screen.getByLabelText('Rôle 1'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre 1'), 'scope-1');

    await person.selectOptions(screen.getByLabelText('Rôle 1'), 'admin');

    expect(screen.getByLabelText('Périmètre 1')).toBeDisabled();
    expect(screen.getByLabelText('Périmètre 1')).toHaveValue('global');
    expect(posted(container)).toEqual(['admin:global']);
  });

  it('adds and removes rows, and posts every chosen pair', async () => {
    const person = userEvent.setup();
    const { container } = render(<AssignmentsField choices={choices} />);

    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));
    await person.selectOptions(screen.getByLabelText('Rôle 1'), 'editor');
    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));
    await person.selectOptions(screen.getByLabelText('Rôle 2'), 'member');
    expect(posted(container)).toEqual(['editor:global', 'member:scope-1']);

    await person.click(screen.getByRole('button', { name: 'Retirer le rôle 1' }));

    expect(posted(container)).toEqual(['member:scope-1']);
    expect(screen.getByLabelText('Rôle 1')).toHaveValue('member');
  });

  it('starts from the given pairs', () => {
    const { container } = render(
      <AssignmentsField choices={choices} defaultValues={['editor:scope-1', 'admin:global']} />,
    );

    expect(screen.getByLabelText('Rôle 1')).toHaveValue('editor');
    expect(screen.getByLabelText('Périmètre 1')).toHaveValue('scope-1');
    expect(screen.getByLabelText('Rôle 2')).toHaveValue('admin');
    expect(posted(container)).toEqual(['editor:scope-1', 'admin:global']);
  });

  it('refuses the same pair twice, inline, in French', async () => {
    const person = userEvent.setup();
    render(<AssignmentsField choices={choices} defaultValues={['editor:scope-1']} />);

    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));
    await person.selectOptions(screen.getByLabelText('Rôle 2'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre 2'), 'scope-1');

    expect(screen.getByRole('alert')).toHaveTextContent('Ce rôle est déjà donné sur ce périmètre.');
    expect(screen.getByLabelText('Rôle 2')).toBeInvalid();
  });

  it('stops adding rows at the maximum', async () => {
    const person = userEvent.setup();
    render(<AssignmentsField choices={choices} max={2} />);

    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));
    await person.click(screen.getByRole('button', { name: 'Ajouter un rôle' }));

    expect(screen.getByRole('button', { name: 'Ajouter un rôle' })).toBeDisabled();
    expect(screen.getByText('Une invitation ne peut pas donner plus de 2 rôles.')).toBeVisible();
  });

  describe('single', () => {
    it('shows one empty row with no add or remove button, and posts nothing until a role is chosen', async () => {
      const person = userEvent.setup();
      const { container } = render(<AssignmentsField choices={choices} single />);

      expect(screen.getByLabelText('Rôle')).toHaveValue('');
      expect(screen.getByLabelText('Rôle')).toBeRequired();
      expect(screen.getByLabelText('Périmètre')).toBeDisabled();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(posted(container)).toEqual([]);

      await person.selectOptions(screen.getByLabelText('Rôle'), 'editor');
      await person.selectOptions(screen.getByLabelText('Périmètre'), 'scope-2');
      expect(posted(container)).toEqual(['editor:scope-2']);
    });
  });
});
