// Domain types of the menus module.
import type { Role } from '../access/types';

/** The two fixed menus of the site: the header and the footer. */
export const MENU_KEYS = ['main', 'footer'] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

/** The built-in routes an item can point to. */
export const ROUTE_KEYS = ['login', 'account', 'blog'] as const;
export type RouteKey = (typeof ROUTE_KEYS)[number];

/** Who a built-in route is meant for: a visitor, a signed-in person or everyone. */
export type RouteAudience = 'signed_out' | 'signed_in' | 'everyone';

/**
 * What an item points to. A `page` target with a null `pageId` is a page that was deleted: the
 * item keeps its type so it can be recognised as broken; so does a `post` target with a null
 * `postId`. `none` is a heading.
 */
export type MenuTarget =
  | { type: 'none' }
  | { type: 'page'; pageId: string | null }
  | { type: 'post'; postId: string | null }
  | { type: 'url'; url: string }
  | { type: 'route'; route: RouteKey };

/** One item of a menu, as stored. A root item has no parent, a child has a root item as parent. */
export type MenuItemNode = {
  id: string;
  parentId: string | null;
  /** The place among the siblings, from 0. */
  position: number;
  label: string;
  target: MenuTarget;
};

/** An item with its children, in display order. */
export type MenuTreeNode = { item: MenuItemNode; children: MenuTreeNode[] };

/**
 * What the editor says about the page of an item: its publication (a draft, a withdrawn page, one
 * that starts later or ended), `ok` when it is public, or `deleted` when the page is gone.
 */
export type PageState = 'ok' | 'draft' | 'withdrawn' | 'scheduled' | 'expired' | 'deleted';

/** An item of the editor: the stored item, plus what the editor shows about its page or post. */
export type EditorMenuItem = MenuItemNode & {
  /** Set for a page or a post item, null for the other types. */
  state: PageState | null;
  /** The post an item points to, or null when it has none (another type, or a deleted post). */
  post: { title: string; slug: string; minRole: Role } | null;
  /** The page an item points to, or null when it has none (another type, or a deleted page). */
  page: { title: string; path: string; minRole: Role } | null;
};

/** A page that an item can point to, in tree order. */
export type PageChoice = {
  id: string;
  title: string;
  path: string;
  depth: number;
  minRole: Role;
  /** Whether the page is public now, so the editor can flag a choice that is not. */
  state: PageState;
};

/** A post that an item can point to. */
export type PostChoice = {
  id: string;
  title: string;
  slug: string;
  minRole: Role;
  /** Whether the post is public now, so the editor can flag a choice that is not. */
  state: PageState;
};

/** A menu as the editor reads it. `items` is flat, in tree order: a parent, then its children. */
export type MenuForEditing = {
  key: MenuKey;
  version: number;
  items: EditorMenuItem[];
  pages: PageChoice[];
  /** The posts the items point to, and the most recent ones. */
  posts: PostChoice[];
};

/** An item of the public menu: what the site needs to draw and follow it. */
export type PublicMenuItem = {
  id: string;
  label: string;
  /** Where it goes, or null for a heading. A page is `/path`, the home page `/`. */
  href: string | null;
  /** An address outside the site: it opens in a new tab. */
  external: boolean;
  children: PublicMenuItem[];
};
