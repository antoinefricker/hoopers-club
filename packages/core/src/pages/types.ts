// Domain types of the pages module.
import type { Role } from '../access/types';
import type { ViewBlock } from '../layouts/types';

export const PUBLICATION_STATUSES = ['draft', 'published', 'withdrawn'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

/**
 * How a page gets its scopes: from its parent (`inherit`), or from its own list (`own`), which
 * replaces the parent's. An own list with no scope means no scope.
 */
export const PAGE_SCOPE_MODES = ['inherit', 'own'] as const;
export type PageScopeMode = (typeof PAGE_SCOPE_MODES)[number];

/** A scope choice for a page: `scopeIds` is empty when the mode is `inherit`. */
export type PageScopeChoice = { mode: PageScopeMode; scopeIds: string[] };

/** What the rules need to know about a page, as stored. */
export type PageNode = {
  id: string;
  parentId: string | null;
  slug: string;
  path: string;
  scopeMode: PageScopeMode;
  /** The page's own scopes, used when the mode is `own`. */
  scopeIds: string[];
  /** Null means the page inherits the role of its parent. */
  minRole: Role | null;
  publicationStatus: PublicationStatus;
  publicationStartDate: Date | null;
  publicationEndDate: Date | null;
  createdBy: string | null;
};

/**
 * The effective scopes of a page, none when it has no scope (then only global assignments count).
 * They decide which of the actor's roles apply to the page.
 */
export type PageSubject = { scopeIds: string[] };

/** What a page's ancestors and itself add up to. */
export type EffectivePage = { scopeIds: string[]; minRole: Role };

/** A page as stored, with everything the screens and the public view need. */
export type PageRecord = PageNode & {
  layoutId: string;
  position: number;
  title: string;
  seoTitle: string | null;
  seoDescription: string | null;
  seoImageId: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

/** One line of the page list in the administration. */
export type PageTreeItem = {
  id: string;
  title: string;
  path: string;
  /** The parent page, none for a root page: the list uses it to drop a page under another one. */
  parentId: string | null;
  /** 1 for a root page. */
  depth: number;
  publicationStatus: PublicationStatus;
  publicationStartDate: Date | null;
  publicationEndDate: Date | null;
  /** The page's own scope setting, to tell inherited values from chosen ones. */
  scopeMode: PageScopeMode;
  minRole: Role | null;
  effective: EffectivePage;
  hasChildren: boolean;
  canPublish: boolean;
  canDelete: boolean;
};

/** A page the actor may choose as the parent of another. */
export type ParentOption = {
  id: string;
  title: string;
  path: string;
  /** 1 for a root page. */
  depth: number;
  /** The scopes a child inheriting from it would get. */
  scopeIds: string[];
  /** The role a child inheriting from it would get. */
  minRole: Role;
};

/** What the page form needs. */
export type EditablePage = {
  page: PageRecord;
  /** The scopes and role the page gets after inheritance, with its own settings applied. */
  effective: EffectivePage;
  /** The scopes and role the page would inherit from its parent (the root default if none). */
  inherited: EffectivePage;
  depth: number;
  hasChildren: boolean;
  canPublish: boolean;
  canDelete: boolean;
  parentOptions: ParentOption[];
  /** Whether the actor may make this page a root page. */
  canBeRoot: boolean;
};

/** What the SEO tags of a public page need. */
export type SeoData = {
  title: string;
  description: string | null;
  /** The 1600 pixel variant of a public SEO image. */
  imageUrl: string | null;
};

/** The part of a page that the public view shows. */
export type PublicPage = {
  id: string;
  title: string;
  path: string;
  publicationStatus: PublicationStatus;
};

/** The answer to a request on a path, as the public route needs it. */
export type PageView =
  | {
      kind: 'page';
      page: PublicPage;
      blocks: ViewBlock[];
      seo: SeoData;
      /** The viewer sees a page that is not public because they can edit it. */
      unpublished: boolean;
      /** Whether the viewer may edit it, for an "edit" link. */
      canEdit: boolean;
      /** Unpublished, or above `public`: the response must not be cached and is not indexed. */
      restricted: boolean;
    }
  | { kind: 'redirect'; to: string }
  /** A visitor asks for a page that needs an account. */
  | { kind: 'login_required' }
  /** A signed-in viewer whose rank is too low. */
  | { kind: 'forbidden' }
  | { kind: 'not_found' };
