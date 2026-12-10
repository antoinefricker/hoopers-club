import { getPageForViewer } from '@hoopers-club/core/pages/queries.server';
import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccess, redirectToLogin } from '~/lib/session.server';

import PublicPage, { headers, loader, meta } from '../../app/routes/_public.$';

vi.mock('~/lib/session.server', () => ({ getAccess: vi.fn(), redirectToLogin: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/storage.server', () => ({ storage: {} }));
vi.mock('@hoopers-club/core/pages/queries.server', () => ({ getPageForViewer: vi.fn() }));

const view = (overrides: Record<string, unknown> = {}) => ({
  kind: 'page' as const,
  page: {
    id: 'p1',
    title: 'Nos équipes',
    path: 'club/equipes',
    publicationStatus: 'published' as const,
  },
  blocks: [{ id: 'b1', type: 'markdown', data: { markdown: 'Bienvenue' } }],
  seo: { title: 'Nos équipes', description: null, imageUrl: null },
  unpublished: false,
  canEdit: false,
  restricted: false,
  ...overrides,
});

const args = (path: string) =>
  ({ request: new Request(`http://localhost:5173/${path}`), params: { '*': path } }) as never;

const valueOf = async (answer: unknown) => ((await answer) as { data: unknown }).data;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAccess).mockResolvedValue(null);
});

describe('public page route', () => {
  it('asks for the page at the path, as a visitor or as the signed-in person', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue(view());

    await loader(args('club/equipes'));
    expect(getPageForViewer).toHaveBeenLastCalledWith(
      { marker: 'db' },
      {},
      null,
      'club/equipes',
      expect.any(Date),
    );

    const actor = { userId: 'u1', assignments: [] };
    vi.mocked(getAccess).mockResolvedValue({ user: { id: 'u1' }, actor } as never);
    await loader(args('club/equipes'));
    expect(getPageForViewer).toHaveBeenLastCalledWith(
      { marker: 'db' },
      {},
      actor,
      'club/equipes',
      expect.any(Date),
    );
  });

  it('returns the page and what the view needs', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue(view());

    expect(await valueOf(loader(args('club/equipes')))).toMatchObject({
      kind: 'page',
      page: { title: 'Nos équipes' },
      blocks: [{ id: 'b1' }],
      unpublished: false,
    });
  });

  it('answers 404 when no page lives there, with no hint about hidden ones', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'not_found' });

    await expect(loader(args('nope'))).rejects.toMatchObject({ status: 404 });
  });

  it('answers 301 to the current address of a page that moved', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'redirect', to: '/club/teams' });

    const thrown = await loader(args('club/equipes')).catch((error: Response) => error);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(301);
    expect((thrown as Response).headers.get('Location')).toBe('/club/teams');
  });

  it('redirects a visitor to the login page, which brings them back', async () => {
    const redirection = new Response(null, { status: 302 });
    vi.mocked(redirectToLogin).mockReturnValue(redirection as never);
    vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'login_required' });
    const request = args('club/membres');

    await expect(loader(request)).rejects.toBe(redirection);
    expect(redirectToLogin).toHaveBeenCalledWith((request as { request: Request }).request);
  });

  it('answers 403 to someone whose rank is too low', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue({ kind: 'forbidden' });

    await expect(loader(args('club/staff'))).rejects.toMatchObject({ status: 403 });
  });

  it('keeps a restricted or unpublished page out of caches, and lets a public one through', async () => {
    vi.mocked(getPageForViewer).mockResolvedValue(view({ restricted: true, unpublished: true }));
    const restricted = (await loader(args('x'))) as { init: { headers: Record<string, string> } };
    expect(restricted.init.headers).toEqual({ 'Cache-Control': 'private, no-store' });

    vi.mocked(getPageForViewer).mockResolvedValue(view());
    const open = (await loader(args('x'))) as { init: { headers: Record<string, string> } };
    expect(open.init.headers).toEqual({});
  });

  it('hands the headers of the loader to the document', () => {
    const loaderHeaders = new Headers({ 'Cache-Control': 'private, no-store' });

    expect(headers({ loaderHeaders } as never)).toBe(loaderHeaders);
  });

  it('describes the page with its SEO data, and noindex when it is restricted', () => {
    const tags = meta({
      loaderData: view({
        seo: {
          title: 'Équipes',
          description: 'Les équipes',
          imageUrl: 'https://cdn.example/a.jpg',
        },
        restricted: true,
      }),
    } as never);

    expect(tags).toContainEqual({ title: 'Équipes – HoopersClub' });
    expect(tags).toContainEqual({ property: 'og:image', content: 'https://cdn.example/a.jpg' });
    expect(tags).toContainEqual({ name: 'robots', content: 'noindex' });
  });

  it('has a title when there is no page to describe', () => {
    expect(meta({ loaderData: undefined } as never)).toEqual([
      { title: 'Page introuvable – HoopersClub' },
    ]);
  });

  it('puts the title of the site in the tab title and in og:site_name', () => {
    const matches = [{ id: 'routes/_public', loaderData: { site: { title: 'Les Hoopers' } } }];

    expect(meta({ loaderData: view(), matches } as never)).toEqual(
      expect.arrayContaining([
        { title: 'Nos équipes – Les Hoopers' },
        { property: 'og:site_name', content: 'Les Hoopers' },
      ]),
    );
    expect(meta({ loaderData: undefined, matches } as never)).toEqual([
      { title: 'Page introuvable – Les Hoopers' },
    ]);
  });

  it('renders the page', async () => {
    const Stub = createRoutesStub([
      { path: '/club/equipes', Component: PublicPage as never, loader: () => view() },
    ]);
    render(<Stub initialEntries={['/club/equipes']} />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nos équipes' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bienvenue')).toBeInTheDocument();
  });
});
