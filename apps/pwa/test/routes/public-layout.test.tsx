import { getMenuForViewer } from '@hoopers-club/core/menus/queries.server';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccess } from '~/lib/session.server';

import PublicLayout, { loader } from '../../app/routes/_public';

vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/session.server', () => ({ getAccess: vi.fn() }));
vi.mock('@hoopers-club/core/site/queries.server', () => ({ getSiteSettings: vi.fn() }));
vi.mock('@hoopers-club/core/menus/queries.server', () => ({ getMenuForViewer: vi.fn() }));

const settings = (overrides: Record<string, unknown> = {}) => ({
  title: 'Les Hoopers',
  headerColor: '#112233',
  headerTextColor: '#ffffff',
  headerImage: null,
  headerLogo: null,
  updatedAt: new Date(),
  ...overrides,
});

const args = { request: new Request('http://localhost:5173/') } as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAccess).mockResolvedValue(null);
  vi.mocked(getMenuForViewer).mockResolvedValue([]);
});

describe('public layout loader', () => {
  const home = { id: 'i1', label: 'Accueil', href: '/', external: false, children: [] };
  const legal = { id: 'i2', label: 'Mentions', href: '/mentions', external: false, children: [] };

  it('reads each menu for the visitor, who is nobody, at the same moment', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue(settings() as never);
    vi.mocked(getMenuForViewer).mockImplementation(async (_db, _viewer, key) =>
      key === 'main' ? [home] : [legal],
    );

    const result = await loader(args);

    expect(result).toMatchObject({ mainMenu: [home], footerMenu: [legal] });
    expect(getMenuForViewer).toHaveBeenCalledTimes(2);
    expect(getMenuForViewer).toHaveBeenCalledWith({ marker: 'db' }, null, 'main', expect.any(Date));
    expect(getMenuForViewer).toHaveBeenCalledWith(
      { marker: 'db' },
      null,
      'footer',
      expect.any(Date),
    );
    const [first, second] = vi.mocked(getMenuForViewer).mock.calls;
    expect(first![3]).toBe(second![3]);
  });

  it('reads them for the signed-in person, so each sees what they could follow', async () => {
    const actor = { userId: 'u1', assignments: [{ role: 'member', scopeId: null }] };
    vi.mocked(getAccess).mockResolvedValue({ actor } as never);
    vi.mocked(getSiteSettings).mockResolvedValue(settings() as never);

    await loader(args);

    expect(getAccess).toHaveBeenCalledWith((args as { request: Request }).request);
    expect(getMenuForViewer).toHaveBeenCalledWith(
      { marker: 'db' },
      actor,
      'main',
      expect.any(Date),
    );
    expect(getMenuForViewer).toHaveBeenCalledWith(
      { marker: 'db' },
      actor,
      'footer',
      expect.any(Date),
    );
  });

  it('reads the settings of the site and returns what the header draws', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue(settings() as never);

    expect(await loader(args)).toEqual({
      site: {
        title: 'Les Hoopers',
        color: '#112233',
        textColor: '#ffffff',
        bannerSrc: null,
        logoSrc: null,
      },
      mainMenu: [],
      footerMenu: [],
    });
    expect(getSiteSettings).toHaveBeenCalledWith({ marker: 'db' });
  });

  it('points the banner to the wide variant and the logo to the small one', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue(
      settings({
        headerImage: { id: 'img-banner', altText: 'La salle' },
        headerLogo: { id: 'img-logo', altText: 'Le logo' },
      }) as never,
    );

    expect(await loader(args)).toMatchObject({
      site: { bannerSrc: '/medias/img-banner/1600', logoSrc: '/medias/img-logo/320' },
    });
  });
});

describe('public layout', () => {
  function renderLayout(
    site: Record<string, unknown>,
    menus: { mainMenu?: unknown[]; footerMenu?: unknown[] } = {},
  ) {
    const Stub = createRoutesStub([
      {
        path: '/',
        Component: PublicLayout as never,
        loader: () => ({ site, mainMenu: [], footerMenu: [], ...menus }),
        children: [{ index: true, Component: () => <main>La page</main> }],
      },
    ]);
    return render(<Stub />);
  }

  const site = {
    title: 'Les Hoopers',
    color: '#112233',
    textColor: '#ffffff',
    bannerSrc: null,
    logoSrc: null,
  };

  it('shows the header, with the title linking to the home page, above the page', async () => {
    const { container } = renderLayout(site);

    const link = await screen.findByRole('link', { name: 'Les Hoopers' });
    expect(link).toHaveAttribute('href', '/');
    const header = container.querySelector('header') as HTMLElement;
    expect(header).toHaveStyle({ backgroundColor: '#112233', color: '#ffffff' });
    expect(screen.getByRole('main')).toHaveTextContent('La page');
    expect(
      header.compareDocumentPosition(screen.getByRole('main')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows the images only when the settings have them', async () => {
    const { container } = renderLayout({
      ...site,
      bannerSrc: '/medias/b/1600',
      logoSrc: '/medias/l/320',
    });
    await screen.findByRole('main');

    expect(container.querySelector('[data-site-header-banner]')).toHaveAttribute(
      'src',
      '/medias/b/1600',
    );
    expect(container.querySelector('img[src="/medias/l/320"]')).toHaveAttribute('alt', '');
  });

  describe('the menus', () => {
    const entry = (id: string, label: string, href: string) => ({
      id,
      label,
      href,
      external: false,
      children: [],
    });

    it('puts the main menu in the header and the footer menu under the page', async () => {
      const { container } = renderLayout(site, {
        mainMenu: [entry('a', 'Équipes', '/equipes')],
        footerMenu: [entry('b', 'Mentions légales', '/mentions-legales')],
      });

      const main = await screen.findByRole('navigation', { name: 'Navigation principale' });
      const footerNav = screen.getByRole('navigation', { name: 'Pied de page' });
      expect(container.querySelector('header')).toContainElement(main);
      expect(container.querySelector('footer')).toContainElement(footerNav);
      const page = screen.getByRole('main');
      expect(main.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(
        page.compareDocumentPosition(footerNav) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('draws no menu and no footer when both are empty', async () => {
      const { container } = renderLayout(site);
      await screen.findByRole('main');

      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(container.querySelector('footer')).toBeNull();
    });
  });
});
