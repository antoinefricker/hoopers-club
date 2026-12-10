import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SiteHeader } from './site-header';

function renderHeader(props: Partial<Parameters<typeof SiteHeader>[0]> = {}) {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <SiteHeader
          title="Les Hoopers"
          color="#18181b"
          textColor="#ffffff"
          bannerSrc={null}
          logoSrc={null}
          {...props}
        />
      ),
    },
  ]);
  const view = render(<Stub />);
  const header = view.container.querySelector('header') as HTMLElement;
  return { header, view };
}

describe('SiteHeader', () => {
  it('shows the title, on the colour, in the text colour it is given', async () => {
    const { header } = renderHeader({ color: '#ffee88', textColor: '#000000' });

    expect(await screen.findByText('Les Hoopers')).toBeInTheDocument();
    expect(header).toHaveStyle({ backgroundColor: '#ffee88', color: '#000000' });
  });

  it('shows no banner and no logo when there are none', () => {
    const { header } = renderHeader();

    expect(header.querySelector('img')).toBeNull();
    expect(header.querySelector('[data-site-header-layer]')).toBeNull();
  });

  it('shows the banner behind a layer of the colour at 70%', () => {
    const { header } = renderHeader({ bannerSrc: '/medias/b/1600' });

    expect(header.querySelector('[data-site-header-banner]')).toHaveAttribute(
      'src',
      '/medias/b/1600',
    );
    const layer = header.querySelector('[data-site-header-layer]') as HTMLElement;
    expect(layer).toHaveStyle({ backgroundColor: '#18181b', opacity: '0.7' });
    // The picture and the layer are decoration, hidden from screen readers together, and clipped
    // by their own box so that the sub-menus can open below the header.
    expect(layer.parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(layer.parentElement).toHaveClass('overflow-hidden');
    expect(header).not.toHaveClass('overflow-hidden');
  });

  it('shows the logo as decoration, with an empty alternative text', () => {
    const { header } = renderHeader({ logoSrc: '/medias/l/320' });

    const logo = header.querySelector('img:not([data-site-header-banner])') as HTMLImageElement;
    expect(logo).toHaveAttribute('src', '/medias/l/320');
    expect(logo).toHaveAttribute('alt', '');
  });

  it('shows the banner without a logo, and the logo without a banner', () => {
    const banner = renderHeader({ bannerSrc: '/medias/b/1600' }).header;
    expect(banner.querySelectorAll('img')).toHaveLength(1);

    const logo = renderHeader({ logoSrc: '/medias/l/320' }).header;
    expect(logo.querySelector('[data-site-header-banner]')).toBeNull();
  });

  it('links the title and the logo to the address it is given, and only then', async () => {
    renderHeader({ href: '/', logoSrc: '/medias/l/320' });
    const link = await screen.findByRole('link', { name: 'Les Hoopers' });
    expect(link).toHaveAttribute('href', '/');
    expect(link.querySelector('img')).not.toBeNull();
  });

  it('is not a link without an address, as in the preview of the administration', () => {
    renderHeader();

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('leaves a place for the menu after the title', () => {
    const { header } = renderHeader({ children: <nav aria-label="Menu">Menu</nav> });

    expect(header.querySelector('nav')).not.toBeNull();
    expect(screen.getByRole('navigation', { name: 'Menu' })).toBeInTheDocument();
  });
});
