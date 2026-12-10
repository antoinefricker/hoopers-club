// Domain types of the menus module.

/** The two fixed menus of the site: the header and the footer. */
export const MENU_KEYS = ['main', 'footer'] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

/** The built-in routes an item can point to. Plan 009 adds the blog feed. */
export const ROUTE_KEYS = ['login', 'account'] as const;
export type RouteKey = (typeof ROUTE_KEYS)[number];

/** Who a built-in route is meant for: a visitor, a signed-in person or everyone. */
export type RouteAudience = 'signed_out' | 'signed_in' | 'everyone';

/**
 * What an item points to. A `page` target with a null `pageId` is a page that was deleted: the
 * item keeps its type so it can be recognised as broken. `none` is a heading.
 */
export type MenuTarget =
  | { type: 'none' }
  | { type: 'page'; pageId: string | null }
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
