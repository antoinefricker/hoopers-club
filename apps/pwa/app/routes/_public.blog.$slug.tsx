import { data } from 'react-router';

import { PRIVATE_HEADERS } from '~/features/pages/public-page.server';
import { siteTitleOf } from '~/features/pages/seo';
import { postMeta } from '~/features/posts/post-seo';
import { PostView } from '~/features/posts/post-view';
import { readPublicPost } from '~/features/posts/public-post.server';

import type { Route } from './+types/_public.blog.$slug';

export async function loader({ request, params }: Route.LoaderArgs) {
  const result = await readPublicPost(request, params.slug);
  // Nothing but a public post for everyone may be kept by a cache.
  return data(result, { headers: result.restricted ? PRIVATE_HEADERS : {} });
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ loaderData: post, matches }: Route.MetaArgs) {
  const siteTitle = siteTitleOf(matches);
  return post
    ? postMeta(
        { seo: post.seo, restricted: post.restricted, publishedAt: post.post.publishedAt },
        siteTitle,
      )
    : [{ title: `Article introuvable – ${siteTitle}` }];
}

export default function BlogPost({ loaderData }: Route.ComponentProps) {
  return (
    <PostView
      post={loaderData.post}
      blocks={loaderData.blocks}
      unpublished={loaderData.unpublished}
      canEdit={loaderData.canEdit}
    />
  );
}
