import { countDashboardFigures } from '@hoopers-club/core/dashboard/queries.server';
import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { accountPageData } from '~/lib/account.server';
import { requireRole } from '~/lib/session.server';

import { loader as adminLoader } from '../../app/routes/admin';
import Dashboard, { loader as dashboardLoader } from '../../app/routes/admin._index';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/account.server', () => ({ accountPageData: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: {} } }));
vi.mock('@hoopers-club/core/dashboard/queries.server', () => ({ countDashboardFigures: vi.fn() }));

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
  vi.mocked(countDashboardFigures).mockResolvedValue({});
  vi.mocked(accountPageData).mockResolvedValue({
    user: { name: 'Camille', email: 'camille@club.example' },
    roles: [{ role: 'editor', scope: null }],
    emailConfirmed: false,
    canDelete: true,
    bio: '',
  });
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
        plays: true,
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
      sidebarOpen: true,
    });
  });

  it('returns the menu state saved in the cookie, expanded when there is none', async () => {
    signedInAs([{ role: 'editor', scopeId: null }]);
    const withCookie = (cookie: string) =>
      ({ request: new Request(request, { headers: { Cookie: cookie } }) }) as never;

    expect(await adminLoader(withCookie('sidebar_state=false'))).toMatchObject({
      sidebarOpen: false,
    });
    expect(await adminLoader(withCookie('sidebar_state=true'))).toMatchObject({
      sidebarOpen: true,
    });
    expect(await adminLoader(args)).toMatchObject({ sidebarOpen: true });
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

  it('offers an editor the site, their account, the pages, the posts, the plays and the media library', async () => {
    signedInAs([{ role: 'editor', scopeId: null }]);

    await renderDashboard();

    expect(screen.getByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/admin/compte',
      '/admin/pages',
      '/admin/articles',
      '/admin/systemes',
      '/admin/medias',
    ]);
    expect(screen.getByRole('heading', { name: 'Accéder au site' })).toBeInTheDocument();
    const account = screen.getByRole('link', { name: /Votre compte/ });
    expect(within(account).getByText('Camille')).toBeInTheDocument();
    // A global role is a light blue badge, as on the account page.
    expect(within(account).getByText('Éditeur').closest('[data-role]')).toHaveAttribute(
      'data-variant',
      'info',
    );
    expect(screen.getByRole('heading', { name: 'Médias' })).toBeInTheDocument();
  });

  it('asks for the figures of the sections the person can open', async () => {
    signedInAs([{ role: 'editor', scopeId: null }]);

    await dashboardLoader(args);

    expect(countDashboardFigures).toHaveBeenCalledWith(
      {},
      { userId: 'u1', assignments: [{ role: 'editor', scopeId: null }] },
      expect.objectContaining({
        pages: true,
        posts: true,
        media: true,
        users: false,
        invitations: false,
      }),
    );
  });

  it('shows how many there are on the cards that have a figure', async () => {
    signedInAs([{ role: 'manager', scopeId: null }]);
    vi.mocked(countDashboardFigures).mockResolvedValue({
      pages: 1,
      posts: 12,
      media: 0,
      users: 34,
      invitations: 2,
    });

    await renderDashboard();

    const card = (name: string) => screen.getByRole('heading', { name }).closest('a')!;
    expect(card('Pages')).toHaveTextContent('1 page');
    expect(card('Articles')).toHaveTextContent('12 articles');
    expect(card('Médias')).toHaveTextContent('0 média');
    expect(card('Utilisateurs')).toHaveTextContent('34 utilisateurs');
    expect(card('Invitations')).toHaveTextContent('2 invitations en attente');
    // The cards that do not count stay as they were.
    expect(card('Catégories et étiquettes')).not.toHaveTextContent(/\d/);
  });

  it('lists what a manager can manage', async () => {
    signedInAs([{ role: 'manager', scopeId: null }]);

    await renderDashboard();

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/admin/compte',
      '/admin/pages',
      '/admin/articles',
      '/admin/systemes',
      '/admin/categories',
      '/admin/medias',
      '/admin/menus',
      '/admin/utilisateurs',
      '/admin/invitations',
    ]);
    expect(within(links[8]!).getByRole('heading', { name: 'Utilisateurs' })).toBeInTheDocument();
    // The cards are grouped under the titles of the menu.
    expect(screen.getByRole('heading', { level: 2, name: 'Contenus' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Accès' })).toBeInTheDocument();
  });

  it('offers an admin the banner and the menus, and leaves the other sections to the menu', async () => {
    signedInAs([{ role: 'admin', scopeId: null }]);

    await renderDashboard();

    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/admin/compte',
      '/admin/pages',
      '/admin/articles',
      '/admin/systemes',
      '/admin/categories',
      '/admin/medias',
      '/admin/entete',
      '/admin/menus',
      '/admin/utilisateurs',
      '/admin/invitations',
    ]);
  });
});
