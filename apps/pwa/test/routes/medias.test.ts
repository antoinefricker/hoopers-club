// @vitest-environment node
import { getImage } from '@hoopers-club/core/media/queries.server';
import type { Image } from '@hoopers-club/core/media/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccess } from '~/lib/session.server';

import { loader } from '../../app/routes/medias.$id.$variant';

vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
// The in-memory storage signs URLs the way the tests below expect them.
vi.mock('~/lib/storage.server', async () => {
  const { createMemoryStorage } = await import('@hoopers-club/core/media/memory-storage.server');
  return { storage: createMemoryStorage() };
});
vi.mock('~/lib/session.server', () => ({ getAccess: vi.fn() }));
vi.mock('@hoopers-club/core/media/queries.server', () => ({ getImage: vi.fn() }));

const ID = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';
const SCOPE_A = '11111111-1111-4111-8111-111111111111';
const SCOPE_B = '22222222-2222-4222-8222-222222222222';

const image = (overrides: Partial<Image> = {}): Image => ({
  id: ID,
  filename: 'photo.jpg',
  altText: 'Une photo',
  mimeType: 'image/jpeg',
  sizeBytes: 1000,
  width: 800,
  height: 600,
  minRole: 'viewer',
  scopeIds: [],
  createdBy: null,
  createdAt: new Date('2026-12-05T10:00:00Z'),
  ...overrides,
});

const signedInAs = (...assignments: { role: 'editor' | 'member'; scopeId: string | null }[]) =>
  vi.mocked(getAccess).mockResolvedValue({
    user: { id: 'u1' },
    actor: { userId: 'u1', assignments },
  } as never);

async function ask(variant = '800', id = ID) {
  return loader({
    request: new Request(`http://localhost:5173/medias/${id}/${variant}`),
    params: { id, variant },
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAccess).mockResolvedValue(null);
});

describe('GET /medias/:id/:variant', () => {
  describe('a public image', () => {
    beforeEach(() => {
      vi.mocked(getImage).mockResolvedValue(image({ minRole: 'public' }));
    });

    it('redirects to the public bucket, without looking at who asks', async () => {
      const response = await ask('800');

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe(
        `https://memory.invalid/public/images/${ID}/800.webp`,
      );
      expect(response.headers.get('cache-control')).toBe('public, max-age=300');
      expect(getAccess).not.toHaveBeenCalled();
    });

    it.each([
      ['original', `images/${ID}/original.jpg`],
      ['320', `images/${ID}/320.webp`],
      ['1600', `images/${ID}/1600.webp`],
    ])('knows the file of the %s variant', async (variant, key) => {
      const response = await ask(variant);

      expect(response.headers.get('location')).toBe(`https://memory.invalid/public/${key}`);
    });
  });

  describe('a restricted image', () => {
    it('redirects a viewer of the image to a short-lived signed URL, never cached', async () => {
      vi.mocked(getImage).mockResolvedValue(image({ minRole: 'viewer' }));
      signedInAs();

      const response = await ask('800');

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe(
        `https://memory.invalid/private/images/${ID}/800.webp?expires=60`,
      );
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    });

    it('redirects an editor on the scope of the image', async () => {
      vi.mocked(getImage).mockResolvedValue(image({ minRole: 'editor', scopeIds: [SCOPE_A] }));
      signedInAs({ role: 'editor', scopeId: SCOPE_A });

      const response = await ask('original');

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toContain(`/private/images/${ID}/original.jpg`);
    });

    it('answers 401 to a visitor', async () => {
      vi.mocked(getImage).mockResolvedValue(image({ minRole: 'viewer' }));

      const response = await ask('800');

      expect(response.status).toBe(401);
      expect(await response.text()).toBe('');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('location')).toBeNull();
    });

    it.each([
      ['a viewer, for an editor-only image', image({ minRole: 'editor' }), []],
      [
        'an editor on another scope',
        image({ minRole: 'editor', scopeIds: [SCOPE_A] }),
        [{ role: 'editor' as const, scopeId: SCOPE_B }],
      ],
      [
        'a scoped editor, for an image with no scope',
        image({ minRole: 'editor', scopeIds: [] }),
        [{ role: 'editor' as const, scopeId: SCOPE_A }],
      ],
    ])('answers 403 to %s', async (_label, restricted, assignments) => {
      vi.mocked(getImage).mockResolvedValue(restricted);
      signedInAs(...assignments);

      const response = await ask('800');

      expect(response.status).toBe(403);
      expect(await response.text()).toBe('');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('location')).toBeNull();
    });
  });

  describe('what does not exist', () => {
    it('answers 404 for an unknown image', async () => {
      vi.mocked(getImage).mockResolvedValue(null);

      const response = await ask('800');

      expect(response.status).toBe(404);
      expect(await response.text()).toBe('');
      expect(response.headers.get('cache-control')).toBe('no-store');
    });

    it('answers 404 for an id that is not an id, whatever the database says', async () => {
      vi.mocked(getImage).mockResolvedValue(null);

      expect((await ask('800', 'not-a-uuid')).status).toBe(404);
      expect(getImage).toHaveBeenCalledWith({ marker: 'db' }, 'not-a-uuid');
    });

    it.each(['1200', 'large', '800.webp', '', 'ORIGINAL'])(
      'answers 404 for the variant "%s" without reading the database',
      async (variant) => {
        const response = await ask(variant);

        expect(response.status).toBe(404);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(getImage).not.toHaveBeenCalled();
      },
    );
  });
});
