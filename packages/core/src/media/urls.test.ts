import { describe, expect, it } from 'vitest';

import { createMemoryStorage } from './memory-storage.server';
import { imagePath, imageUrl } from './urls';

const id = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';
const storage = createMemoryStorage();

describe('imagePath', () => {
  it('is the route of the app that serves the image', () => {
    expect(imagePath(id, '800')).toBe(`/medias/${id}/800`);
    expect(imagePath(id, 'original')).toBe(`/medias/${id}/original`);
  });
});

describe('imageUrl', () => {
  it('points a public image straight at the public bucket', () => {
    const image = { id, mimeType: 'image/png' as const, minRole: 'public' as const };

    expect(imageUrl(storage, image, '800')).toBe(
      `https://memory.invalid/public/images/${id}/800.webp`,
    );
    expect(imageUrl(storage, image, 'original')).toBe(
      `https://memory.invalid/public/images/${id}/original.png`,
    );
  });

  it.each(['viewer', 'member', 'editor', 'manager', 'admin'] as const)(
    'sends an image restricted to %s through the app, which checks the rank',
    (minRole) => {
      const image = { id, mimeType: 'image/jpeg' as const, minRole };

      expect(imageUrl(storage, image, '320')).toBe(`/medias/${id}/320`);
    },
  );
});
