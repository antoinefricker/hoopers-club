import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PublicLayout, { loader } from '../../app/routes/_public';

vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/site/queries.server', () => ({ getSiteSettings: vi.fn() }));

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
});

describe('public layout loader', () => {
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
  function renderLayout(site: Record<string, unknown>) {
    const Stub = createRoutesStub([
      {
        path: '/',
        Component: PublicLayout as never,
        loader: () => ({ site }),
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
});
