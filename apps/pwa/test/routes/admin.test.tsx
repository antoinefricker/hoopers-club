import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { loader as adminLoader } from '../../app/routes/admin';
import Dashboard, { loader as dashboardLoader } from '../../app/routes/admin._index';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));

const request = new Request('http://localhost:5173/admin');
// Loaders only read the request, so the rest of the route arguments can stay empty.
const args = { request } as never;

const S1 = '11111111-1111-4111-8111-111111111111';

function signedInAs(
  assignments: { role: 'admin' | 'manager' | 'editor' | 'member'; scopeId: string | null }[],
) {
  vi.mocked(requireRole).mockResolvedValue({
    user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
    actor: { userId: 'u1', assignments },
    role: 'editor',
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('admin layout loader', () => {
  it('requires an editor and returns the user and the permissions', async () => {
    signedInAs([{ role: 'manager', scopeId: S1 }]);

    const data = await adminLoader(args);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(data).toEqual({
      user: { name: 'Camille' },
      permissions: {
        pages: true,
        posts: true,
        taxonomy: false,
        media: true,
        users: true,
        invitations: true,
        scopes: false,
        blockTypes: false,
        siteHeader: false,
        menus: false,
        redirects: false,
      },
    });
  });

  it('lets the redirect of a visitor, or the 403 of a plain user, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(adminLoader(args)).rejects.toBe(refusal);
    await expect(dashboardLoader(args)).rejects.toBe(refusal);
  });
});

describe('dashboard', () => {
  async function renderDashboard() {
    const data = await dashboardLoader(args);
    const Stub = createRoutesStub([
      {
        path: '/admin',
        Component: () => (
          <Dashboard {...({ loaderData: data } as ComponentProps<typeof Dashboard>)} />
        ),
      },
    ]);
    return render(<Stub initialEntries={['/admin']} />);
  }

  it('requires an editor itself, since a child loader can be called alone', async () => {
    signedInAs([{ role: 'editor', scopeId: null }]);

    await dashboardLoader(args);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
  });

  it('offers an editor the site, the pages, the posts and the media library', async () => {
    signedInAs([{ role: 'editor', scopeId: null }]);

    await renderDashboard();

    expect(screen.getByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/admin/pages',
      '/admin/articles',
      '/admin/medias',
    ]);
    expect(screen.getByRole('heading', { name: 'Accéder au site' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Médias' })).toBeInTheDocument();
  });

  it('lists what a manager can manage', async () => {
    signedInAs([{ role: 'manager', scopeId: null }]);

    await renderDashboard();

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/admin/pages',
      '/admin/articles',
      '/admin/categories',
      '/admin/medias',
      '/admin/menus',
      '/admin/utilisateurs',
      '/admin/invitations',
    ]);
    expect(within(links[6]!).getByRole('heading', { name: 'Utilisateurs' })).toBeInTheDocument();
    // The cards are grouped under the titles of the menu.
    expect(screen.getByRole('heading', { level: 2, name: 'Contenus' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Accès' })).toBeInTheDocument();
  });

  it('offers an admin the banner and the menus, and leaves the other sections to the menu', async () => {
    signedInAs([{ role: 'admin', scopeId: null }]);

    await renderDashboard();

    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/admin/pages',
      '/admin/articles',
      '/admin/categories',
      '/admin/medias',
      '/admin/entete',
      '/admin/menus',
      '/admin/utilisateurs',
      '/admin/invitations',
    ]);
  });
});
