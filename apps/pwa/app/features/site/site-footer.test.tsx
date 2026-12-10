import type { PublicMenuItem } from '@hoopers-club/core/menus/types';
import { render, screen, within } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SiteFooter } from './site-footer';

const item = (
  id: string,
  label: string,
  href: string | null,
  overrides: Partial<PublicMenuItem> = {},
): PublicMenuItem => ({ id, label, href, external: false, children: [], ...overrides });

function renderFooter(items: PublicMenuItem[], path = '/') {
  const Stub = createRoutesStub([
    {
      path: '*',
      Component: () => <SiteFooter items={items} color="#112233" textColor="#ffffff" />,
    },
  ]);
  return render(<Stub initialEntries={[path]} />);
}

describe('SiteFooter', () => {
  it('draws nothing when the footer menu has no item', () => {
    const { container } = renderFooter([]);

    expect(container.querySelector('footer')).toBeNull();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('shows the links on the colours of the header', async () => {
    const { container } = renderFooter([
      item('legal', 'Mentions légales', '/mentions-legales'),
      item('privacy', 'Confidentialité', '/confidentialite'),
    ]);

    const nav = await screen.findByRole('navigation', { name: 'Pied de page' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Mentions légales', '/mentions-legales'],
      ['Confidentialité', '/confidentialite'],
    ]);
    expect(container.querySelector('footer')).toHaveStyle({
      backgroundColor: '#112233',
      color: '#ffffff',
    });
  });

  it('shows the children of a parent under it, with no disclosure', async () => {
    renderFooter([
      item('about', 'À propos', null, {
        children: [item('team', 'L’équipe', '/equipe'), item('contact', 'Contact', '/contact')],
      }),
    ]);

    const nav = await screen.findByRole('navigation', { name: 'Pied de page' });
    expect(within(nav).getByText('À propos')).toBeInTheDocument();
    expect(within(nav).queryByRole('button')).not.toBeInTheDocument();
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['L’équipe', 'Contact']);
  });

  it('opens an address outside the site in a new tab, safely', async () => {
    renderFooter([item('fb', 'Facebook', 'https://facebook.example.com/club', { external: true })]);

    const link = await screen.findByRole('link', { name: /Facebook/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('marks the page being shown', async () => {
    renderFooter([item('legal', 'Mentions légales', '/mentions-legales')], '/mentions-legales');

    expect(await screen.findByRole('link', { name: 'Mentions légales' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
