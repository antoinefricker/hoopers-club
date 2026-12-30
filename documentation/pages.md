# Pages

Reference for the pages module: a tree of pages with a stored path, scope and role inheritance, publication dates, redirects and SEO fields. The domain code is in `packages/core/src/pages/`, the screens in `apps/pwa/app/features/pages/`. The layout of a page (its blocks) is described in [layouts.md](layouts.md), and the images it can use in [media-routes.md](media-routes.md).

## Data model

Tables `pages` and `redirects` (`packages/db/src/schema/pages.ts`, migration `0007_pages.sql`).

| Column                                           | Meaning                                                                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `id`, `layout_id`                                | Every page owns a layout of content type `page` (`restrict`: delete the page first, then its layout).                |
| `parent_id`, `slug`, `path`, `position`          | The tree. `path` is stored and unique: the parent's path plus the slug (the slug alone at the root, empty for home). |
| `title`                                          | At most 120 characters.                                                                                              |
| `publication_status`                             | `draft`, `published` or `withdrawn`.                                                                                 |
| `publication_start_date`, `publication_end_date` | Optional, `timestamptz`. The end must be after the start.                                                            |
| `scope_mode`                                     | `inherit` or `own`. The own scopes are the rows of `page_scopes` (none with `own` means no scope).                   |
| `min_role`                                       | Nullable: null inherits the role of the parent.                                                                      |
| `seo_title`, `seo_description`, `seo_image_id`   | At most 70 and 200 characters (60 and 160 recommended); the image must be public.                                    |
| `version`                                        | Optimistic concurrency, beside the layout version.                                                                   |

`redirects(from_path unique, page_id)` points an old path to a page, not to a path, so renaming twice never builds a chain.

## Tree, path and slug

- A root page is level 1, so `club/teams/u13` is the deepest path (`MAX_PAGE_DEPTH = 3`).
- A slug is 1 to 60 lowercase letters, digits and single hyphens, unique among siblings (`validateSlug`).
- The top-level slugs `blog`, `admin`, `auth`, `api`, `sitemap.xml`, `rss.xml`, `healthz`, `compte` and `medias` are reserved (`RESERVED_SLUGS`). `compte` and `medias` are existing routes that the first kickoff list missed. A test (`test/routes/reserved-slugs.test.ts`) checks that every top-level route file is reserved and that every reserved name is a route or a known future one.
- The **home page** is the page whose path is empty. There is at most one, it has no parent and no children, its slug is empty, and only a global `manager` or `admin` creates it. While none exists, `/` shows the placeholder, so a fresh install works with no seed.
- Siblings are ordered by `position`. `repositionPage` drops a page at a place chosen on the list (see below). A new page goes last.
- A **move or a rename** rewrites the page and all its descendants in one transaction. One advisory transaction lock serialises every write to the tree.

## Effective scope and role

They are computed, not stored (`resolveEffective(chain)`, the chain going from the page up to its root):

- the scopes are those of the first page whose `scope_mode` is not `inherit` (its own list replaces the parent's; an empty list means no scope); at the root `inherit` means no scope;
- the minimum role is the first non-null `min_role`; at the root it is `public`.

Storing them would force a rewrite of every descendant on each change.

## Publication

`isPubliclyVisible(page, now)`: the status is `published` and now is at or after the start date and before the end date. An expired page keeps its status and is hidden. The list screen shows the derived states "Programmée" (start ahead) and "Expirée" (end passed) beside "Brouillon", "Publiée" and "Retirée" (`features/pages/publication.ts`).

Dates are typed in Europe/Paris time in `datetime-local` fields and stored in UTC (`dates.ts`: `parseParisDateTime`, `formatParisDateTime`).

## Redirects

- A rename or a move of a page that is **not a draft** records a redirect from every old path of the page and its descendants. A draft was never public (the database does not remember if a draft was published before, so "not a draft" stands for "was public"), and the home page has no path to leave.
- A page that takes a path removes the redirect that used it: the page wins.
- Deleting a page deletes its redirects; the old links answer `404`.
- A global admin manages redirects in **Contenus › Redirections** (`/admin/redirections`, plan 021): list with search and pagination, create, edit (old address and target page) and delete. The module is `packages/core/src/redirects/`. The old address is stored like a page path (no slash at either end, lowercase, slug segments, 3 levels at most, first segment not reserved). It cannot be the path of a page (the page wins) nor of another redirect, and the target is a page that is not a draft. A redirect whose page is later set back to draft stays in the list, flagged, and must get a new target when saved again.
- A redirect is followed only when the target page would be readable, or would ask the visitor to sign in. Otherwise the old path answers `404`, so a redirect never shows that a hidden page exists.

## Rights

| Action                          | Who                                                                                                                                                                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create a page                   | `editor` on the effective scope of the parent; a first-level page needs a global role.                                                                                                                                                                    |
| Edit a page and its layout      | `editor` on the effective scope of the page.                                                                                                                                                                                                              |
| Change the status and the dates | `manager` on the page. Others see the fields disabled.                                                                                                                                                                                                    |
| Delete a page                   | `manager` on the page, or an `editor` for their own draft. A page with children is refused.                                                                                                                                                               |
| Change the scope                | `manager` on the page, adding or removing only scopes they hold as a manager (the others stay). `inherit` and an empty list need a global `manager`, since they can widen the audience.                                                                   |
| Set `minRole`                   | Up to the person's own role on the page, so nobody locks themselves out. The restriction in force must not be above that role either: nobody opens up a page restricted above their rank. A move changes the inherited role, so it follows the same rule. |
| Move a page                     | The edit right on the page and on the new parent, by the form or by dragging it in the list. The form and the list warn when the inherited scope changes.                                                                                                 |
| Create or delete the home page  | Create: a global `manager`. Delete: a global `admin`.                                                                                                                                                                                                     |

The rules are pure functions in `rules.ts` (`canCreatePage`, `canEditPage`, `canPublish`, `canDeletePage`, `canDeleteDraft`, `canChangeScope`, `canSetMinRole`, `canChangeMinRole`, `canMovePage`, `scopeChangesOnMove`, `canHaveChild`); mutations enforce them again, and screens only offer what they allow. A refusal is `PageError('forbidden', reason)` with the reason `insufficient_role`, `out_of_scope`, `above_own_rank`, `max_depth`, `home_page` or `not_own_draft`.

## Core API

Every function takes the database (or a transaction) first and the actor second.

Queries (`queries.server.ts`):

- `listPageTree(db, actor)`: the pages the actor can edit, in tree order, with `depth`, the effective values and the flags the list needs (`canPublish`, `canDelete`, `hasChildren`).
- `getPageForEditing(db, actor, pageId)`: the page, its effective and inherited values, `version`, and `parentOptions` (pages the actor may choose as a parent, never the page or its descendants, deep enough to keep the subtree within 3 levels). Null for an unknown id; `PageError('forbidden')` when the actor cannot edit it.
- `listParentOptions(db, actor, editingId?)`: the same options for a new page.
- `findPageByPath(db, path)`: the page with its ancestors, or `{ kind: 'redirect', to }`, or null. It takes no access decision.
- `getPageForViewer(db, storage, viewer, path, now)`: the public read, see below.

Mutations (`mutations.server.ts`):

- `createPage(db, actor, input, layoutInput?)` creates the page and its layout, last among its siblings, in one transaction, and saves the blocks of `layoutInput` in it.
- `updatePage(db, actor, pageId, input, layoutInput?)` saves the page and its layout in one transaction. `expectedVersion` (page) and the layout's `expectedVersion` must be the ones that were loaded: otherwise `conflict` and nothing changes. The layout is checked against the scope the page had when it was loaded.
- `repositionPage(db, actor, pageId, { parentId, afterId })` drops a page under `parentId` (none for a root page), right after the sibling `afterId` (none to put it first), and renumbers the siblings. The anchor is a sibling and not an index, because the list only shows the pages a person can edit: the pages they cannot see keep their order. Under the same parent it is a reorder, which needs the edit right on the page. Under a new parent it is a move, with the rules of the page form: the edit right on the new parent, the depth limit counting the moved subtree, a slug free under the new parent and an audience the person may set. It rewrites the paths of the page and its descendants, leaves redirects from the old ones, and bumps the version of the page, so a form opened before the move gets a `conflict`. It returns `{ moved, pathChanged }`, and `moved` is false when the page is already there. The home page is refused (`home_page`).
- `deletePage`: see above.

Input is read by `parsePageForm(formData)` (`schemas.ts`): it returns `{ input, layout }`, where `layout` comes from the `layout` field of the editor. Anything that does not match is `PageError('invalid_input')`.

### Errors

`PageError(code, reason?)`. The web app maps the code to a French sentence (`page-errors.ts`) and a status.

| Code                        | Status | Meaning                                                                   |
| --------------------------- | ------ | ------------------------------------------------------------------------- |
| `not_found`                 | `404`  | The page does not exist.                                                  |
| `forbidden`                 | `403`  | A rule refused; `reason` says which.                                      |
| `conflict`                  | `409`  | Someone saved the page since it was loaded.                               |
| `slug_taken`                | `422`  | The path is used by another page.                                         |
| `invalid_slug`              | `422`  | The slug does not match the format.                                       |
| `reserved_slug`             | `422`  | A top-level slug that belongs to the application.                         |
| `max_depth`                 | `422`  | The page (with its subtree) would be deeper than 3 levels.                |
| `has_children`              | `422`  | The page still has children.                                              |
| `home_page`                 | `422`  | The home page cannot have a parent or children, and its slug stays empty. |
| `invalid_publication_dates` | `422`  | The end date is not after the start date.                                 |
| `seo_image_not_public`      | `422`  | The SEO image does not exist or is not public.                            |
| `invalid_parent`            | `422`  | The parent does not exist, is the page or one of its descendants.         |
| `invalid_position`          | `422`  | The page a page is dropped after is not a child of the chosen parent.     |
| `invalid_input`             | `422`  | A field does not match its schema.                                        |

A `LayoutError` raised while saving the layout is answered with the same statuses, and the `layoutError` of the answer reaches the editor, which shows it above the blocks.

## Public answers

`getPageForViewer` normalises the path (any spelling, no trailing slash) and answers with a `kind`:

| Kind             | The route answers                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `page`           | `200`, with the title, the blocks the viewer's role allows and the SEO data.                         |
| `redirect`       | `301` to the current path of the page.                                                               |
| `login_required` | `302` to `/auth/connexion?redirectTo=…`, for a visitor on a page that needs an account.              |
| `forbidden`      | `403`, shown as "Accès refusé" by the root error page, for a signed-in person whose rank is too low. |
| `not_found`      | `404` (on `/`, the placeholder when no home page exists).                                            |

A page that is not publicly visible is `not_found` for everyone except a person who can edit it: they see it on its public path with a "Brouillon" or "Non publiée" banner, so no preview route is needed. A restricted or unpublished page (`restricted: true`) is answered with `Cache-Control: private, no-store` and `<meta name="robots" content="noindex">`. Published pages for everyone are not cached by the app.

The routes are `_public._index.tsx` (the home page) and `_public.$.tsx` (the other pages). Flat-route files for the reserved slugs win over the splat. Both call `readPublicPage` (`features/pages/public-page.server.ts`).

## SEO

`SeoData = { title, description, imageUrl }`: the SEO title, else the title; the SEO description or null; the 1600 variant of the SEO image when it is public. `pageMeta` (`features/pages/seo.ts`) turns it into the tags: the title followed by ` – HoopersClub`, `description`, `og:title`, `og:site_name`, `og:description`, `og:image`, `twitter:card` (`summary_large_image` with an image, `summary` without), and `noindex` when restricted.

The SEO image must be a public image. The media module protects it: `updateImage` refuses to restrict an image that a page uses (`used_by_page`) and `deleteImage` refuses to delete it (`in_use`).

## Administration

| Route                   | Screen                                                                      |
| ----------------------- | --------------------------------------------------------------------------- |
| `/admin/pages`          | The tree with state, scope, audience, drag and drop, edit, view and delete. |
| `/admin/pages/nouvelle` | The form for a new page.                                                    |
| `/admin/pages/:id`      | The form of a page that exists.                                             |
| `/admin/types-de-blocs` | The block type rules, for `admin` (see [layouts.md](layouts.md)).           |

### Drag and drop in the list

Each row has a handle (off for the home page). A page is dragged up and down to change its place, and sideways to change its level: one level for each 24px, within what fits (not deeper than one under the row above, not shallower than the row below, at most 3 levels once what is under the page is counted, never above the home page). The pages under the dragged one follow it. The drop becomes `{ parentId, afterId }` (`projectDrop` in `apps/pwa/app/lib/tree-drop.ts`, shared with the menu editor, and bound to the page tree in `features/pages/page-drop.ts`) and goes to the `reposition` intent of the route, which calls `repositionPage`.

A drop under the same parent is sent at once. A drop under another parent asks first: the dialog gives the old and the new address, says that the old ones redirect (unless the page is a draft) and, for a page that inherits them, that the scope or the audience changes. While the move is saved the list already shows it; a refusal brings back the order of the server with the message. The drag has a keyboard mode: space picks the page up, the arrows up and down change its place, the arrows left and right change its level (one indent each, at most two either way, within the same limits as the pointer), and space drops it. A screen reader hears the level the page would take. The parent can also be changed in the page form.

The page form owns the layout editor: one **Enregistrer** button posts the page fields and the `layout` field together, so a conflict or a refusal on either leaves everything unchanged. Leaving the form with unsaved changes asks first. The form is rendered with `key={version}`: a new version starts it over from what was saved.

For a new page, the editor offers the block types of a default scope (none for someone with a global role, the scope of their first parent otherwise), since the parent is chosen in the same form. The edit form uses the real scope.

## For the posts module

Posts reuse `isPubliclyVisible`, `validateSlug` and the `publication_status` values, and the block types screen lists the `post` content type. The public post route follows the same mapping of answers as `readPublicPage`. The reference is [posts.md](posts.md).
