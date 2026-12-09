import type { ViewImage } from '@hoopers-club/core/layouts/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GalleryView } from './gallery-view';

const image = (id: string, overrides: Partial<ViewImage> = {}): ViewImage => ({
  id,
  altText: `Photo ${id}`,
  width: 1600,
  height: 900,
  urls: { '320': `/m/${id}/320`, '800': `/m/${id}/800`, '1600': `/m/${id}/1600` },
  ...overrides,
});

describe('GalleryView', () => {
  it('renders each image with its alternative text, its size and a srcset of its variants', () => {
    render(<GalleryView data={{ images: [image('a'), image('b')] }} />);

    const first = screen.getByAltText('Photo a');
    expect(first).toHaveAttribute('src', '/m/a/800');
    expect(first).toHaveAttribute('srcset', '/m/a/320 320w, /m/a/800 800w, /m/a/1600 1600w');
    expect(first).toHaveAttribute('width', '1600');
    expect(first).toHaveAttribute('height', '900');
    expect(first).toHaveAttribute('loading', 'lazy');
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
      'Photo a',
      'Photo b',
    ]);
  });

  it('renders nothing for an empty gallery', () => {
    const { container } = render(<GalleryView data={{ images: [] }} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing for data that has no images', () => {
    const { container } = render(<GalleryView data={{}} />);

    expect(container).toBeEmptyDOMElement();
  });
});
