// Domain types of the posts module.
import type { Role } from '../access/types';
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
