import { formatParisDateTime } from '@hoopers-club/core/pages/dates';
import type { PostRecord, TaxonomyItem } from '@hoopers-club/core/posts/types';

import type { PickedImage } from '../layouts/image-picker';
import type { PostFormValues } from './post-form';

/**
 * The values of an empty form: a draft with no scope, to be published from now (a published post
 * needs a start date, so the form proposes the current time).
 */
export function emptyPostValues(now: Date, scopeIds: string[] = []): PostFormValues {
  return {
    title: '',
    slug: '',
    excerpt: '',
    publicationStatus: 'draft',
    publicationStartDate: formatParisDateTime(now),
    publicationEndDate: '',
    scopeIds,
    minRole: 'public',
    categoryIds: [],
    tagIds: [],
    seoTitle: '',
    seoDescription: '',
    seoImage: null,
    version: 1,
  };
}

/** The values of the form of a post that exists. */
export function postFormValues(
  post: PostRecord,
  categories: readonly TaxonomyItem[],
  tags: readonly TaxonomyItem[],
  seoImage: PickedImage | null,
): PostFormValues {
  return {
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt ?? '',
    publicationStatus: post.publicationStatus,
    publicationStartDate: formatParisDateTime(post.publicationStartDate),
    publicationEndDate: formatParisDateTime(post.publicationEndDate),
    scopeIds: post.scopeIds,
    minRole: post.minRole,
    categoryIds: categories.map((item) => item.id),
    tagIds: tags.map((item) => item.id),
    seoTitle: post.seoTitle ?? '',
    seoDescription: post.seoDescription ?? '',
    seoImage,
    version: post.version,
  };
}
