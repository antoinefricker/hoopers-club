import type { BlockTypeRuleSummary } from '@hoopers-club/core/layouts/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { type BlockTypesActionData, BlockTypesScreen } from './block-types-screen';

const rule = (overrides: Partial<BlockTypeRuleSummary> = {}): BlockTypeRuleSummary => ({
  id: 'r1',
  contentType: 'page',
  blockType: 'markdown',
  label: 'Texte',
  registered: true,
  scopeId: null,
  scopeLabel: null,
  minRoleToAdd: null,
  ...overrides,
});

const blockTypes = [
  { type: 'markdown', label: 'Texte' },
  { type: 'gallery', label: 'Galerie' },
];
const scopes = [{ id: 's1', label: 'Jeunes' }];

function renderScreen(
  options: { rules?: BlockTypeRuleSummary[]; result?: BlockTypesActionData } = {},
) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/types-de-blocs',
      Component: () => (
        <BlockTypesScreen
          rules={options.rules ?? [rule()]}
          blockTypes={blockTypes}
          scopes={scopes}
          result={options.result}
        />
      ),
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()));
        return null;
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/types-de-blocs']} />);
  return { submissions };
}

describe('BlockTypesScreen', () => {
  it('explains that rules only add and that deleting one keeps the blocks, in a help dialog', async () => {
    const user = userEvent.setup();
    renderScreen();

    // Not a paragraph under the title: the explanation is behind the help button.
    expect(screen.queryByText(/Les règles ne font qu’ajouter des droits/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aide sur les types de blocs' }));
    expect(screen.getByText(/Les règles ne font qu’ajouter des droits/)).toBeInTheDocument();
    expect(screen.getByText(/ne supprime aucun bloc existant/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByText(/Les règles ne font qu’ajouter des droits/)).not.toBeInTheDocument();
  });

  it('has one table per content type with its own rules', () => {
    renderScreen({
      rules: [
        rule({ id: 'r1', label: 'Texte' }),
        rule({ id: 'r2', contentType: 'post', blockType: 'gallery', label: 'Galerie' }),
      ],
    });

    const pages = within(screen.getByRole('table', { name: 'Règles des blocs : Pages' }));
    const posts = within(screen.getByRole('table', { name: 'Règles des blocs : Articles' }));
    expect(pages.getByText('Texte')).toBeInTheDocument();
    expect(pages.queryByText('Galerie')).not.toBeInTheDocument();
    expect(posts.getByText('Galerie')).toBeInTheDocument();
  });

  it('shows the scope and the role needed to add the block', () => {
    renderScreen({
      rules: [
        rule({ id: 'r1', label: 'Texte' }),
        rule({
          id: 'r2',
          blockType: 'gallery',
          label: 'Galerie',
          scopeId: 's1',
          scopeLabel: 'Jeunes',
          minRoleToAdd: 'manager',
        }),
      ],
    });

    const everyone = screen.getByRole('row', { name: /Texte/ });
    expect(within(everyone).getByText('Tous les périmètres')).toBeInTheDocument();
    expect(within(everyone).getByText('Tous les éditeurs')).toBeInTheDocument();
    const restricted = screen.getByRole('row', { name: /Galerie/ });
    expect(within(restricted).getByText('Jeunes')).toBeInTheDocument();
    expect(within(restricted).getByText('Gestionnaire')).toBeInTheDocument();
  });

  it('marks a rule whose block type is no longer registered', () => {
    renderScreen({ rules: [rule({ label: 'old_block', registered: false })] });

    expect(screen.getByText('old_block')).toBeInTheDocument();
    expect(screen.getByText('Type inconnu')).toBeInTheDocument();
  });

  it('says so when a content type has no rule', () => {
    renderScreen({ rules: [] });

    expect(
      screen.getAllByText('Aucune règle : personne ne peut ajouter de bloc à ce type de contenu.'),
    ).toHaveLength(2);
  });

  it('deletes a rule after asking', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();

    await user.click(screen.getByRole('button', { name: /Supprimer la règle Texte/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/déjà présents restent en place/)).toBeInTheDocument();
    expect(submissions).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer la règle' }));

    await expect.poll(() => submissions).toEqual([{ intent: 'delete', id: 'r1' }]);
  });

  it('adds a rule for a content type, a scope and a role', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();
    const posts = within(screen.getByRole('region', { name: 'Articles' }));

    await user.selectOptions(posts.getByLabelText('Type de bloc'), 'gallery');
    await user.selectOptions(posts.getByLabelText('Périmètre'), 's1');
    await user.selectOptions(posts.getByLabelText('Pour l’ajouter'), 'admin');
    await user.click(posts.getByRole('button', { name: 'Ajouter la règle' }));

    await expect
      .poll(() => submissions)
      .toEqual([
        {
          intent: 'create',
          contentType: 'post',
          blockType: 'gallery',
          scopeId: 's1',
          minRoleToAdd: 'admin',
        },
      ]);
  });

  it('adds a rule for everyone by default', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();
    const pages = within(screen.getByRole('region', { name: 'Pages' }));

    await user.click(pages.getByRole('button', { name: 'Ajouter la règle' }));

    await expect
      .poll(() => submissions)
      .toEqual([
        {
          intent: 'create',
          contentType: 'page',
          blockType: 'markdown',
          scopeId: '',
          minRoleToAdd: '',
        },
      ]);
  });

  it('shows the answer of an action', async () => {
    renderScreen({ result: { ok: false, message: 'Cette règle existe déjà.' } });

    expect(await findToast()).toHaveTextContent('Cette règle existe déjà.');
  });
});
