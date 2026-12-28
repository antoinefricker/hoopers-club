import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GalleryPreview } from './gallery-preview';

describe('GalleryPreview', () => {
  it('shows each image of the ids the editor holds, through the media route', () => {
    render(<GalleryPreview data={{ imageIds: ['a', 'b'] }} />);

    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('src', '/medias/a/800');
    expect(images[1]).toHaveAttribute('srcset', expect.stringContaining('/medias/b/1600 1600w'));
  });

  it('says so when the gallery is empty', () => {
    render(<GalleryPreview data={{ imageIds: [] }} />);

    expect(screen.getByText(/Bloc vide/)).toBeInTheDocument();
  });
});
