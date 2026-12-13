import { getPostForViewer, listPublicPosts } from '@hoopers-club/core/posts/queries.server';
import { render, screen } from '@testing-library/react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccess, redirectToLogin } from '~/lib/session.server';

import Blog, {
  headers as feedHeaders,
  loader as feedLoader,
  meta as feedMeta,
} from '../../app/routes/_public.blog._index';
import BlogPost, {
  headers as postHeaders,
  loader as postLoader,
  meta as postMeta,
} from '../../app/routes/_public.blog.$slug';

vi.mock('~/lib/session.server', () => ({ getAccess: vi.fn(), redirectToLogin: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/storage.server', () => ({ storage: {} }));
vi.mock('@hoopers-club/core/posts/queries.server', () => ({
  getPostForViewer: vi.fn(),
  listPublicPosts: vi.fn(),
}));

const category = { id: 'c1', slug: 'communiques', label: 'Communiqués' };
const tag = { id: 't1', slug: 'u13', label: 'U13' };

const feed = (overrides: Record<string, unknown> = {}) => ({
  posts: [
    {
      id: 'p1',
      slug: 'victoire-u13',
      title: 'Victoire des U13',
      publishedAt: new Date('2026-12-01T10:00:00Z'),
      summary: 'Un beau match',
      imageUrl: null,
      imageAlt: null,
      categories: [category],
      tags: [tag],
    },
  ],
  total: 1,
  page: 1,
  pageSize: 10,
  category: null,
  tag: null,
  filterUnknown: false,
  categoryChoices: [category],
  tagChoices: [tag],
  ...overrides,
});

const view = (overrides: Record<string, unknown> = {}) => ({
  kind: 'post' as const,
  post: {
    id: 'p1',
    slug: 'victoire-u13',
    title: 'Victoire des U13',
    publicationStatus: 'published' as const,
    publishedAt: new Date('2026-12-01T10:00:00Z'),
    categories: [category],
    tags: [tag],
  },
  blocks: [{ id: 'b1', type: 'markdown', data: { markdown: 'Un **beau** match' } }],
  seo: { title: 'Victoire des U13', description: 'Un beau match', imageUrl: null },
  unpublished: false,
  canEdit: false,
  restricted: false,
  ...overrides,
});

const feedArgs = (query = '') =>
  ({ request: new Request(`http://localhost:5173/blog${query}`) }) as never;
const postArgs = (slug = 'victoire-u13') =>
  ({ request: new Request(`http://localhost:5173/blog/${slug}`), params: { slug } }) as never;

/** The props of a route component, of which a test only gives the loader data. */
const asProps = <T extends (props: never) => unknown>(loaderData: object) =>
  ({ loaderData }) as unknown as Parameters<T>[0];

const valueOf = async (answer: unknown) => ((await answer) as { data: object }).data;
const headersOf = async (answer: unknown) =>
  ((await answer) as { init: { headers?: Record<string, string> } | null }).init?.headers ?? {};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAccess).mockResolvedValue(null);
});

describe('blog feed route', () => {
  it('reads the filters and the page from the address, as a visitor', async () => {
    vi.mocked(listPublicPosts).mockResolvedValue(feed() as never);

    await feedLoader(feedArgs('?categorie=communiques&etiquette=u13&page=2'));

    expect(listPublicPosts).toHaveBeenCalledWith({ marker: 'db' }, {}, null, expect.any(Date), {
      categorySlug: 'communiques',
      tagSlug: 'u13',
      page: 2,
    });
  });

  it('treats a page that is not a positive integer as the first, and empty filters as none', async () => {
    vi.mocked(listPublicPosts).mockResolvedValue(feed() as never);

    for (const page of ['0', '-3', 'abc']) {
      await feedLoader(feedArgs(`?categorie=&page=${page}`));
      expect(listPublicPosts).toHaveBeenLastCalledWith(
        { marker: 'db' },
        {},
        null,
        expect.any(Date),
        { categorySlug: undefined, tagSlug: undefined, page: 1 },
      );
    }
  });

  it('answers 404 for a filter that names nothing', async () => {
    vi.mocked(listPublicPosts).mockResolvedValue(
      feed({ posts: [], total: 0, filterUnknown: true }) as never,
    );

    await expect(feedLoader(feedArgs('?categorie=nope'))).rejects.toMatchObject({ status: 404 });
  });

  it('may be cached for a visitor, and is private for a signed-in person', async () => {
    vi.mocked(listPublicPosts).mockResolvedValue(feed() as never);
    expect(await headersOf(feedLoader(feedArgs()))).toEqual({});

    vi.mocked(getAccess).mockResolvedValue({
      user: { id: 'u1' },
      actor: { userId: 'u1', assignments: [] },
    } as never);
    expect(await headersOf(feedLoader(feedArgs()))).toEqual({
      'Cache-Control': 'private, no-store',
    });
    expect(feedHeaders({ loaderHeaders: { a: 'b' } } as never)).toEqual({ a: 'b' });
  });

  it('names the filters in use in the title', () => {
    const titleOf = (loaderData: unknown) =>
      (feedMeta({ loaderData, matches: [] } as never) as { title?: string }[])[0]!.title;

    expect(titleOf(feed())).toBe('Blog – HoopersClub');
    expect(titleOf(feed({ category, tag }))).toBe('Blog · Communiqués · U13 – HoopersClub');
  });

  it('shows the cards, the filter bar that keeps the other filter, and the pages', async () => {
    const data = await valueOf(feedLoader(feedArgs()));
    const Stub = createRoutesStub([
      {
        path: '/blog',
        Component: () => (
          <Blog {...asProps<typeof Blog>({ ...data, category, total: 25, pageSize: 10 })} />
        ),
      },
    ]);
    vi.mocked(listPublicPosts).mockResolvedValue(feed() as never);
    render(<Stub initialEntries={['/blog']} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Blog' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Victoire des U13' })).toHaveAttribute(
      'href',
      '/blog/victoire-u13',
    );
    expect(screen.getByText('01/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Un beau match')).toBeInTheDocument();
    // The category is selected: the tag link keeps it, and "Toutes" drops it.
    expect(screen.getByRole('link', { name: 'Communiqués', current: true })).toHaveAttribute(
      'href',
      '/blog?categorie=communiques',
    );
    expect(screen.getAllByRole('link', { name: 'U13' })[0]).toHaveAttribute(
      'href',
      '/blog?categorie=communiques&etiquette=u13',
    );
    expect(screen.getAllByRole('link', { name: 'Toutes' })[0]).toHaveAttribute('href', '/blog');
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute(
      'href',
      '/blog?categorie=communiques&page=2',
    );
  });
});

describe('blog post route', () => {
  it('asks for the post at the slug, as a visitor or as the signed-in person', async () => {
    vi.mocked(getPostForViewer).mockResolvedValue(view() as never);
    await postLoader(postArgs());
    expect(getPostForViewer).toHaveBeenLastCalledWith(
      { marker: 'db' },
      {},
      null,
      'victoire-u13',
      expect.any(Date),
    );

    const actor = { userId: 'u1', assignments: [] };
    vi.mocked(getAccess).mockResolvedValue({ user: { id: 'u1' }, actor } as never);
    await postLoader(postArgs());
    expect(getPostForViewer).toHaveBeenLastCalledWith(
      { marker: 'db' },
      {},
      actor,
      'victoire-u13',
      expect.any(Date),
    );
  });

  it('returns the post, cacheable when it is public to everyone', async () => {
    vi.mocked(getPostForViewer).mockResolvedValue(view() as never);

    const answer = postLoader(postArgs());
    expect(await valueOf(answer)).toMatchObject({ kind: 'post', unpublished: false });
    expect(await headersOf(answer)).toEqual({});
  });

  it('is private and not cached when the post is restricted or not published', async () => {
    vi.mocked(getPostForViewer).mockResolvedValue(
      view({ restricted: true, unpublished: true }) as never,
    );
    expect(await headersOf(postLoader(postArgs()))).toEqual({
      'Cache-Control': 'private, no-store',
    });
    expect(postHeaders({ loaderHeaders: { a: 'b' } } as never)).toEqual({ a: 'b' });
  });

  it('sends a visitor to the login page when the post needs an account', async () => {
    const redirect = new Response(null, { status: 302, headers: { Location: '/auth/connexion' } });
    vi.mocked(redirectToLogin).mockReturnValue(redirect as never);
    vi.mocked(getPostForViewer).mockResolvedValue({ kind: 'login_required' });

    await expect(postLoader(postArgs())).rejects.toBe(redirect);
    expect(redirectToLogin).toHaveBeenCalled();
  });

  it('answers 403 for a rank that is too low and 404 for a post that is not there', async () => {
    vi.mocked(getPostForViewer).mockResolvedValueOnce({ kind: 'forbidden' });
    await expect(postLoader(postArgs())).rejects.toMatchObject({ status: 403 });

    vi.mocked(getPostForViewer).mockResolvedValueOnce({ kind: 'not_found' });
    await expect(postLoader(postArgs('nope'))).rejects.toMatchObject({ status: 404 });
  });

  it('builds the tags from the SEO data, with noindex only for a restricted post', () => {
    const tagsOf = (post: ReturnType<typeof view>) =>
      postMeta({ loaderData: post, matches: [] } as never) as Record<string, string>[];

    const open = tagsOf(view());
    expect(open[0]).toEqual({ title: 'Victoire des U13 – HoopersClub' });
    expect(open).toContainEqual({ property: 'og:type', content: 'article' });
    expect(open).toContainEqual({ name: 'twitter:card', content: 'summary' });
    expect(open.some((tag) => tag.name === 'robots')).toBe(false);

    const closed = tagsOf(
      view({ restricted: true, seo: { title: 'T', description: null, imageUrl: '/i.jpg' } }),
    );
    expect(closed).toContainEqual({ name: 'robots', content: 'noindex' });
    expect(closed).toContainEqual({ property: 'og:image', content: '/i.jpg' });
    expect(closed).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' });
  });

  it('shows the heading, the date, the links to the filters and the blocks', async () => {
    vi.mocked(getPostForViewer).mockResolvedValue(view({ canEdit: true }) as never);
    const data = await valueOf(postLoader(postArgs()));
    const Stub = createRoutesStub([
      { path: '/blog/:slug', Component: () => <BlogPost {...asProps<typeof BlogPost>(data)} /> },
    ]);
    render(<Stub initialEntries={['/blog/victoire-u13']} />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Victoire des U13' }),
    ).toBeInTheDocument();
    expect(screen.getByText('01/12/2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Communiqués' })).toHaveAttribute(
      'href',
      '/blog?categorie=communiques',
    );
    expect(screen.getByRole('link', { name: '#U13' })).toHaveAttribute(
      'href',
      '/blog?etiquette=u13',
    );
    expect(screen.getByText('beau')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Modifier cet article' })).toHaveAttribute(
      'href',
      '/admin/articles/p1',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a banner to an editor who reads a draft', async () => {
    vi.mocked(getPostForViewer).mockResolvedValue(
      view({
        unpublished: true,
        post: { ...view().post, publicationStatus: 'draft', publishedAt: null },
      }) as never,
    );
    const data = await valueOf(postLoader(postArgs()));
    const Stub = createRoutesStub([
      { path: '/blog/:slug', Component: () => <BlogPost {...asProps<typeof BlogPost>(data)} /> },
    ]);
    render(<Stub initialEntries={['/blog/victoire-u13']} />);

    expect(await screen.findByRole('status')).toHaveTextContent('Brouillon');
    expect(screen.getByRole('status')).toHaveTextContent(/pas visible du public/);
  });
});
