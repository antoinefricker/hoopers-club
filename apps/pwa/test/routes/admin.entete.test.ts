import { SiteError } from '@hoopers-club/core/site/errors';
import { updateSiteSettings } from '@hoopers-club/core/site/mutations.server';
import { getSiteSettings } from '@hoopers-club/core/site/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.entete';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/site/queries.server', () => ({ getSiteSettings: vi.fn() }));
vi.mock('@hoopers-club/core/site/mutations.server', () => ({ updateSiteSettings: vi.fn() }));

const db = { marker: 'db' };
const globalAdmin = { userId: 'admin-1', assignments: [{ role: 'admin', scopeId: null }] };

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request('http://localhost:5173/admin/entete', { method: 'POST', body }),
  } as never;
}

const fields = {
  title: 'Les Hoopers',
  headerColor: '#112233',
  headerTextColor: '',
  headerImageId: '',
  headerLogoId: 'img-logo',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: globalAdmin } as never);
});

describe('site header loader', () => {
  it('requires an admin and returns the saved values, with the address of the images', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue({
      title: 'Les Hoopers',
      headerColor: '#112233',
      headerTextColor: '#ffee00',
      headerTextColorChoice: '#ffee00',
      headerImage: { id: 'img-banner', altText: 'La salle' },
      headerLogo: null,
      updatedAt: new Date(),
    } as never);
    const request = new Request('http://localhost:5173/admin/entete');

    const result = await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'admin');
    expect(getSiteSettings).toHaveBeenCalledWith(db);
    expect(result).toEqual({
      values: {
        title: 'Les Hoopers',
        headerColor: '#112233',
        headerTextColor: '#ffee00',
        headerImage: { id: 'img-banner', altText: 'La salle', src: '/medias/img-banner/320' },
        headerLogo: null,
      },
    });
  });

  it('lets the redirect of a visitor, or the 403 of anyone else, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/entete') } as never),
    ).rejects.toBe(refusal);
    await expect(action(post(fields))).rejects.toBe(refusal);
    expect(updateSiteSettings).not.toHaveBeenCalled();
  });

  it('refuses an admin who is limited to a scope, as it refuses a lower rank', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      actor: { userId: 'admin-2', assignments: [{ role: 'admin', scopeId: 's1' }] },
    } as never);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/entete') } as never),
    ).rejects.toMatchObject({ status: 403 });
    await expect(action(post(fields))).rejects.toMatchObject({ status: 403 });
    expect(updateSiteSettings).not.toHaveBeenCalled();
  });
});

describe('site header action', () => {
  it('saves the four values, an empty image as null, and says so', async () => {
    vi.mocked(updateSiteSettings).mockResolvedValue({} as never);

    const result = await action(post(fields));

    expect(updateSiteSettings).toHaveBeenCalledWith(db, 'admin-1', {
      title: 'Les Hoopers',
      headerColor: '#112233',
      headerTextColor: null,
      headerImageId: null,
      headerLogoId: 'img-logo',
    });
    expect(result).toEqual({ ok: true, message: 'L’en-tête du site a été enregistré.' });
  });

  it('sends the text colour that was chosen, and null for an empty or blank field', async () => {
    vi.mocked(updateSiteSettings).mockResolvedValue({} as never);

    await action(post({ ...fields, headerTextColor: '#FFEE00' }));
    expect(updateSiteSettings).toHaveBeenLastCalledWith(
      db,
      'admin-1',
      expect.objectContaining({ headerTextColor: '#FFEE00' }),
    );

    await action(post({ ...fields, headerTextColor: '   ' }));
    expect(updateSiteSettings).toHaveBeenLastCalledWith(
      db,
      'admin-1',
      expect.objectContaining({ headerTextColor: null }),
    );
  });

  it('sends nothing but text, even when fields are missing', async () => {
    vi.mocked(updateSiteSettings).mockResolvedValue({} as never);

    await action(post({}));

    expect(updateSiteSettings).toHaveBeenCalledWith(db, 'admin-1', {
      title: '',
      headerColor: '',
      headerTextColor: null,
      headerImageId: null,
      headerLogoId: null,
    });
  });

  it.each([
    ['forbidden', 403],
    ['invalid_input', 422],
    ['header_image_not_public', 422],
  ] as const)(
    'answers a refusal %s with its French message and status %i',
    async (code, status) => {
      vi.mocked(updateSiteSettings).mockRejectedValue(new SiteError(code));

      const result = (await action(post(fields))) as unknown as {
        data: { ok: boolean; message: string };
        init: { status: number };
      };

      expect(result.init.status).toBe(status);
      expect(result.data.ok).toBe(false);
      expect(result.data.message.length).toBeGreaterThan(10);
    },
  );

  it('throws anything that is not a site error again', async () => {
    const outage = new Error('database down');
    vi.mocked(updateSiteSettings).mockRejectedValue(outage);

    await expect(action(post(fields))).rejects.toBe(outage);
  });
});
