import { siteTitleOf } from '~/features/pages/seo';
import { BlogFeed } from '~/features/posts/blog-feed';
import { blogMeta } from '~/features/posts/post-seo';
import { readPublicFeed } from '~/features/posts/public-post.server';

import type { Route } from './+types/_public.blog._index';

export async function loader({ request }: Route.LoaderArgs) {
  return readPublicFeed(request);
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return loaderHeaders;
}

export function meta({ loaderData: feed, matches }: Route.MetaArgs) {
  const filters = [feed?.category?.label, feed?.tag?.label].filter((name): name is string =>
    Boolean(name),
  );
  return blogMeta(filters, siteTitleOf(matches));
}

export default function Blog({ loaderData }: Route.ComponentProps) {
  return <BlogFeed feed={loaderData} />;
}
