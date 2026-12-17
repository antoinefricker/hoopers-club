import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { AssignmentChoice } from './assignment-choices';
import { AssignmentsField } from './assignments-field';

const choices: AssignmentChoice[] = [
  { role: 'admin', label: 'Administrateur', scopes: [{ value: 'global', label: 'Global' }] },
  { role: 'manager', label: 'Gestionnaire', scopes: [{ value: 'global', label: 'Global' }] },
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

/** What the field posts: one `assignment` value per role. */
function posted(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLInputElement>('input[name="assignment"]'),
    (input) => input.value,
  );
}

async function add(person: ReturnType<typeof userEvent.setup>, role: string, scope?: string) {
  await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), role);
  if (scope)
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), scope);
  await person.click(screen.getByRole('button', { name: 'Ajouter' }));
}

describe('AssignmentsField', () => {
  it('starts with no role and posts nothing', () => {
    const { container } = render(<AssignmentsField choices={choices} />);

    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(posted(container)).toEqual([]);
  });

  it('adds a role as a badge and posts the pair', async () => {
    const person = userEvent.setup();
    const { container } = render(<AssignmentsField choices={choices} />);

    await add(person, 'editor', 'scope-2');

    expect(screen.getByText('Éditeur · Équipe jeunes')).toBeVisible();
    expect(posted(container)).toEqual(['editor:scope-2']);
  });

  it('removes a role from its badge, and posts what is left', async () => {
    const person = userEvent.setup();
    const { container } = render(<AssignmentsField choices={choices} />);
    await add(person, 'editor');
    await add(person, 'member', 'scope-1');
    expect(posted(container)).toEqual(['editor:global', 'member:scope-1']);

    await person.click(screen.getByRole('button', { name: 'Retirer le rôle Éditeur · global' }));

    expect(posted(container)).toEqual(['member:scope-1']);
  });

  it('lists the roles highest first, global before scoped', async () => {
    const person = userEvent.setup();
    const { container } = render(<AssignmentsField choices={choices} />);

    await add(person, 'member', 'scope-1');
    await add(person, 'editor', 'scope-1');
    await add(person, 'editor');
    await add(person, 'manager');

    expect(posted(container)).toEqual([
      'manager:global',
      'editor:global',
      'editor:scope-1',
      'member:scope-1',
    ]);
  });

  it('starts from the given roles', () => {
    const { container } = render(
      <AssignmentsField
        choices={choices}
        defaultItems={[
          { value: 'editor:scope-1', role: 'editor', scope: 'Partenaires' },
          { value: 'admin:global', role: 'admin', scope: null },
        ]}
      />,
    );

    expect(screen.getByText('Éditeur · Partenaires')).toBeVisible();
    expect(posted(container)).toEqual(['admin:global', 'editor:scope-1']);
  });

  it('refuses the same pair twice, inline, in French', async () => {
    const person = userEvent.setup();
    render(
      <AssignmentsField
        choices={choices}
        defaultItems={[{ value: 'editor:scope-1', role: 'editor', scope: 'Partenaires' }]}
      />,
    );

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-1');

    expect(screen.getByRole('alert')).toHaveTextContent('Ce rôle est déjà donné sur ce périmètre.');
  });

  it('stops adding at the maximum', async () => {
    const person = userEvent.setup();
    render(<AssignmentsField choices={choices} max={2} />);

    await add(person, 'editor');
    await add(person, 'manager');

    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
    expect(screen.getByText('Une invitation ne peut pas donner plus de 2 rôles.')).toBeVisible();
  });
});
