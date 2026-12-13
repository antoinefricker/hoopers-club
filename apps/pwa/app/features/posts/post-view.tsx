import type { ViewBlock } from '@hoopers-club/core/layouts/types';
import type { PublicPost } from '@hoopers-club/core/posts/types';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { formatDate } from '~/lib/format-date';

import { LayoutView } from '../layouts/layout-view';
import { blogUrl } from './blog-feed';

type PostViewProps = {
  post: PublicPost;
  blocks: ViewBlock[];
  /** The viewer sees a post that is not public because they can edit it. */
  unpublished: boolean;
  canEdit: boolean;
};

/** The public view of a post: its title, date, categories and tags, then its blocks. */
export function PostView({ post, blocks, unpublished, canEdit }: PostViewProps): ReactElement {
  return (
    <main className="container mx-auto grid max-w-4xl gap-6 p-4 pt-8">
      {unpublished && (
        <Alert role="status">
          <AlertTitle>{post.publicationStatus === 'draft' ? 'Brouillon' : 'Non publié'}</AlertTitle>
          <AlertDescription>
            Cet article n’est pas visible du public : seules les personnes qui peuvent le modifier
            le voient.
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-2">
        <Link to="/blog" className="text-sm text-muted-foreground hover:underline">
          ← Retour au blog
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-bold">{post.title}</h1>
          {canEdit && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/admin/articles/${post.id}`}>Modifier cet article</Link>
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {post.publishedAt && (
            <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
          )}
          {post.categories.length > 0 && (
            <>
              {post.publishedAt && ' · '}
              {post.categories.map((category, index) => (
                <span key={category.id}>
                  {index > 0 && ', '}
                  <Link to={blogUrl({ categorie: category.slug })} className="hover:underline">
                    {category.label}
                  </Link>
                </span>
              ))}
            </>
          )}
        </p>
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
      <LayoutView blocks={blocks} />
    </main>
  );
}
