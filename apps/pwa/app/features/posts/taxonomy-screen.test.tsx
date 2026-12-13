import type { TaxonomyEntry } from '@hoopers-club/core/posts/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useActionData } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import {
  type TaxonomyActionData,
  type TaxonomyParams,
  TaxonomyScreen,
  taxonomyUrl,
} from './taxonomy-screen';

const categories: TaxonomyEntry[] = [
  { id: 'c1', slug: 'communiques', label: 'Communiqués', postCount: 3 },
  { id: 'c2', slug: 'matchs', label: 'Matchs', postCount: 0 },
];
const tags: TaxonomyEntry[] = [
  { id: 't1', slug: 'u13', label: 'U13', postCount: 1 },
  { id: 't2', slug: 'u15', label: 'U15', postCount: 0 },
];

const noParams: TaxonomyParams = {
  categories: { query: '', page: 1 },
  tags: { query: '', page: 1 },
};

function renderScreen(
  options: {
    result?: TaxonomyActionData;
    answer?: TaxonomyActionData;
    params?: TaxonomyParams;
    categoryTotal?: number;
    list?: { categories?: TaxonomyEntry[]; tags?: TaxonomyEntry[] };
  } = {},
) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/categories',
      Component: () => {
        const answered = useActionData() as TaxonomyActionData;
        const cats = options.list?.categories ?? categories;
        const tgs = options.list?.tags ?? tags;
        return (
          <TaxonomyScreen
            categories={{
              items: cats,
              total: options.categoryTotal ?? cats.length,
              page: options.params?.categories.page ?? 1,
              pageSize: 20,
            }}
            tags={{ items: tgs, total: tgs.length, page: 1, pageSize: 20 }}
            params={options.params ?? noParams}
            result={answered ?? options.result}
          />
        );
      },
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()) as Record<string, string>);
        return options.answer ?? null;
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/categories']} />);
  return { submissions };
}

const section = (name: string) => screen.getByRole('region', { name });

describe('TaxonomyScreen', () => {
  it('lists the categories and the tags with their address and the number of posts', () => {
    renderScreen();

    const cats = within(section('Catégories'));
    expect(cats.getByRole('row', { name: /Communiqués communiques 3/ })).toBeInTheDocument();
    expect(cats.getByRole('row', { name: /Matchs matchs 0/ })).toBeInTheDocument();
    const tgs = within(section('Étiquettes'));
    expect(tgs.getByRole('row', { name: /U13 u13 1/ })).toBeInTheDocument();
  });

  it('keeps the counter column at 90px and the actions column to the minimum', () => {
    renderScreen();

    const cats = within(section('Catégories'));
    expect(cats.getByRole('columnheader', { name: 'Articles' })).toHaveClass('w-[90px]');
    const actions = cats.getByRole('columnheader', { name: 'Actions' });
    expect(actions).toHaveClass('w-px');
    expect(within(actions).getByText('Actions')).toHaveClass('sr-only');
  });

  it('says so when a vocabulary is empty, or when a search finds nothing', () => {
    renderScreen({ list: { categories: [], tags: [] } });
    expect(screen.getByText('Aucune catégorie pour le moment.')).toBeInTheDocument();
    expect(screen.getByText('Aucune étiquette pour le moment.')).toBeInTheDocument();
  });

  it('says a search found nothing', () => {
    renderScreen({
      list: { categories: [] },
      params: { ...noParams, categories: { query: 'zzz', page: 1 } },
    });
    expect(
      screen.getByText('Aucune catégorie ne correspond à cette recherche.'),
    ).toBeInTheDocument();
  });

  it('creates a category from a dialog and suggests its address from its name', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Nouvelle catégorie' }));
    const dialog = await screen.findByRole('dialog');
    await person.type(within(dialog).getByLabelText('Nom'), 'Vie du club');
    expect(within(dialog).getByLabelText('Adresse')).toHaveValue('vie-du-club');
    await person.click(within(dialog).getByRole('button', { name: 'Créer' }));

    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toEqual({
      kind: 'category',
      intent: 'create',
      label: 'Vie du club',
      slug: 'vie-du-club',
    });
  });

  it('creates a tag with the tag kind', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Nouvelle étiquette' }));
    const dialog = await screen.findByRole('dialog');
    await person.type(within(dialog).getByLabelText('Nom'), 'U18');
    await person.click(within(dialog).getByRole('button', { name: 'Créer' }));

    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toMatchObject({ kind: 'tag', intent: 'create', slug: 'u18' });
  });

  it('edits an entry and keeps its address when the name changes', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Modifier la catégorie Matchs' }));
    const dialog = await screen.findByRole('dialog');
    await person.type(within(dialog).getByLabelText('Nom'), ' à domicile');
    expect(within(dialog).getByLabelText('Adresse')).toHaveValue('matchs');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toEqual({
      kind: 'category',
      intent: 'update',
      id: 'c2',
      label: 'Matchs à domicile',
      slug: 'matchs',
    });
  });

  it('closes the dialog once the save worked', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: {
        ok: true,
        kind: 'category',
        intent: 'create',
        message: 'La catégorie « X » a été créée.',
      },
    });

    await person.click(screen.getByRole('button', { name: 'Nouvelle catégorie' }));
    const dialog = await screen.findByRole('dialog');
    await person.type(within(dialog).getByLabelText('Nom'), 'X');
    await person.click(within(dialog).getByRole('button', { name: 'Créer' }));

    expect(await findToast()).toHaveTextContent('La catégorie « X » a été créée.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tells a failed save inside its dialog, not in a toast, and keeps what was typed', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: {
        ok: false,
        kind: 'category',
        intent: 'create',
        message: 'Une autre catégorie utilise déjà cette adresse.',
      },
    });

    await person.click(screen.getByRole('button', { name: 'Nouvelle catégorie' }));
    const dialog = await screen.findByRole('dialog');
    await person.type(within(dialog).getByLabelText('Nom'), 'Matchs');
    await person.click(within(dialog).getByRole('button', { name: 'Créer' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Une autre catégorie utilise déjà cette adresse.',
    );
    expect(within(dialog).getByLabelText('Nom')).toHaveValue('Matchs');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not show a tag failure in the category dialog', async () => {
    const person = userEvent.setup();
    renderScreen({
      result: { ok: false, kind: 'tag', intent: 'create', message: 'Nom déjà pris.' },
    });

    await person.click(screen.getByRole('button', { name: 'Nouvelle catégorie' }));
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks before it deletes a tag, and says how many posts lose it', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Supprimer l’étiquette U13' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/retirée de 1 article/)).toBeInTheDocument();
    await person.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toEqual({ kind: 'tag', intent: 'delete', id: 't1' });
  });

  it('refuses up front to delete a category that is in use', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(screen.getByRole('button', { name: 'Supprimer la catégorie Communiqués' }));
    const dialog = await screen.findByRole('alertdialog');

    expect(within(dialog).getByText(/utilisée par 3 articles/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  it('deletes a category that is not used', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Supprimer la catégorie Matchs' }));
    await person.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }),
    );

    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toEqual({ kind: 'category', intent: 'delete', id: 'c2' });
  });

  it('shows the result of a deletion as a toast', async () => {
    renderScreen({
      result: { ok: true, kind: 'tag', intent: 'delete', message: 'L’étiquette a été supprimée.' },
    });
    expect(await findToast()).toHaveTextContent('L’étiquette a été supprimée.');
  });

  it('keeps the other table’s search and page in the address of each page', () => {
    renderScreen({
      categoryTotal: 45,
      params: { categories: { query: 'm', page: 1 }, tags: { query: 'u', page: 2 } },
    });

    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute(
      'href',
      '/admin/categories?cq=m&cpage=2&tq=u&tpage=2',
    );
  });
});

describe('taxonomyUrl', () => {
  it('leaves out what is empty and the first pages', () => {
    expect(taxonomyUrl(noParams, 'tag', 1)).toBe('/admin/categories');
    expect(taxonomyUrl(noParams, 'tag', 3)).toBe('/admin/categories?tpage=3');
    expect(taxonomyUrl(noParams, 'category', 2)).toBe('/admin/categories?cpage=2');
  });
});
