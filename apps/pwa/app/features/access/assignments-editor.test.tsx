import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { AssignmentChoice } from './assignment-choices';
import { type AssignmentItem, AssignmentsEditor, sortAssignmentItems } from './assignments-editor';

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

const items: AssignmentItem[] = [
  { value: 'member:global', role: 'member', scope: null },
  { value: 'editor:scope-1', role: 'editor', scope: 'Partenaires' },
];

const options = (select: HTMLElement) =>
  Array.from(select.querySelectorAll('option'), (option) => option.textContent);

function renderEditor(props: Partial<React.ComponentProps<typeof AssignmentsEditor>> = {}) {
  const onAdd = vi.fn();
  const onRemove = vi.fn();
  render(
    <AssignmentsEditor
      choices={choices}
      items={items}
      onAdd={onAdd}
      onRemove={onRemove}
      {...props}
    />,
  );
  return { onAdd, onRemove };
}

describe('AssignmentsEditor', () => {
  it('shows each role as a badge: blue when global, grey with its scope otherwise', () => {
    renderEditor();

    const global = screen
      .getByText('Membre', { selector: '[data-slot="badge"]' })
      .closest('[data-slot="badge"]');
    const scoped = screen.getByText('Éditeur · Partenaires').closest('[data-slot="badge"]');
    expect(global).toHaveAttribute('data-variant', 'info');
    expect(scoped).toHaveAttribute('data-variant', 'secondary');
  });

  it('removes a role from the × button of its badge, named after the role and its scope', async () => {
    const person = userEvent.setup();
    const { onRemove } = renderEditor();

    await person.click(screen.getByRole('button', { name: 'Retirer le rôle Membre · global' }));
    await person.click(
      screen.getByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    );

    expect(onRemove.mock.calls).toEqual([['member:global'], ['editor:scope-1']]);
  });

  it('has no × button on a role that cannot be removed', () => {
    renderEditor({ items: [{ ...items[0]!, removable: false }, items[1]!] });

    expect(
      screen.queryByRole('button', { name: 'Retirer le rôle Membre · global' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    ).toBeInTheDocument();
  });

  it('says nothing without a role, unless it is given a message', () => {
    const { unmount } = render(
      <AssignmentsEditor choices={choices} items={[]} onAdd={() => {}} onRemove={() => {}} />,
    );
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    unmount();

    render(
      <AssignmentsEditor
        choices={choices}
        items={[]}
        onAdd={() => {}}
        onRemove={() => {}}
        emptyMessage="Aucun rôle supplémentaire."
      />,
    );
    expect(screen.getByText('Aucun rôle supplémentaire.')).toBeInTheDocument();
  });

  it('writes a visible « Rôle » and « Périmètre » label above the selects, linked to them', () => {
    renderEditor();

    expect(screen.getByText('Rôle', { selector: 'label' })).toHaveAttribute(
      'for',
      screen.getByLabelText('Rôle à ajouter').id,
    );
    expect(screen.getByText('Périmètre', { selector: 'label' })).toHaveAttribute(
      'for',
      screen.getByLabelText('Périmètre du rôle à ajouter').id,
    );
  });

  it('offers the roles it is given, then the scopes of the chosen role, and adds the pair', async () => {
    const person = userEvent.setup();
    const { onAdd } = renderEditor();

    const role = screen.getByLabelText('Rôle à ajouter');
    expect(options(role)).toEqual(['Choisir un rôle…', 'Administrateur', 'Éditeur', 'Membre']);
    expect(screen.getByLabelText('Périmètre du rôle à ajouter')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();

    await person.selectOptions(role, 'editor');
    expect(options(screen.getByLabelText('Périmètre du rôle à ajouter'))).toEqual([
      'Global',
      'Partenaires',
      'Équipe jeunes',
    ]);
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-2');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect(onAdd).toHaveBeenCalledWith('editor:scope-2');
    // The row is ready for the next role.
    expect(role).toHaveValue('');
  });

  it('keeps the scope when the new role allows it, and fixes an admin on « Global »', async () => {
    const person = userEvent.setup();
    renderEditor();
    const role = screen.getByLabelText('Rôle à ajouter');
    const scope = screen.getByLabelText('Périmètre du rôle à ajouter');

    await person.selectOptions(role, 'editor');
    await person.selectOptions(scope, 'scope-1');
    await person.selectOptions(role, 'member');
    expect(options(scope)).toEqual(['Partenaires']);
    expect(scope).toHaveValue('scope-1');

    await person.selectOptions(role, 'admin');
    expect(scope).toBeDisabled();
    expect(scope).toHaveValue('global');
  });

  it('refuses a role already held on that scope, inline, in French', async () => {
    const person = userEvent.setup();
    const { onAdd } = renderEditor();

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-1');

    expect(screen.getByRole('alert')).toHaveTextContent('Ce rôle est déjà donné sur ce périmètre.');
    expect(screen.getByLabelText('Rôle à ajouter')).toBeInvalid();
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
    expect(onAdd).not.toHaveBeenCalled();
  });

  describe('a role that overlaps a role held', () => {
    async function tryToAdd(
      person: ReturnType<typeof userEvent.setup>,
      role: string,
      scope?: string,
    ) {
      await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), role);
      if (scope) {
        await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), scope);
      }
      await person.click(screen.getByRole('button', { name: 'Ajouter' }));
    }

    it('adds nothing at once when an existing role covers it, and asks which one to keep', async () => {
      const person = userEvent.setup();
      const { onAdd } = renderEditor({
        items: [{ value: 'editor:global', role: 'editor', scope: null }],
      });

      await tryToAdd(person, 'editor', 'scope-1');

      expect(onAdd).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        '« Éditeur · Partenaires » est déjà couvert par « Éditeur · global ».',
      );
      expect(screen.getByRole('button', { name: 'Garder l’ancien' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Garder le nouveau' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
    });

    it('keeps the old role: nothing changes and the row is ready again', async () => {
      const person = userEvent.setup();
      const { onAdd, onRemove } = renderEditor({
        items: [{ value: 'editor:global', role: 'editor', scope: null }],
      });
      await tryToAdd(person, 'editor', 'scope-1');

      await person.click(screen.getByRole('button', { name: 'Garder l’ancien' }));

      expect(onAdd).not.toHaveBeenCalled();
      expect(onRemove).not.toHaveBeenCalled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Rôle à ajouter')).toHaveValue('');
    });

    it('keeps the new role: removes the old one, then adds it', async () => {
      const person = userEvent.setup();
      const calls: string[] = [];
      renderEditor({
        items: [{ value: 'editor:global', role: 'editor', scope: null }],
        onAdd: (value: string) => calls.push(`add ${value}`),
        onRemove: (value: string) => calls.push(`remove ${value}`),
      });
      await tryToAdd(person, 'editor', 'scope-1');

      await person.click(screen.getByRole('button', { name: 'Garder le nouveau' }));

      expect(calls).toEqual(['remove editor:global', 'add editor:scope-1']);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('tells that the new role covers the roles held, and takes every one of them back', async () => {
      const person = userEvent.setup();
      const onReplace = vi.fn();
      renderEditor({
        items: [
          { value: 'editor:scope-1', role: 'editor', scope: 'Partenaires' },
          { value: 'member:scope-2', role: 'member', scope: 'Équipe jeunes' },
        ],
        onReplace,
      });

      await tryToAdd(person, 'admin');

      expect(screen.getByRole('alert')).toHaveTextContent(
        '« Administrateur · global » couvre « Éditeur · Partenaires » et « Membre · Équipe jeunes », déjà donnés.',
      );
      expect(screen.getByRole('button', { name: 'Garder les anciens' })).toBeInTheDocument();
      await person.click(screen.getByRole('button', { name: 'Garder le nouveau' }));

      expect(onReplace).toHaveBeenCalledWith('admin:global', ['editor:scope-1', 'member:scope-2']);
    });

    it('cannot keep the new role over a role that may not be removed', async () => {
      const person = userEvent.setup();
      renderEditor({
        items: [{ value: 'editor:global', role: 'editor', scope: null, removable: false }],
      });

      await tryToAdd(person, 'editor', 'scope-1');

      expect(screen.getByRole('alert')).toHaveTextContent('Vous ne pouvez pas retirer ce rôle.');
      expect(screen.queryByRole('button', { name: 'Garder le nouveau' })).not.toBeInTheDocument();
    });

    it('drops the question when the role or the scope is changed', async () => {
      const person = userEvent.setup();
      renderEditor({ items: [{ value: 'editor:global', role: 'editor', scope: null }] });
      await tryToAdd(person, 'editor', 'scope-1');

      await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-2');

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('adds at once a role that adds something', async () => {
      const person = userEvent.setup();
      const { onAdd } = renderEditor({
        items: [{ value: 'member:global', role: 'member', scope: null }],
      });

      await tryToAdd(person, 'editor', 'scope-1');

      expect(onAdd).toHaveBeenCalledWith('editor:scope-1');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('stops adding at the maximum and says why', () => {
    renderEditor({ max: 2, maxMessage: 'Pas plus de 2 rôles.' });

    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
    expect(screen.getByText('Pas plus de 2 rôles.')).toBeVisible();
  });

  it('does not show the add row when nothing can be added', () => {
    renderEditor({ choices: [] });

    expect(screen.queryByLabelText('Rôle à ajouter')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(2);
  });

  it('does not submit a surrounding form', async () => {
    const person = userEvent.setup();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <AssignmentsEditor choices={choices} items={items} onAdd={() => {}} onRemove={() => {}} />
      </form>,
    );

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'admin');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));
    await person.click(screen.getByRole('button', { name: 'Retirer le rôle Membre · global' }));

    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('sortAssignmentItems', () => {
  it('puts the highest role first, then global before scoped at the same role, then by scope', () => {
    const sorted = sortAssignmentItems([
      { value: 'editor:b', role: 'editor', scope: 'Zèbre' },
      { value: 'editor:global', role: 'editor', scope: null },
      { value: 'manager:a', role: 'manager', scope: 'Alpha' },
      { value: 'editor:a', role: 'editor', scope: 'Alpha' },
      { value: 'admin:global', role: 'admin', scope: null },
    ]);

    expect(sorted.map((item) => item.value)).toEqual([
      'admin:global',
      'manager:a',
      'editor:global',
      'editor:a',
      'editor:b',
    ]);
  });
});
