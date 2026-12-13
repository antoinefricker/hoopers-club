// Domain types of the posts module.
import type { Role } from '../access/types';
import type { ViewBlock } from '../layouts/types';
import type { PublicationStatus } from '../pages/types';

/** What the rules need to know about a post, as stored. */
export type PostNode = {
  id: string;
  slug: string;
  /** Null: the post has no scope, so only global assignments count. */
  scopeId: string | null;
  minRole: Role;
  publicationStatus: PublicationStatus;
  publicationStartDate: Date | null;
  publicationEndDate: Date | null;
  createdBy: string | null;
};

/** The scope a rule is about: the post's own, or none. It decides which roles of the actor apply. */
export type PostSubject = { scopeId: string | null };

/** What decides who may view a post. */
export type PostAudience = { scopeId: string | null; minRole: Role };

/** A post as stored, with everything the screens and the public view need. */
export type PostRecord = PostNode & {
  layoutId: string;
  title: string;
  excerpt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  seoImageId: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * What a viewer holds, ready to be turned into a query on `scope_id` and `min_role`: their role
 * everywhere (`public` for a visitor, at least `viewer` for an account) and, for each scope where
 * they hold more than that, their effective role on it.
 */
export type ViewerReach = {
  globalRole: Role;
  scopes: readonly { scopeId: string; role: Role }[];
};

/** A block of a layout, as far as the excerpt is concerned. */
export type ExcerptBlock = {
  type: string;
  position: number;
  minRole: Role;
  data: unknown;
};

/** A category or a tag. */
export type TaxonomyKind = 'category' | 'tag';

/** A category or a tag as the screens list it. */
export type TaxonomyItem = { id: string; slug: string; label: string };

/** A category or a tag with the number of posts that carry it, for the administration. */
export type TaxonomyEntry = TaxonomyItem & { postCount: number };

export type TaxonomyPage = {
  items: TaxonomyEntry[];
  total: number;
  page: number;
  pageSize: number;
};

/** One line of the post list in the administration. */
export type PostListItem = {
  id: string;
  title: string;
  slug: string;
  publicationStatus: PublicationStatus;
  publicationStartDate: Date | null;
  publicationEndDate: Date | null;
  scopeId: string | null;
  /** The label of the scope, null when the post has none. */
  scopeLabel: string | null;
  minRole: Role;
  categories: TaxonomyItem[];
  tags: TaxonomyItem[];
  canPublish: boolean;
  canDelete: boolean;
};

export type PostsPage = {
  posts: PostListItem[];
  total: number;
  page: number;
  pageSize: number;
};

/** A scope the actor may choose for a post. */
export type ScopeOption = { id: string; label: string };

/** What the post form needs. */
export type EditablePost = {
  post: PostRecord;
  /** The categories and tags the post carries now. */
  categories: TaxonomyItem[];
  tags: TaxonomyItem[];
  /** Everything that can be chosen. */
  categoryOptions: TaxonomyItem[];
  tagOptions: TaxonomyItem[];
  /** The scopes the actor may create or edit under, and whether "no scope" is one of them. */
  scopeOptions: ScopeOption[];
  canBeUnscoped: boolean;
  canPublish: boolean;
  canDelete: boolean;
  /** Changing the scope needs `manager`. */
  canChangeScope: boolean;
};

/** What the new post form needs: the same choices, with no post yet. */
export type NewPostChoices = Pick<
  EditablePost,
  'categoryOptions' | 'tagOptions' | 'scopeOptions' | 'canBeUnscoped' | 'canPublish'
>;

/** A post in the public feed. */
export type FeedPost = {
  id: string;
  slug: string;
  title: string;
  /** The publication date: the start date of the publication. */
  publishedAt: Date;
  /** The excerpt, else a preview of the first public text of the layout. */
  summary: string | null;
  /** The 800 pixel variant of a public SEO image. */
  imageUrl: string | null;
  imageAlt: string | null;
  categories: TaxonomyItem[];
  tags: TaxonomyItem[];
};

/** The answer to a request on the feed. */
export type PublicFeed = {
  posts: FeedPost[];
  total: number;
  /** The page shown, bounded to the pages that exist. */
  page: number;
  pageSize: number;
  /** The filters in use. */
  category: TaxonomyItem | null;
  tag: TaxonomyItem | null;
  /** A filter names a category or a tag that does not exist: the screen answers `404`. */
  filterUnknown: boolean;
  /** What the filter bar offers: the ones that have a post the viewer may see. */
  categoryChoices: TaxonomyItem[];
  tagChoices: TaxonomyItem[];
};

/** What the SEO tags of a public post need. */
export type PostSeo = {
  title: string;
  description: string | null;
  /** The 1600 pixel variant of a public SEO image. */
  imageUrl: string | null;
};

/** The part of a post that the public view shows. */
export type PublicPost = {
  id: string;
  slug: string;
  title: string;
  publicationStatus: PublicationStatus;
  publishedAt: Date | null;
  categories: TaxonomyItem[];
  tags: TaxonomyItem[];
};

/** The answer to a request on a post, as the public route needs it. */
export type PostView =
  | {
      kind: 'post';
      post: PublicPost;
      blocks: ViewBlock[];
      seo: PostSeo;
      /** The viewer sees a post that is not public because they can edit it. */
      unpublished: boolean;
      /** Whether the viewer may edit it, for an "edit" link. */
      canEdit: boolean;
      /** Unpublished, or above `public`: the response must not be cached and is not indexed. */
      restricted: boolean;
    }
  /** A visitor asks for a post that needs an account. */
  | { kind: 'login_required' }
  /** A signed-in viewer whose rank is too low. */
  | { kind: 'forbidden' }
  | { kind: 'not_found' };

/** A post of the RSS feed. */
export type RssPost = {
  slug: string;
  title: string;
  summary: string | null;
  publishedAt: Date;
  categories: TaxonomyItem[];
  tags: TaxonomyItem[];
};

/** What the sitemap lists: public content only. */
export type SitemapEntries = {
  pages: { path: string; updatedAt: Date }[];
  posts: { slug: string; updatedAt: Date }[];
};
