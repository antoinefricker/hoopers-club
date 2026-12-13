import type { FeedPost, PublicFeed } from '@hoopers-club/core/posts/types';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Pagination } from '~/components/pagination';
import { formatDate } from '~/lib/format-date';
import { cn } from '~/lib/utils';

type Filters = { categorie?: string; etiquette?: string };

/** The address of a page of the feed. The filters and the page live in the address. */
export function blogUrl(filters: Filters, page = 1): string {
  const params = new URLSearchParams();
  if (filters.categorie) params.set('categorie', filters.categorie);
  if (filters.etiquette) params.set('etiquette', filters.etiquette);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/blog?${search}` : '/blog';
}

/** The public blog: a filter bar, the post cards and the pages. */
export function BlogFeed({ feed }: { feed: PublicFeed }): ReactElement {
  const current: Filters = { categorie: feed.category?.slug, etiquette: feed.tag?.slug };

  return (
    <main className="container mx-auto grid max-w-4xl gap-6 p-4 pt-8">
      <h1 className="text-3xl font-bold">Blog</h1>

      {(feed.categoryChoices.length > 0 || feed.tagChoices.length > 0) && (
        <nav aria-label="Filtrer les articles" className="grid gap-3">
          <FilterGroup
            label="Catégories"
            choices={feed.categoryChoices}
            selected={feed.category?.slug}
            hrefFor={(slug) => blogUrl({ ...current, categorie: slug })}
            allHref={blogUrl({ ...current, categorie: undefined })}
          />
          <FilterGroup
            label="Étiquettes"
            choices={feed.tagChoices}
            selected={feed.tag?.slug}
            hrefFor={(slug) => blogUrl({ ...current, etiquette: slug })}
            allHref={blogUrl({ ...current, etiquette: undefined })}
          />
        </nav>
      )}

      {feed.posts.length === 0 ? (
        <p>
          {feed.category || feed.tag
            ? 'Aucun article ne correspond à ce filtre.'
            : 'Aucun article pour le moment.'}
        </p>
      ) : (
        <ul className="grid gap-6">
          {feed.posts.map((post) => (
            <li key={post.id}>
              <PostCard post={post} />
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={feed.page}
        pageSize={feed.pageSize}
        total={feed.total}
        itemsLabel="Articles"
        hrefFor={(target) => blogUrl(current, target)}
      />
    </main>
  );
}

function FilterGroup({
  label,
  choices,
  selected,
  hrefFor,
  allHref,
}: {
  label: string;
  choices: { slug: string; label: string }[];
  selected: string | undefined;
  hrefFor: (slug: string) => string;
  allHref: string;
}) {
  if (choices.length === 0) return null;
  const pill = 'rounded-full border px-3 py-1 text-sm hover:bg-muted';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">{label}</span>
      <Link
        to={allHref}
        aria-current={selected === undefined ? 'true' : undefined}
        className={cn(pill, selected === undefined && 'bg-primary text-primary-foreground')}
      >
        Toutes
      </Link>
      {choices.map((choice) => (
        <Link
          key={choice.slug}
          to={hrefFor(choice.slug)}
          aria-current={selected === choice.slug ? 'true' : undefined}
          className={cn(pill, selected === choice.slug && 'bg-primary text-primary-foreground')}
        >
          {choice.label}
        </Link>
      ))}
    </div>
  );
}

function PostCard({ post }: { post: FeedPost }) {
  return (
    <article className="grid gap-3 sm:grid-cols-[200px_1fr]">
      {post.imageUrl && (
        <Link to={`/blog/${post.slug}`} tabIndex={-1} aria-hidden="true">
          <img
            src={post.imageUrl}
            alt=""
            loading="lazy"
            className="aspect-video w-full rounded-lg object-cover"
          />
        </Link>
      )}
      <div className={cn('grid content-start gap-2', !post.imageUrl && 'sm:col-span-2')}>
        <h2 className="text-xl font-semibold">
          <Link to={`/blog/${post.slug}`} className="underline-offset-4 hover:underline">
            {post.title}
          </Link>
        </h2>
        <p className="text-sm text-muted-foreground">
          <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
          {post.categories.length > 0 && <> · {post.categories.map((c) => c.label).join(', ')}</>}
        </p>
        {post.summary && <p>{post.summary}</p>}
        {post.tags.length > 0 && (
          <ul
            aria-label="Étiquettes"
            className="flex flex-wrap gap-2 text-sm text-muted-foreground"
          >
            {post.tags.map((tag) => (
              <li key={tag.id}>
                <Link to={blogUrl({ etiquette: tag.slug })} className="hover:underline">
                  #{tag.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
