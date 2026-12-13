import type {
  EditorMenuItem,
  MenuForEditing,
  PageChoice,
  PostChoice,
} from '@hoopers-club/core/menus/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { MenuEditor } from './menu-editor';

const page = (id: string, state: PageChoice['state'] = 'ok'): PageChoice => ({
  id,
  title: `Page ${id}`,
  path: id,
  depth: 1,
  minRole: 'public',
  state,
});

const post = (id: string, state: PostChoice['state'] = 'ok'): PostChoice => ({
  id,
  title: `Article ${id}`,
  slug: id,
  minRole: 'public',
  state,
});

const posts: PostChoice[] = [post('victoire'), post('brouillon', 'draft')];

const pages: PageChoice[] = [
  page('accueil'),
  page('brouillon', 'draft'),
  page('retiree', 'withdrawn'),
  page('bientot', 'scheduled'),
  page('finie', 'expired'),
  { ...page('club'), depth: 1 },
  { ...page('club/histoire'), title: 'Histoire', depth: 2 },
];

function entry(id: string, label: string, overrides: Partial<EditorMenuItem> = {}): EditorMenuItem {
  return {
    id,
    parentId: null,
    position: 0,
    label,
    target: { type: 'none' },
    state: null,
    page: null,
    post: null,
    ...overrides,
  };
}

/** A menu of: Accueil (page), Le club (heading) with Histoire (page) and Externe (url), Contact. */
function menu(overrides: Partial<MenuForEditing> = {}): MenuForEditing {
  return {
    key: 'main',
    version: 3,
    pages,
    posts,
    items: [
      entry('i1', 'Accueil', { target: { type: 'page', pageId: 'accueil' } }),
      entry('i2', 'Le club', { position: 1 }),
      entry('i3', 'Histoire', {
        parentId: 'i2',
        target: { type: 'page', pageId: 'club/histoire' },
      }),
      entry('i4', 'Externe', {
        parentId: 'i2',
        position: 1,
        target: { type: 'url', url: 'https://example.com' },
      }),
      entry('i5', 'Contact', { position: 2, target: { type: 'route', route: 'login' } }),
    ],
    ...overrides,
  };
}

type Saved = { menu: string; tree: { version: number; items: Record<string, unknown>[] } };

function renderEditor(
  value: MenuForEditing = menu(),
  options: { onDirtyChange?(dirty: boolean): void } = {},
) {
  const submissions: Saved[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/menus',
      Component: () => <MenuEditor menu={value} onDirtyChange={options.onDirtyChange} />,
      action: async ({ request }) => {
        const form = await request.formData();
        submissions.push({
          menu: String(form.get('menu')),
          tree: JSON.parse(String(form.get('tree'))),
        });
        return null;
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/menus']} />);
  return submissions;
}

const label = (path: string) => screen.getByLabelText(`Libellé de l’élément ${path}`);
const button = (name: string) => screen.getByRole('button', { name });
/** The title of an item, as its row says it: "Élément 2.1 : Histoire". */
const titleOf = (row: HTMLElement) =>
  row.getAttribute('aria-label')!.replace(/^Élément [\d.]+ : /, '');
/** The titles of the items, in order. */
const labels = () => screen.getAllByRole('row', { name: /^Élément [\d.]+ : / }).map(titleOf);
/** The title of the item at `path`. */
const title = (path: string) =>
  titleOf(screen.getByRole('row', { name: new RegExp(`^Élément ${path} : `) }));
/** Opens the form of one item: the items show their title only, until they are edited. */
const edit = (path: string) => userEvent.setup().click(button(`Modifier l’élément ${path}`));
/** Picks a type of link in the select of an item (a Radix select: open it, then click an option). */
async function chooseType(path: string, name: string) {
  const person = userEvent.setup();
  await person.click(screen.getByRole('combobox', { name: `Type de lien de l’élément ${path}` }));
  await person.click(await screen.findByRole('option', { name }));
}
const save = () => screen.getByRole('button', { name: 'Enregistrer' });

const handle = (path: string) => button(`Déplacer l’élément ${path}`);
/** Picks an item with the space bar, presses the keys and drops it. */
async function dragWithKeyboard(path: string, ...keys: string[]) {
  const person = userEvent.setup();
  handle(path).focus();
  await person.keyboard(' ');
  for (const key of keys) await person.keyboard(`{${key}}`);
  await person.keyboard(' ');
  return person;
}

describe('MenuEditor', () => {
  // jsdom has no layout: give each item a box of its own, one under the other, so that the
  // keyboard sensor of the drag and drop library can tell which item is below.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const items = this.parentElement ? [...this.parentElement.children] : [];
      const top = this.tagName === 'TR' ? items.indexOf(this) * 50 : 0;
      return new DOMRect(0, top, 800, this.tagName === 'TR' ? 50 : 0);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('starts with the stored tree, each item numbered by its place', async () => {
    renderEditor();

    expect(labels()).toEqual(['Accueil', 'Le club', 'Histoire', 'Externe', 'Contact']);
    const list = screen.getByRole('table', { name: 'Éléments du menu' });
    expect(within(list).getAllByRole('row', { name: /^Élément \d : / })).toHaveLength(3);
    expect(within(list).getAllByRole('row', { name: /^Élément 2\.\d : / })).toHaveLength(2);
    expect(title('2.1')).toBe('Histoire');
    expect(title('2.2')).toBe('Externe');
  });

  it('shows the target of each item in its own field', async () => {
    renderEditor();

    await edit('1');
    expect(screen.getByLabelText('Type de lien de l’élément 1')).toHaveTextContent('Page du site');
    expect(screen.getByLabelText('Page de l’élément 1')).toHaveValue('accueil');
    await edit('2');
    expect(screen.getByLabelText('Type de lien de l’élément 2')).toHaveTextContent(
      'Titre sans lien',
    );
    await edit('2.2');
    expect(screen.getByLabelText('Adresse de l’élément 2.2')).toHaveValue('https://example.com');
    await edit('3');
    expect(screen.getByLabelText('Page intégrée de l’élément 3')).toHaveValue('login');
    expect(screen.queryByLabelText('Page de l’élément 2')).not.toBeInTheDocument();
  });

  it('is a table: a title, a type of link and what it points to for each item', () => {
    renderEditor();

    const table = screen.getByRole('table', { name: 'Éléments du menu' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Libellé', 'Statut', 'Type de lien', 'Lien', 'Actions']);
    const cells = (path: string) =>
      within(screen.getByRole('row', { name: new RegExp(`^Élément ${path} :`) }))
        .getAllByRole('cell')
        .map((cell) => cell.textContent);
    expect(cells('1').slice(0, 4)).toEqual(['Accueil', '', 'Page du site', 'Page accueil']);
    expect(cells('2').slice(0, 4)).toEqual(['Le club', '', 'Titre sans lien', '']);
    expect(cells('2.2').slice(0, 4)).toEqual([
      'Externe',
      '',
      'Adresse externe',
      'https://example.com',
    ]);
    expect(cells('3').slice(0, 4)).toEqual(['Contact', '', 'Page intégrée', 'Connexion']);
  });

  it('shows an empty menu as empty', () => {
    renderEditor(menu({ items: [] }));

    expect(screen.getByText('Ce menu est vide.')).toBeInTheDocument();
    expect(button('Ajouter un élément')).toBeEnabled();
  });

  describe('the state of the pages', () => {
    it('shows the status of each page that is not public, and nothing for a public one', () => {
      renderEditor(
        menu({
          items: [
            entry('a', 'Public', { target: { type: 'page', pageId: 'accueil' } }),
            entry('b', 'Brouillon', { position: 1, target: { type: 'page', pageId: 'brouillon' } }),
            entry('c', 'Retirée', { position: 2, target: { type: 'page', pageId: 'retiree' } }),
            entry('d', 'Programmée', { position: 3, target: { type: 'page', pageId: 'bientot' } }),
            entry('e', 'Expirée', { position: 4, target: { type: 'page', pageId: 'finie' } }),
          ],
        }),
      );

      expect(screen.getByRole('columnheader', { name: 'Statut' })).toBeInTheDocument();
      const row = (path: string) =>
        within(screen.getByRole('row', { name: new RegExp(`^Élément ${path} :`) }));
      // The badge is compact: an icon, with the label for screen readers and as a tooltip.
      expect(row('1').queryByText(/Publiée|Brouillon|Retirée|Programmée|Expirée/)).toBeNull();
      for (const [path, label] of [
        ['2', 'Brouillon'],
        ['3', 'Retirée'],
        ['4', 'Programmée'],
        ['5', 'Expirée'],
      ] as const) {
        const badge = row(path)
          .getByText(label, { selector: '.sr-only' })
          .closest('[data-slot=badge]');
        expect(badge).toHaveAttribute('data-compact', 'true');
        expect(badge).toHaveAttribute('title', label);
      }
    });

    it('shows no status for an item that does not point to a page', () => {
      renderEditor(
        menu({
          items: [
            entry('a', 'Titre', { target: { type: 'none' } }),
            entry('b', 'Externe', { position: 1, target: { type: 'url', url: 'https://x.fr' } }),
          ],
        }),
      );

      for (const path of ['1', '2']) {
        const row = within(screen.getByRole('row', { name: new RegExp(`^Élément ${path} :`) }));
        expect(
          row.queryByText(/Publiée|Brouillon|Retirée|Programmée|Expirée|supprimée/),
        ).toBeNull();
      }
    });

    it('flags a page that was deleted, and asks to pick another or remove the item', async () => {
      renderEditor(
        menu({
          items: [
            entry('a', 'Perdue', { target: { type: 'page', pageId: null }, state: 'deleted' }),
          ],
        }),
      );
      await edit('1');

      expect(screen.getByText('Page supprimée').closest('[data-slot=badge]')).toBeInTheDocument();
      expect(screen.getByText(/Choisissez une page\./)).toBeInTheDocument();
      expect(screen.getByLabelText('Page de l’élément 1')).toHaveValue('');
    });

    it('follows the page that is chosen', async () => {
      const person = userEvent.setup();
      renderEditor();
      await edit('1');
      const status = () => within(screen.getByRole('row', { name: /^Élément 1 :/ }));

      await person.selectOptions(screen.getByLabelText('Page de l’élément 1'), 'brouillon');

      expect(status().getByText('Brouillon', { selector: '.sr-only' })).toBeInTheDocument();
      await person.selectOptions(screen.getByLabelText('Page de l’élément 1'), 'accueil');
      expect(status().queryByText('Brouillon', { selector: '.sr-only' })).toBeNull();
    });

    it('lists the pages in tree order, with their address', async () => {
      renderEditor();
      await edit('1');

      const options = within(screen.getByLabelText('Page de l’élément 1'))
        .getAllByRole('option')
        .map((option) => option.textContent);
      expect(options.slice(0, 2)).toEqual(['Choisir une page…', 'Page accueil (/accueil)']);
      expect(options).toContain('— Histoire (/club/histoire)');
    });
  });

  describe('post items', () => {
    it('offers the Article type, and lists the posts with their address', async () => {
      const person = userEvent.setup();
      renderEditor();
      await edit('1');

      await person.click(screen.getByLabelText('Type de lien de l’élément 1'));
      await person.click(screen.getByRole('option', { name: 'Article' }));

      const options = within(screen.getByLabelText('Article de l’élément 1'))
        .getAllByRole('option')
        .map((option) => option.textContent);
      expect(options).toEqual([
        'Choisir un article…',
        'Article victoire (/blog/victoire)',
        'Article brouillon (/blog/brouillon)',
      ]);
      expect(screen.queryByLabelText('Page de l’élément 1')).not.toBeInTheDocument();
    });

    it('asks to choose a post, then follows the state of the one that is chosen', async () => {
      const person = userEvent.setup();
      renderEditor(
        menu({ items: [entry('a', 'Résultat', { target: { type: 'post', postId: null } })] }),
      );
      await edit('1');
      const status = () => within(screen.getByRole('row', { name: /^Élément 1 :/ }));

      expect(screen.getByText('Choisissez un article.')).toBeInTheDocument();
      await person.selectOptions(screen.getByLabelText('Article de l’élément 1'), 'brouillon');
      expect(status().getByText('Brouillon', { selector: '.sr-only' })).toBeInTheDocument();
      await person.selectOptions(screen.getByLabelText('Article de l’élément 1'), 'victoire');
      expect(status().queryByText('Brouillon', { selector: '.sr-only' })).toBeNull();
    });

    it('flags a post that was deleted', async () => {
      renderEditor(
        menu({
          items: [
            entry('a', 'Perdu', { target: { type: 'post', postId: null }, state: 'deleted' }),
          ],
        }),
      );
      await edit('1');

      expect(screen.getByText('Article supprimé').closest('[data-slot=badge]')).toBeInTheDocument();
      expect(screen.getByText('Choisissez un article.')).toBeInTheDocument();
    });

    it('shows the title of the post and the blog page by name', () => {
      renderEditor(
        menu({
          items: [
            entry('a', 'Lien', {
              target: { type: 'post', postId: 'victoire' },
              state: 'ok',
              post: { title: 'Article victoire', slug: 'victoire', minRole: 'public' },
            }),
            entry('b', 'Blog', { position: 1, target: { type: 'route', route: 'blog' } }),
          ],
        }),
      );

      expect(
        within(screen.getByRole('row', { name: /^Élément 1 :/ })).getByText('Article victoire'),
      ).toBeVisible();
      expect(
        within(screen.getByRole('row', { name: /^Élément 2 :/ })).getAllByText('Blog').length,
      ).toBeGreaterThan(0);
    });
  });

  describe('editing', () => {
    it('shows the title of each item only, until it is edited', async () => {
      const person = userEvent.setup();
      renderEditor();

      expect(screen.queryByLabelText(/^Libellé de l’élément/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^Type de lien de l’élément/)).not.toBeInTheDocument();
      expect(button('Modifier l’élément 1')).toHaveAttribute('aria-expanded', 'false');
      expect(
        within(screen.getByRole('row', { name: /^Élément 1 :/ })).getByText('Accueil'),
      ).toBeVisible();

      await person.click(button('Modifier l’élément 1'));
      expect(button('Modifier l’élément 1')).toHaveAttribute('aria-expanded', 'true');
      expect(label('1')).toHaveValue('Accueil');
      // The other items stay closed.
      expect(screen.queryByLabelText('Libellé de l’élément 2')).not.toBeInTheDocument();

      await person.click(button('Modifier l’élément 1'));
      expect(screen.queryByLabelText('Libellé de l’élément 1')).not.toBeInTheDocument();
    });

    it('closes the open form when another one is opened, and when a new item is added', async () => {
      const person = userEvent.setup();
      renderEditor();

      await edit('1');
      await edit('2');
      expect(screen.queryByLabelText('Libellé de l’élément 1')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Libellé de l’élément 2')).toBeInTheDocument();

      await person.click(button('Ajouter un élément'));
      expect(screen.queryByLabelText('Libellé de l’élément 2')).not.toBeInTheDocument();
      expect(screen.getAllByLabelText(/^Libellé de l’élément/)).toHaveLength(1);
    });

    it('shows the icon of the type of link in its select, and follows the type', async () => {
      renderEditor();
      await edit('1');

      const icon = () =>
        screen.getByRole('combobox', { name: 'Type de lien de l’élément 1' }).querySelector('svg')!;
      expect(icon()).toHaveClass('lucide-file-text');
      await chooseType('1', 'Adresse externe');
      expect(icon()).toHaveClass('lucide-external-link');
      await chooseType('1', 'Titre sans lien');
      expect(icon()).toHaveClass('lucide-folder');
    });

    it('keeps the title in step with the label that is typed', async () => {
      const person = userEvent.setup();
      renderEditor();
      await edit('1');

      await person.clear(label('1'));
      await person.type(label('1'), 'Bienvenue');
      await person.click(button('Modifier l’élément 1'));

      expect(title('1')).toBe('Bienvenue');
    });

    it('opens a new item, so that it can be filled in', async () => {
      const person = userEvent.setup();
      renderEditor();

      await person.click(button('Ajouter un élément'));

      expect(button('Modifier l’élément 4')).toHaveAttribute('aria-expanded', 'true');
      expect(label('4')).toHaveValue('Nouvel élément');
    });

    it('still says what is wrong with an item whose form is closed', async () => {
      const person = userEvent.setup();
      renderEditor();
      await edit('1');
      await person.clear(label('1'));
      await person.click(button('Modifier l’élément 1'));

      expect(screen.queryByLabelText('Libellé de l’élément 1')).not.toBeInTheDocument();
      expect(screen.getByText('Saisissez un libellé.')).toBeInTheDocument();
    });

    it('renames an item', async () => {
      const person = userEvent.setup();
      renderEditor();
      await edit('1');

      await person.clear(label('1'));
      await person.type(label('1'), 'Bienvenue');

      expect(label('1')).toHaveValue('Bienvenue');
      expect(screen.getByRole('row', { name: 'Élément 1 : Bienvenue' })).toBeInTheDocument();
    });

    it('changes the type of an item and shows the field of the new type', async () => {
      renderEditor();
      await edit('1');

      await chooseType('1', 'Adresse externe');

      expect(screen.queryByLabelText('Page de l’élément 1')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Adresse de l’élément 1')).toHaveValue('');
      await chooseType('1', 'Page intégrée');
      expect(screen.getByLabelText('Page intégrée de l’élément 1')).toHaveValue('login');
      await chooseType('1', 'Titre sans lien');
      expect(screen.queryByLabelText('Page intégrée de l’élément 1')).not.toBeInTheDocument();
    });

    it('adds an item at the end and removes one with its children', async () => {
      const person = userEvent.setup();
      renderEditor();

      await person.click(button('Ajouter un élément'));
      expect(label('4')).toHaveValue('Nouvel élément');
      expect(screen.getByText('6 sur 50 éléments au plus')).toBeInTheDocument();

      await person.click(button('Supprimer l’élément 2'));
      expect(labels()).toEqual(['Accueil', 'Contact', 'Nouvel élément']);
    });

    it('stops adding at 50 items', () => {
      const items = Array.from({ length: 50 }, (_, index) =>
        entry(`i${index}`, `Élément ${index}`),
      );
      renderEditor(menu({ items }));

      expect(button('Ajouter un élément')).toBeDisabled();
      expect(screen.getByText('50 sur 50 éléments au plus')).toBeInTheDocument();
    });
  });

  describe('drag and drop', () => {
    it('has a handle on every item, and no button to move them', () => {
      renderEditor();

      for (const path of ['1', '2', '2.1', '2.2', '3']) expect(handle(path)).toBeEnabled();
      expect(screen.queryByRole('button', { name: /^Monter l’élément/ })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^Descendre l’élément/ }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /en sous-élément$/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /d’un niveau$/ })).not.toBeInTheDocument();
    });

    it('moves an item down past a group, with the keyboard', async () => {
      renderEditor();

      await dragWithKeyboard('1', 'ArrowDown', 'ArrowDown', 'ArrowDown');

      expect(labels()).toEqual(['Le club', 'Histoire', 'Externe', 'Accueil', 'Contact']);
      expect(title('2')).toBe('Accueil');
      expect(title('3')).toBe('Contact');
    });

    it('puts an item first in a group when it is dropped on the parent of that group', async () => {
      renderEditor();

      await dragWithKeyboard('1', 'ArrowDown');

      expect(labels()).toEqual(['Le club', 'Accueil', 'Histoire', 'Externe', 'Contact']);
      expect(title('1.1')).toBe('Accueil');
    });

    it('changes the level with the arrows left and right, and tells which one', async () => {
      const person = userEvent.setup();
      renderEditor();

      handle('3').focus();
      await person.keyboard(' ');
      await person.keyboard('{ArrowRight}');
      await vi.waitFor(() =>
        expect(screen.getByText('Niveau 2, sous « Le club ».')).toBeInTheDocument(),
      );
      await person.keyboard(' ');
      expect(title('2.3')).toBe('Contact');

      // The arrow left brings it back to the root, after the group it was in.
      await dragWithKeyboard('2.3', 'ArrowLeft');
      expect(labels()).toEqual(['Accueil', 'Le club', 'Histoire', 'Externe', 'Contact']);
      expect(title('2.2')).toBe('Externe');
      expect(title('3')).toBe('Contact');
    });

    it('does not let an item that has children go down a level', async () => {
      const onDirtyChange = vi.fn();
      renderEditor(menu(), { onDirtyChange });

      await dragWithKeyboard('2', 'ArrowRight', 'ArrowRight');

      expect(title('2')).toBe('Le club');
      expect(title('2.1')).toBe('Histoire');
      expect(onDirtyChange).not.toHaveBeenCalled();
    });

    it('closes the form of an item while it is moved, and shows it again once it is dropped', async () => {
      const person = userEvent.setup();
      renderEditor();
      await edit('1');
      expect(label('1')).toBeInTheDocument();

      handle('1').focus();
      await person.keyboard(' ');
      await vi.waitFor(() =>
        expect(screen.queryByLabelText('Libellé de l’élément 1')).not.toBeInTheDocument(),
      );

      await person.keyboard('{Escape}');
      expect(await screen.findByLabelText('Libellé de l’élément 1')).toBeInTheDocument();
    });

    it('folds the children under an item that is taken, and unfolds them when it is dropped', async () => {
      const person = userEvent.setup();
      renderEditor();

      handle('2').focus();
      await person.keyboard(' ');
      expect(await screen.findByText('(+ 2)')).toBeInTheDocument();
      expect(labels()).toEqual(['Accueil', 'Le club', 'Contact']);

      await person.keyboard('{Escape}');
      await vi.waitFor(() => expect(screen.queryByText('(+ 2)')).not.toBeInTheDocument());
      expect(labels()).toEqual(['Accueil', 'Le club', 'Histoire', 'Externe', 'Contact']);
    });

    it('tells the guard against leaving that something changed', async () => {
      const onDirtyChange = vi.fn();
      renderEditor(menu(), { onDirtyChange });

      await dragWithKeyboard('1', 'ArrowDown');

      expect(onDirtyChange).toHaveBeenCalledWith(true);
    });
  });

  describe('saving', () => {
    it('sends the menu, the version and the whole tree', async () => {
      const person = userEvent.setup();
      const submissions = renderEditor();

      await person.click(save());

      expect(submissions).toHaveLength(1);
      expect(submissions[0]!.menu).toBe('main');
      expect(submissions[0]!.tree.version).toBe(3);
      expect(
        submissions[0]!.tree.items.map((item) => [item.id, item.parentId, item.position]),
      ).toEqual([
        ['i1', null, 0],
        ['i2', null, 1],
        ['i3', 'i2', 0],
        ['i4', 'i2', 1],
        ['i5', null, 2],
      ]);
      expect(submissions[0]!.tree.items[3]).toMatchObject({
        label: 'Externe',
        target: { type: 'url', url: 'https://example.com' },
      });
    });

    it('sends what was changed', async () => {
      const person = userEvent.setup();
      const submissions = renderEditor();

      await dragWithKeyboard('1', 'ArrowDown', 'ArrowDown', 'ArrowDown');
      await edit('2');
      await person.clear(label('2'));
      await person.type(label('2'), 'Bienvenue');
      await person.click(save());

      expect(submissions[0]!.tree.items.map((item) => item.label)).toEqual([
        'Le club',
        'Histoire',
        'Externe',
        'Bienvenue',
        'Contact',
      ]);
    });

    it('does not send an address that is not valid, and says why', async () => {
      const person = userEvent.setup();
      const submissions = renderEditor();
      await edit('2.2');

      const address = screen.getByLabelText('Adresse de l’élément 2.2');
      await person.clear(address);
      await person.type(address, 'javascript:alert(1)');
      await person.click(save());

      expect(submissions).toEqual([]);
      expect(
        screen.getByText('Saisissez une adresse complète, commençant par http:// ou https://.'),
      ).toBeInTheDocument();
      const toast = await findToast();
      expect(toast).toHaveTextContent('Corrigez les éléments signalés');
      expect(toast).toHaveAttribute('data-type', 'error');
      expect(address).toHaveAttribute('aria-invalid', 'true');

      await person.clear(address);
      await person.type(address, 'https://example.org');
      await person.click(save());
      expect(submissions).toHaveLength(1);
    });

    it('does not send a blank label or a page that is not chosen', async () => {
      const person = userEvent.setup();
      const submissions = renderEditor();
      await edit('2.1');
      await person.selectOptions(screen.getByLabelText('Page de l’élément 2.1'), '');
      await edit('1');
      await person.clear(label('1'));
      await person.click(save());

      expect(submissions).toEqual([]);
      expect(screen.getByText('Saisissez un libellé.')).toBeInTheDocument();
      expect(screen.getByText('Choisissez une page.')).toBeInTheDocument();
    });
  });

  describe('unsaved changes', () => {
    it('tells the host when something changed, and only then', async () => {
      const person = userEvent.setup();
      const onDirtyChange = vi.fn();
      renderEditor(menu(), { onDirtyChange });

      expect(onDirtyChange).not.toHaveBeenCalled();
      await person.click(button('Ajouter un élément'));
      expect(onDirtyChange).toHaveBeenCalledTimes(1);
      expect(onDirtyChange).toHaveBeenLastCalledWith(true);
      await person.click(button('Ajouter un élément'));
      expect(onDirtyChange).toHaveBeenCalledTimes(1);
    });
  });
});
