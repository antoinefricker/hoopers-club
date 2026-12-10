import type { PublicMenuItem } from '@hoopers-club/core/menus/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SiteMenu } from './site-menu';

const item = (
  id: string,
  label: string,
  href: string | null,
  overrides: Partial<PublicMenuItem> = {},
): PublicMenuItem => ({ id, label, href, external: false, children: [], ...overrides });

const items: PublicMenuItem[] = [
  item('home', 'Accueil', '/'),
  item('club', 'Le club', null, {
    children: [
      item('history', 'Histoire', '/club/histoire'),
      item('shop', 'Boutique', 'https://boutique.example.com', { external: true }),
    ],
  }),
  item('teams', 'Équipes', '/equipes', {
    children: [item('u13', 'U13', '/equipes/u13')],
  }),
  item('login', 'Connexion', '/auth/connexion'),
];

function renderMenu(menuItems = items, path = '/') {
  const Stub = createRoutesStub([
    {
      path: '*',
      Component: () => <SiteMenu items={menuItems} color="#112233" textColor="#ffffff" />,
    },
  ]);
  return render(<Stub initialEntries={[path]} />);
}

const nav = () => screen.getByRole('navigation', { name: 'Navigation principale' });

describe('SiteMenu', () => {
  it('draws nothing for an empty menu', () => {
    renderMenu([]);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('lists the items in order, with their links', async () => {
    renderMenu();
    await screen.findByRole('navigation');

    const links = within(nav())
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['Accueil', '/'],
      ['Histoire', '/club/histoire'],
      ['Boutique (s’ouvre dans un nouvel onglet)', 'https://boutique.example.com'],
      ['Équipes', '/equipes'],
      ['U13', '/equipes/u13'],
      ['Connexion', '/auth/connexion'],
    ]);
  });

  describe('links', () => {
    it('opens an address outside the site in a new tab, safely, and says so', async () => {
      renderMenu();
      await screen.findByRole('navigation');

      const external = screen.getByRole('link', { name: /Boutique/ });
      expect(external).toHaveAttribute('target', '_blank');
      expect(external).toHaveAttribute('rel', 'noopener noreferrer');
      expect(external).toHaveAccessibleName('Boutique (s’ouvre dans un nouvel onglet)');
    });

    it('opens a page of the site in the same tab', async () => {
      renderMenu();
      await screen.findByRole('navigation');

      const internal = screen.getByRole('link', { name: 'Accueil' });
      expect(internal).not.toHaveAttribute('target');
      expect(internal).not.toHaveAttribute('rel');
    });

    it('marks the item of the page being shown', async () => {
      renderMenu(items, '/equipes');
      await screen.findByRole('navigation');

      expect(screen.getByRole('link', { name: 'Équipes' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Accueil' })).not.toHaveAttribute('aria-current');
    });

    it('marks the home page only on `/`, and ignores a trailing slash', async () => {
      const { unmount } = renderMenu(items, '/');
      await screen.findByRole('navigation');
      expect(screen.getByRole('link', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Équipes' })).not.toHaveAttribute('aria-current');
      unmount();

      renderMenu(items, '/equipes/');
      await screen.findByRole('navigation');
      expect(screen.getByRole('link', { name: 'Équipes' })).toHaveAttribute('aria-current', 'page');
    });
  });

  describe('sub-menus', () => {
    it('opens and closes the children of a heading with its button', async () => {
      const person = userEvent.setup();
      renderMenu();
      await screen.findByRole('navigation');

      const toggle = screen.getByRole('button', { name: 'Le club' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const children = () => document.getElementById(toggle.getAttribute('aria-controls')!)!;
      // The stylesheet is not loaded here: the sub-menu is hidden by the class that hides it.
      expect(children()).toHaveClass('hidden');
      expect(children()).toContainElement(screen.getByRole('link', { name: 'Histoire' }));

      await person.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(children()).not.toHaveClass('hidden');

      await person.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(children()).toHaveClass('hidden');
    });

    it('works with the keyboard', async () => {
      const person = userEvent.setup();
      renderMenu();
      await screen.findByRole('navigation');

      screen.getByRole('button', { name: 'Le club' }).focus();
      await person.keyboard('{Enter}');

      expect(screen.getByRole('button', { name: 'Le club' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await person.keyboard('{Escape}');
      expect(screen.getByRole('button', { name: 'Le club' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });

    it('shows one sub-menu at a time', async () => {
      const person = userEvent.setup();
      renderMenu();
      await screen.findByRole('navigation');

      await person.click(screen.getByRole('button', { name: 'Le club' }));
      await person.click(
        screen.getByRole('button', { name: 'Afficher les sous-éléments de Équipes' }),
      );

      expect(screen.getByRole('button', { name: 'Le club' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      expect(
        screen.getByRole('button', { name: 'Afficher les sous-éléments de Équipes' }),
      ).toHaveAttribute('aria-expanded', 'true');
    });

    it('keeps the link of a parent that has a target, next to its own toggle', async () => {
      renderMenu();
      await screen.findByRole('navigation');

      expect(screen.getByRole('link', { name: 'Équipes' })).toHaveAttribute('href', '/equipes');
      expect(
        screen.getByRole('button', { name: 'Afficher les sous-éléments de Équipes' }),
      ).toBeInTheDocument();
    });

    it('takes the colours of the header', async () => {
      renderMenu();
      await screen.findByRole('navigation');

      const submenu = document.getElementById(
        screen.getByRole('button', { name: 'Le club' }).getAttribute('aria-controls')!,
      );
      expect(submenu).toHaveStyle({ backgroundColor: '#112233', color: '#ffffff' });
    });

    it('shows a heading with no child as a plain label, not as a button', async () => {
      renderMenu([item('lonely', 'Seul', null)]);
      await screen.findByRole('navigation');

      expect(screen.getByText('Seul')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Seul' })).not.toBeInTheDocument();
    });
  });

  describe('on a small screen', () => {
    it('hides the list behind a « Menu » button that opens and closes it', async () => {
      const person = userEvent.setup();
      renderMenu();
      await screen.findByRole('navigation');

      const toggle = screen.getByRole('button', { name: 'Menu' });
      const list = document.getElementById(toggle.getAttribute('aria-controls')!)!;
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      // The stylesheet is not loaded here: the list is hidden by the class that hides it on a
      // small screen, and shown again from `md` up by `md:flex`.
      expect(list).toHaveClass('hidden', 'md:flex');

      await person.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(list).not.toHaveClass('hidden');
      expect(list).toHaveClass('md:flex');

      await person.click(toggle);
      expect(list).toHaveClass('hidden');
    });

    it('closes with Escape', async () => {
      const person = userEvent.setup();
      renderMenu();
      await screen.findByRole('navigation');
      await person.click(screen.getByRole('button', { name: 'Menu' }));

      await person.keyboard('{Escape}');

      expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });
  });
});
