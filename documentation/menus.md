# Menus

Reference for the menus module: the two menus of the public site, who edits them, what an item can point to, who sees which item and what the public site draws. The domain code is in `packages/core/src/menus/`, the admin screen in `apps/pwa/app/features/menus/` and the public parts in `apps/pwa/app/features/menus/site-menu.tsx` and `apps/pwa/app/features/site/site-footer.tsx`.

## Data model

Tables `menus` and `menu_items` (`packages/db/src/schema/menus.ts`, migration `0011_menus.sql`).

- `menus` has exactly two rows, `main` and `footer`, **created by the migration** (not by the seed): a fresh install must work, and the seed only runs by hand. Both start empty. A menu has a `version` for optimistic concurrency, like pages.
- `menu_items` holds the items of both menus: `parent_id` (null at the root), `position`, `label`, and the target as `target_type` (`none`, `page`, `post`, `url` or `route`) with a nullable `page_id`, `post_id`, `url` and `route`. Check constraints make sure that a column is filled only for its own type.
- A page is stored by id, so renaming or moving it never breaks the link. When a page is deleted, `page_id` becomes null (`ON DELETE SET NULL`) and the item keeps its `page` type: that is how an item that points to a deleted page is recognised. Deleting a page is never blocked by a menu. A post works the same way (`post_id`, `ON DELETE SET NULL`, migration `0013_posts.sql`): an item whose post was deleted keeps the type `post`, and the editor flags it « Article supprimé ».
- Positions are not unique in the database; the rules in core check that siblings have distinct positions and that the tree is valid before a save.

## Rules

`packages/core/src/menus/rules.ts` holds the rules, as pure functions, so the module, the editor and the public site read the same ones.

- A menu has at most **two levels**: an item has no parent, or a parent that has none.
- A label is trimmed, its inner spaces collapsed, 1 to 60 characters (`MAX_LABEL_LENGTH`). A menu has at most 50 items (`MAX_ITEMS_PER_MENU`).
- An item has at most one target:
  - `none`: a heading. It only makes sense with children.
  - `page`: a page of the site.
  - `post`: a post, stored by id. It is visible when the post is publicly visible and the viewer has its rank (the same rule as the blog); its address is `/blog/:slug`. The editor offers the posts that items already use and the 50 most recent ones, and the post picker is not searchable yet (see the backlog).
  - `url`: `http` or `https` only, up to 2048 characters, checked with the standard `URL` parser. A `javascript:` or `data:` address is refused. It opens in a new tab with `rel="noopener noreferrer"`.
  - `route`: one of the built-in routes (`BUILT_IN_ROUTES`): `login` (`/auth/connexion`, shown to visitors who are not signed in), `account` (`/compte`, shown to signed-in people) and `blog` (`/blog`, shown to everyone). Each has a French label and an audience, kept in core.

## Who can change a menu

Only a **global** `manager` or `admin` (`canManageMenus`): a menu is global, so a manager or an admin limited to a scope cannot. `getMenuForEditing` and `saveMenu` load the actor and check this before anything else; the route only parses the form and calls them. Anyone can read a menu through `getMenuForViewer`, which filters it.

## Saving

The editor works on a local copy and sends the **whole tree** when the person clicks « Enregistrer » (`saveMenu(db, actorId, key, input)`), in one transaction: it locks the menu row, compares the `version`, validates the tree, checks that the pages and the posts exist, then creates, updates, moves and deletes the items and bumps the version. A tree that is refused changes nothing.

Errors (`MenuError`, `errors.ts`) have a stable code, which the route maps to a French message (`menu-errors.ts`): `forbidden`, `not_found`, `invalid_input`, `invalid_tree`, `unknown_page`, `unknown_post` and `version_conflict`. After a conflict the editor keeps what the person typed and says that the menu was changed by someone else; reloading shows the stored menu.

## Who sees which item

`getMenuForViewer(db, viewer, key)` returns the items a **visitor with that role could follow**, computed on every request:

- a page item shows when the page is public now (published, inside its dates) and the viewer has the role it needs. An editor who could open a draft by its address does not see it in the menu: the menu is the site as visitors get it;
- a URL item always shows;
- a route item shows to its audience;
- a heading shows only if at least one child shows;
- a parent with a target that does not show hides its children too.

## The editor

`/admin/menus` (« Menus » under « Contenus » in the navigation, for global managers and admins), with a choice of menu in the address (`?menu=principal` or `?menu=pied-de-page`).

- Items are the rows of a table (columns « Libellé », « Type de lien » and « Lien », and the actions), indented by level, moved like the pages of `/admin/pages`. Each item has a handle: dragging it up and down changes its place, and dragging it sideways (one level for each 24px) changes its level, within what fits (not deeper than one under the item above, not shallower than the item below, two levels at most once its children are counted, so an item that has children cannot become a child). The children follow their parent and are folded under it while it moves. With the keyboard, a click on the handle or the space bar takes the item, the arrows up and down pick its place, the arrows left and right pick its level, and the space bar drops it (Escape cancels); the level it would take is announced. A drop is only a change of the local copy: nothing is sent until « Enregistrer ». The projection of a drop and the drag and drop of the screen are shared with the page list (`apps/pwa/app/lib/tree-drop.ts` and `apps/pwa/app/components/sortable-tree/`); a drop becomes the `reposition` action of `tree-state.ts`.
- A row shows the title of the item, the type of its link with an icon (a folder for « Titre sans lien »; the type select of the edit mode shows the icon of each type, in the style of the ReUI `c-select-2` pattern) and what it points to. The pencil button, next to the delete button, turns the cells of the row into fields (the title of the column is the label of the field) and back (`aria-expanded`); only one row is in edit mode at a time (opening one closes the other), a new item is in edit mode at once so it can be filled in, and the problems of an item and the state of its page stay visible outside edit mode.
- A page item says what is wrong with its page with a badge: « Brouillon », « Retirée », « Programmée », « Expirée » or « Page supprimée ». A deleted page has to be chosen again, or the item removed, before the menu can be saved. The list of pages also flags the choices that are not public.
- A bad item is flagged and the form is not sent until it is fixed.
- Leaving with unsaved changes asks first (« Quitter sans enregistrer ? »); a save that worked starts the editor over from the stored menu.

## What the public site shows

`apps/pwa/app/routes/_public.tsx` reads the viewer and both menus in its loader, and draws:

- **The main menu** in the header, after the title (`SiteMenu`, `<nav aria-label="Navigation principale">`). A parent with children is a button with `aria-expanded` that opens its children (a disclosure, usable by keyboard and by touch, not a hover menu); a parent that has a target keeps its link next to its button. Escape closes what is open, and one sub-menu is open at a time. Below the medium width the whole menu is behind a « Menu » button. The sub-menus take the colours of the header.
- **The footer** under the page (`SiteFooter`, `<nav aria-label="Pied de page">`), on the colours of the header, with the children of a parent listed under it. A footer menu with no item draws no footer.
- External links open in a new tab and say so to screen readers; the item of the page being shown has `aria-current="page"`.

The admin, the sign-in pages and the error pages are outside the layout and have neither.

The menus are read on every request, and they depend on who looks (the « Mon compte » item for example). Nothing is cached today; see the backlog.

## Tests

- Rules: `packages/core/src/menus/rules.test.ts`; schemas: `schemas.test.ts`; the module with a database: `menus.server.test.ts`; the tables: `packages/db/src/schema/menus.test.ts`.
- The editor, its state and its errors: `apps/pwa/app/features/menus/*.test.ts(x)`; the route: `test/routes/admin.menus.test.ts`; the public parts: `site-menu.test.tsx`, `site-footer.test.tsx` and `test/routes/public-layout.test.tsx`.
- End to end: `e2e/menus.spec.ts`. The two menus are shared by the whole database, so the fixture `menus` starts each test from two empty menus and puts them back as it found them; `e2e/support/cms-menus.ts` fills a menu straight in the database.
