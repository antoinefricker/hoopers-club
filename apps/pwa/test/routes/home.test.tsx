import { getPageForViewer } from '@hoopers-club/core/pages/queries.server';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccess, redirectToLogin } from '~/lib/session.server';

import Home, { headers, loader, meta } from '../../app/routes/_public._index';

vi.mock('~/lib/session.server', () => ({ getAccess: vi.fn(), redirectToLogin: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/storage.server', () => ({ storage: {} }));
vi.mock('@hoopers-club/core/pages/queries.server', () => ({ getPageForViewer: vi.fn() }));

const S1 = '11111111-1111-4111-8111-111111111111';
const args = { request: new Request('http://localhost:5173/') } as never;

function signedInWith(
  assignments: { role: 'admin' | 'manager' | 'editor' | 'member'; scopeId: string | null }[],
) {
  vi.mocked(getAccess).mockResolvedValue({
    user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
    actor: { userId: 'u1', assignments },
  } as never);
}

function renderHome(canAccessAdmin = false) {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: Home as never,
      loader: () => ({ kind: 'none', canAccessAdmin }),
    },
  ]);
  return render(<Stub />);
}

/** What a loader answers with `data(...)`: the value, whatever the headers. */
const valueOf = async (answer: unknown) => ((await answer) as { data: unknown }).data;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAccess).mockResolvedValue(null);
  vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'not_found' });
});

describe('home page', () => {
  it('is written in French', async () => {
    renderHome();

    expect(await screen.findByRole('heading', { name: 'HoopersClub' })).toBeInTheDocument();
    expect(screen.getByText('Le site internet de votre club de basket.')).toBeInTheDocument();
  });

  it('links to the login page for a visitor', async () => {
    renderHome();

    expect(await screen.findByRole('link', { name: 'Se connecter' })).toHaveAttribute(
      'href',
      '/auth/connexion',
    );
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('links to the administration instead of the login page for someone who can enter it', async () => {
    renderHome(true);

    expect(await screen.findByRole('link', { name: 'Administration' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(screen.queryByRole('link', { name: 'Se connecter' })).not.toBeInTheDocument();
  });

  it('can be reached with the keyboard', async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole('link', { name: 'Se connecter' });

    await user.tab();

    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveFocus();
  });

  it('sets a title and a description', () => {
    const tags = meta({
      loaderData: { kind: 'none', canAccessAdmin: false },
    } as unknown as Parameters<typeof meta>[0]);

    expect(tags).toContainEqual({ title: 'HoopersClub' });
    expect(tags).toContainEqual(expect.objectContaining({ name: 'description' }));
  });
});

describe('home loader', () => {
  it('does not offer the administration to a visitor', async () => {
    vi.mocked(getAccess).mockResolvedValue(null);

    expect(await valueOf(loader(args))).toEqual({ kind: 'none', canAccessAdmin: false });
  });

  it('does not offer the administration to a plain user', async () => {
    signedInWith([]);

    expect(await valueOf(loader(args))).toEqual({ kind: 'none', canAccessAdmin: false });
  });

  it.each([
    ['a member', [{ role: 'member', scopeId: null }]],
    ['a scoped member', [{ role: 'member', scopeId: S1 }]],
  ] as const)('does not offer the administration to %s', async (_name, assignments) => {
    signedInWith([...assignments]);

    expect(await valueOf(loader(args))).toEqual({ kind: 'none', canAccessAdmin: false });
  });

  it.each([
    ['an admin', [{ role: 'admin', scopeId: null }]],
    ['a manager', [{ role: 'manager', scopeId: null }]],
    ['an editor', [{ role: 'editor', scopeId: null }]],
    ['a scoped editor', [{ role: 'editor', scopeId: S1 }]],
  ] as const)('offers the administration to %s', async (_name, assignments) => {
    signedInWith([...assignments]);

    expect(await valueOf(loader(args))).toEqual({ kind: 'none', canAccessAdmin: true });
  });
});

describe('home page from the pages', () => {
  const view = (overrides: Record<string, unknown> = {}) => ({
    kind: 'page' as const,
    page: {
      id: 'p1',
      title: 'Bienvenue au club',
      path: '',
      publicationStatus: 'published' as const,
    },
    blocks: [{ id: 'b1', type: 'markdown', data: { markdown: 'Le **club** de basket' } }],
    seo: { title: 'Accueil', description: 'Le club', imageUrl: null },
    unpublished: false,
    canEdit: false,
    restricted: false,
    ...overrides,
  });

  it('asks for the page with the empty path, as the signed-in person', async () => {
    const actor = { userId: 'u1', assignments: [] };
    vi.mocked(getAccess).mockResolvedValue({ user: { id: 'u1' }, actor } as never);
    vi.mocked(getPageForViewer).mockResolvedValue(view());

    const answer = await valueOf(loader(args));

    expect(getPageForViewer).toHaveBeenCalledWith(
      { marker: 'db' },
      {},
      actor,
      '',
      expect.any(Date),
    );
    expect(answer).toMatchObject({ kind: 'page', page: { title: 'Bienvenue au club' } });
  });

  it('asks as a visitor when nobody is signed in', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue(view());

    await loader(args);

    expect(getPageForViewer).toHaveBeenCalledWith({ marker: 'db' }, {}, null, '', expect.any(Date));
  });

  it('keeps a public home page out of private caches only when it needs it', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue(view());
    const open = (await loader(args)) as { init: { headers: Record<string, string> } };
    expect(open.init.headers).toEqual({});

    vi.mocked(getPageForViewer).mockResolvedValue(view({ restricted: true }));
    const restricted = (await loader(args)) as { init: { headers: Record<string, string> } };
    expect(restricted.init.headers).toEqual({ 'Cache-Control': 'private, no-store' });
  });

  it('hands the headers of the loader to the document', () => {
    const loaderHeaders = new Headers({ 'Cache-Control': 'private, no-store' });

    expect(headers({ loaderHeaders } as never)).toBe(loaderHeaders);
  });

  it('shows the home page instead of the placeholder', async () => {
    const Stub = createRoutesStub([{ path: '/', Component: Home as never, loader: () => view() }]);
    render(<Stub />);

    expect(await screen.findByRole('heading', { name: 'Bienvenue au club' })).toBeInTheDocument();
    expect(screen.queryByText('Le site internet de votre club de basket.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Se connecter' })).not.toBeInTheDocument();
  });

  it('puts the title of the site in the placeholder, its tab title and its page tags', async () => {
    const matches = [{ id: 'routes/_public', loaderData: { site: { title: 'Les Hoopers' } } }];
    const Stub = createRoutesStub([
      {
        id: 'routes/_public',
        path: '/',
        loader: () => ({ site: { title: 'Les Hoopers' } }),
        children: [
          {
            index: true,
            Component: Home as never,
            loader: () => ({ kind: 'none', canAccessAdmin: false }),
          },
        ],
      },
    ]);
    render(<Stub />);
    expect(await screen.findByRole('heading', { name: 'Les Hoopers' })).toBeInTheDocument();

    expect(
      meta({ loaderData: { kind: 'none', canAccessAdmin: false }, matches } as never),
    ).toContainEqual({ title: 'Les Hoopers' });
    expect(meta({ loaderData: view(), matches } as never)).toContainEqual({
      title: 'Accueil – Les Hoopers',
    });
  });

  it('describes the home page with its own tags', () => {
    const tags = meta({ loaderData: view() } as unknown as Parameters<typeof meta>[0]);

    expect(tags).toContainEqual({ title: 'Accueil – HoopersClub' });
    expect(tags).toContainEqual({ name: 'description', content: 'Le club' });
  });

  it('sends a visitor to the login page when the home page needs an account', async () => {
    const redirection = new Response(null, { status: 302 });
    vi.mocked(redirectToLogin).mockReturnValue(redirection as never);
    vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'login_required' });

    await expect(loader(args)).rejects.toBe(redirection);
  });

  it('answers 403 when the person may not read the home page', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'forbidden' });

    await expect(loader(args)).rejects.toMatchObject({ status: 403 });
  });
});
