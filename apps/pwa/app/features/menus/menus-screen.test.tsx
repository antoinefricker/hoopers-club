import type { EditorMenuItem, MenuForEditing } from '@hoopers-club/core/menus/types';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, Link, useActionData, useLoaderData } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast, getToasts } from '../../../test/toast';
import type { MenuActionData } from './menu-editor';
import { MenusScreen } from './menus-screen';

const entry = (id: string, label: string, position = 0): EditorMenuItem => ({
  id,
  parentId: null,
  position,
  label,
  target: { type: 'none' },
  state: null,
  page: null,
  post: null,
});

const stored = (key: 'main' | 'footer', version: number, labels: string[]): MenuForEditing => ({
  key,
  version,
  pages: [],
  posts: [],
  items: labels.map((text, index) => entry(`${key}-${index}`, text, index)),
});

/** Renders the screen on a route whose loader and action are given, like the real route. */
function renderScreen(options: {
  menus: () => Record<'main' | 'footer', MenuForEditing>;
  answer(): MenuActionData;
}) {
  const Stub = createRoutesStub([
    {
      path: '/admin/menus',
      loader: async ({ request }) => {
        // The menu is read again after the save, a moment after the answer of the action.
        await new Promise((resolve) => setTimeout(resolve, 50));
        const footer = new URL(request.url).searchParams.get('menu') === 'pied-de-page';
        return { menu: options.menus()[footer ? 'footer' : 'main'] };
      },
      action: async () => options.answer(),
      Component: () => {
        const { menu } = useLoaderData() as { menu: MenuForEditing };
        const result = useActionData() as MenuActionData;
        return (
          <>
            <Link to="/autre">Autre écran</Link>
            <MenusScreen menu={menu} result={result} />
          </>
        );
      },
    },
    { path: '/autre', Component: () => <p>Autre écran affiché</p> },
  ]);
  render(<Stub initialEntries={['/admin/menus']} />);
}

/** The titles of the items, as their rows say them: "Élément 2 : Le club". */
const labels = () =>
  screen
    .queryAllByRole('row', { name: /^Élément [\d.]+ : /, hidden: true })
    .map((row) => row.getAttribute('aria-label')!.replace(/^Élément [\d.]+ : /, ''));
/** Opens the form of the first item, which shows its title only at first. */
const editFirst = async (person: ReturnType<typeof userEvent.setup>) =>
  person.click(await screen.findByRole('button', { name: 'Modifier l’élément 1' }));

describe('MenusScreen', () => {
  const menus = () => ({
    main: stored('main', 1, ['Accueil', 'Le club']),
    footer: stored('footer', 5, ['Mentions légales']),
  });

  it('shows the main menu, with a link to each menu and the current one marked', async () => {
    renderScreen({ menus, answer: () => undefined });

    expect(await screen.findByRole('heading', { name: 'Menus' })).toBeInTheDocument();
    expect(labels()).toEqual(['Accueil', 'Le club']);
    const main = screen.getByRole('link', { name: 'Menu principal' });
    const footer = screen.getByRole('link', { name: 'Pied de page' });
    expect(main).toHaveAttribute('href', '/admin/menus?menu=principal');
    expect(footer).toHaveAttribute('href', '/admin/menus?menu=pied-de-page');
    expect(main).toHaveAttribute('aria-current', 'page');
    expect(footer).not.toHaveAttribute('aria-current');
  });

  it('explains the menus in a dialog opened by the help button', async () => {
    const person = userEvent.setup();
    renderScreen({ menus, answer: () => undefined });

    await screen.findByRole('heading', { name: 'Menus' });
    expect(screen.queryByText(/Les liens affichés dans l’en-tête/)).not.toBeInTheDocument();
    await person.click(screen.getByRole('button', { name: 'Aide sur les menus' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Les liens affichés dans l’en-tête et en bas');
    await person.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the other menu when it is chosen', async () => {
    const person = userEvent.setup();
    renderScreen({ menus, answer: () => undefined });

    await person.click(await screen.findByRole('link', { name: 'Pied de page' }));

    await waitFor(() => expect(labels()).toEqual(['Mentions légales']));
    expect(screen.getByRole('link', { name: 'Pied de page' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('keeps what was typed when the save is refused', async () => {
    const person = userEvent.setup();
    let loads = 0;
    renderScreen({
      // The first load is the menu as it was; after the refusal the screen loads it again, as
      // another person saved it in between.
      menus: () => ({
        ...menus(),
        main:
          ++loads === 1
            ? stored('main', 1, ['Accueil', 'Le club'])
            : stored('main', 2, ['Accueil', 'Écrit par un autre']),
      }),
      answer: () => ({ ok: false, message: 'Ce menu a été modifié par une autre personne.' }),
    });

    await editFirst(person);
    await person.clear(screen.getByLabelText('Libellé de l’élément 1'));
    await person.type(screen.getByLabelText('Libellé de l’élément 1'), 'Ma version');
    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    const toast = await findToast();
    expect(toast).toHaveTextContent('modifié par une autre personne');
    expect(toast).toHaveAttribute('data-type', 'error');
    expect(labels()).toEqual(['Ma version', 'Le club']);
  });

  it('starts over from the stored menu once a save has worked', async () => {
    const person = userEvent.setup();
    let version = 1;
    renderScreen({
      menus: () => ({ ...menus(), main: stored('main', version, [`Enregistré v${version}`]) }),
      answer: () => {
        version = 2;
        return { ok: true, message: 'Le menu a été enregistré.' };
      },
    });

    await editFirst(person);
    await person.clear(screen.getByLabelText('Libellé de l’élément 1'));
    await person.type(screen.getByLabelText('Libellé de l’élément 1'), 'Brouillon local');
    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByText('Le menu a été enregistré.')).toBeInTheDocument();
    await waitFor(() => expect(labels()).toEqual(['Enregistré v2']));
    // The editor was made again from the saved menu: the answer is not told a second time. A toast
    // shows up a moment after the effect that makes it, so a second one is waited for.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(getToasts()).toHaveLength(1);
    expect(getToasts()[0]).toHaveAttribute('data-type', 'success');
  });

  it('sends the version that the first save made when it is saved again', async () => {
    const person = userEvent.setup();
    let version = 1;
    const sent: number[] = [];
    const Stub = createRoutesStub([
      {
        path: '/admin/menus',
        loader: () => ({ menu: stored('main', version, [`Enregistré v${version}`]) }),
        action: async ({ request }) => {
          const tree = JSON.parse(String((await request.formData()).get('tree'))) as {
            version: number;
          };
          sent.push(tree.version);
          version += 1;
          return { ok: true, message: 'Le menu a été enregistré.' } satisfies MenuActionData;
        },
        Component: () => {
          const { menu } = useLoaderData() as { menu: MenuForEditing };
          return <MenusScreen menu={menu} result={useActionData() as MenuActionData} />;
        },
      },
    ]);
    render(<Stub initialEntries={['/admin/menus']} />);

    for (const typed of ['Un', 'Deux']) {
      await editFirst(person);
      await person.clear(screen.getByLabelText('Libellé de l’élément 1'));
      await person.type(screen.getByLabelText('Libellé de l’élément 1'), typed);
      await person.click(screen.getByRole('button', { name: 'Enregistrer' }));
      await waitFor(() => expect(labels()).toEqual([`Enregistré v${version}`]));
    }

    expect(sent).toEqual([1, 2]);
  });

  describe('leaving with unsaved changes', () => {
    it('leaves freely when nothing changed', async () => {
      const person = userEvent.setup();
      renderScreen({ menus, answer: () => undefined });

      await person.click(await screen.findByRole('link', { name: 'Autre écran' }));

      expect(await screen.findByText('Autre écran affiché')).toBeInTheDocument();
    });

    it('leaves freely once the changes are saved', async () => {
      const person = userEvent.setup();
      let version = 1;
      renderScreen({
        menus: () => ({ ...menus(), main: stored('main', version, ['Accueil']) }),
        answer: () => {
          version = 2;
          return { ok: true, message: 'Le menu a été enregistré.' };
        },
      });

      await person.click(await screen.findByRole('button', { name: 'Ajouter un élément' }));
      await person.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect(await screen.findByText('Le menu a été enregistré.')).toBeInTheDocument();
      // The editor starts over from the saved menu, which is read a moment after the answer.
      await waitFor(() => expect(labels()).toEqual(['Accueil']));
      await person.click(screen.getByRole('link', { name: 'Pied de page' }));

      expect(screen.queryByText('Quitter sans enregistrer ?')).not.toBeInTheDocument();
      await waitFor(() => expect(labels()).toEqual(['Mentions légales']));
    });

    it('asks first, and stays when the person says so', async () => {
      const person = userEvent.setup();
      renderScreen({ menus, answer: () => undefined });

      await person.click(await screen.findByRole('button', { name: 'Ajouter un élément' }));
      await person.click(screen.getByRole('link', { name: 'Autre écran' }));

      expect(await screen.findByText('Quitter sans enregistrer ?')).toBeInTheDocument();
      await person.click(screen.getByRole('button', { name: 'Rester sur la page' }));
      expect(screen.queryByText('Autre écran affiché')).not.toBeInTheDocument();
      expect(labels()).toContain('Nouvel élément');
    });

    it('leaves when the person confirms', async () => {
      const person = userEvent.setup();
      renderScreen({ menus, answer: () => undefined });

      await person.click(await screen.findByRole('button', { name: 'Ajouter un élément' }));
      await person.click(screen.getByRole('link', { name: 'Autre écran' }));
      await person.click(await screen.findByRole('button', { name: 'Quitter' }));

      expect(await screen.findByText('Autre écran affiché')).toBeInTheDocument();
    });

    it('asks before showing the other menu too', async () => {
      const person = userEvent.setup();
      renderScreen({ menus, answer: () => undefined });

      await person.click(await screen.findByRole('button', { name: 'Ajouter un élément' }));
      await person.click(screen.getByRole('link', { name: 'Pied de page' }));

      expect(await screen.findByText('Quitter sans enregistrer ?')).toBeInTheDocument();
      expect(labels()).toContain('Nouvel élément');
    });
  });
});
