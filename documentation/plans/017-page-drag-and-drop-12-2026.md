# Plan 017 — Page tree drag and drop

Status: done

Source: the request to manage the hierarchy and the position of the pages by drag and drop in the administration. Plan 008 ([008-pages-12-2026.md](008-pages-12-2026.md)) gave the page list two ways to change the tree: the up and down buttons (`movePage`, among siblings only) and the parent field of the page form (`updatePage`, which appends the page last under its new parent). This plan adds a third way, on the list itself, that does both in one gesture.

## Goal

On `/admin/pages`, a person who can edit a page drags it by a handle and drops it:

- **between two siblings**: the page changes position,
- **under another page**, or one level in or out (horizontal drag): the page changes parent, and lands at the position where it was dropped.

The rules are the ones of plan 008, unchanged: nobody can move a page where they could not move it with the form. The drag and drop is a faster way in, not a new permission.

## Out of scope

- Collapsing and expanding a subtree in the list.
- Moving several pages at once.
- Moving the home page, or placing a page before it. The home page stays first and fixed.
- Changing the maximum depth (3 levels), the slug rules or the redirect rules.
- A schema change: `parent_id` and `position` already exist.
- Replacing `movePage` and the up and down buttons (see the decisions).

## Global constraints

Every section below carries these requirements.

- Routes stay thin: the action parses the form, calls `repositionPage` in `packages/core` and returns the result. No tree logic in `apps/pwa`, except what the screen needs to **preview** a drop (which parent, which position), which the server checks again.
- `repositionPage` never touches `Request` or `Response` and takes the same lock as the other writes to the tree (`lockPageTree`), so two people dragging at once end in a consistent tree.
- Every rule is enforced in `core`; the screen only avoids offering a drop that is certain to be refused.
- User-facing text is French. Dates use `fr-FR`.
- Documentation, code comments and commit messages are in English.
- Each top-level section below is one commit, on a branch `feat/017-page-drag-and-drop` cut from `main`. The plan file is committed first as `docs: add plan 017 — Page tree drag and drop`.

## Decisions taken in this plan

- **One mutation for both gestures.** `repositionPage(db, actor, pageId, { parentId, afterId })` places a page under `parentId` (`null` for a root page), right after the sibling `afterId` (`null` for first). It covers a pure reorder (same parent) and a move (new parent), so the screen sends one request whatever the drop.
- **The position is an anchor, not an index.** The list only shows the pages the person can edit, so an index in the visible list is not an index among all siblings. `afterId` is the visible sibling the page lands after; hidden siblings keep their order. An anchor that is not a child of `parentId` is refused as `invalid_position`.
- **A move reuses the rules and the path rewrite of `updatePage`.** The rewrite of the paths of the page and its descendants, the redirects left from the old paths and the redirects removed from the new ones are extracted from `updatePage` into a helper used by both (first section, no change of behavior). The rules are the same calls: `canMovePage`, the effective-audience check (`canChangeMinRole`), the depth check (`checkPlacement`, with the height of the moved subtree) and `slug_taken` when a sibling under the new parent already has the slug.
- **A move bumps the version of the moved page**, as `updatePage` does, so that an edit form opened before the move gets a `conflict` instead of saving an outdated path. A pure reorder does not, as `movePage` does not.
- **A drop that changes the parent asks for confirmation.** A dialog shows the old and the new address, says that the old address redirects (unless the page is a draft) and, when the page inherits them, that the scope and the audience change, with the same wording as the page form. A pure reorder applies at once. This is the one place where the screen goes beyond a faster form, because a drag is easy to do by mistake and a move rewrites public addresses.
- **The up and down buttons stay.** They are the keyboard and touch-free way to reorder, as in the menu editor, which keeps its buttons next to the drag handle. The drag handle also has the keyboard sensor of `@dnd-kit` (vertical only). Changing the parent without a pointer stays possible through the parent field of the page form.
- **Dragging projects a depth from the horizontal offset**, as in the "sortable tree" example of `@dnd-kit`: the descendants of the dragged page follow it (hidden while dragging), the depth is clamped between what the next row allows and one level under the previous row, and by the 3 levels limit minus the height of the dragged subtree. The home page is not draggable and no drop is offered above it.
- **`PageTreeItem` gets `parentId`**, so the screen can turn a projected position into `parentId` and `afterId` without recomputing the tree.
- **The screen updates at once and reverts on refusal.** The list is reordered from the pending form data while the action runs, and shows the usual alert with the French message of the refusal when the server says no.

## 1. Share the path rewrite

Commit: `refactor: share the path rewrite of a page move`

- In `packages/core/src/pages/mutations.server.ts`, extract from `updatePage` the part that builds the renames of the page and its descendants, refuses a taken path, updates the paths and handles the redirects, into one function used by `updatePage`.
- No change of behavior: the existing `pages.server.test.ts` passes untouched.

Done when the pages tests pass unchanged and `updatePage` no longer holds the rewrite itself.

## 2. `repositionPage`

Commit: `feat: add repositionPage`

- `repositionPage(db, actor, pageId, input)` in `mutations.server.ts`, with its input schema in `schemas.ts` (`parentId` and `afterId`, each a UUID or `null`).
- In one transaction, under the tree lock: load the page and the target parent; refuse the home page (`home_page`), a missing parent or a parent inside the subtree (`invalid_parent`), an anchor that is not a child of the parent (`invalid_position`, a new error code), and more than 3 levels (`max_depth`).
- A change of parent needs the edit right on the page and on the new parent (`canMovePage`), passes the effective-audience check, refuses `slug_taken`, then uses the helper of section 1, appends the redirects, and bumps the version of the page. A change of position only needs the edit right on the page.
- Siblings are renumbered from the new order, as `movePage` does, with the home page left out.
- It returns `{ moved: boolean, pathChanged: boolean }`: nothing to do when the page is already there.

Done when it is covered by the tests of section 3.

## 3. Tests of `repositionPage`

Commit: `test: cover repositionPage`

In `packages/core/src/pages/pages.server.test.ts`:

- reorder under the same parent: first, middle and last, and no change when already there;
- move to another parent: the paths of the page and its descendants, the redirects from the old paths, no redirect for a draft, the redirect that a new path replaces, the version bump;
- refusals: the home page, a parent inside the subtree, a fourth level (counting the moved subtree), a slug already used under the new parent, an anchor from another parent, an actor without the edit right on the new parent, a move that would open a page above the actor's rank;
- hidden siblings: a page the actor cannot edit keeps its place when another page is dropped after its neighbour;
- two moves at once end in a tree with distinct positions and consistent paths.

Done when these pass, and fail when the rules are removed one by one from `repositionPage`.

## 4. Route: loader and action

Commit: `feat: add the reposition intent to the pages route`

- `listPageTree` returns `parentId` on each `PageTreeItem` (`packages/core/src/pages/types.ts`, `queries.server.ts`).
- `apps/pwa/app/routes/admin.pages._index.tsx` handles a `reposition` intent (`id`, `parentId`, `afterId`, empty string for `null`) next to `move` and `delete`.
- `page-errors.ts` gets the French message of `invalid_position` ("La liste a changé : rechargez la page et recommencez."), and the other messages (`slug_taken`, `max_depth`, `forbidden`…) are checked to read well for a move.

Done when the route and `page-errors` tests cover the intent and the new message.

## 5. The tree view

Commit: `feat: reorder and nest pages by drag and drop`

- `PagesScreen` wraps the table body in the `@dnd-kit` contexts already used by the menu editor (`PointerSensor` with a small activation distance on the handle only, `KeyboardSensor`), with the announcements in French.
- A handle button on each row (`GripVertical`, label « Déplacer la page … »). The home page row has none.
- A pure helper, `projectDrop(items, activeId, overId, offsetX)`, turns the drag into `{ parentId, afterId, depth }` or `null` when the drop is not allowed (above the home page, too deep, inside the subtree). It is a plain function so it is tested without a browser.
- While dragging, the dragged page's descendants are hidden and an indicator line, indented to the projected depth, shows where the page will land.
- A drop with the same parent submits `reposition` at once. A drop with another parent opens the confirmation dialog of the decisions; "Annuler" drops nothing.
- The list follows the pending submission, and returns to the loader's order if the action refuses.

Done when the tests of section 6 pass and the page works with the mouse in the browser.

## 6. Screen tests

Commit: `test: cover the page tree drag and drop`

- `projectDrop`: every case above, with the depth limit counting the subtree.
- `pages-screen.test.tsx`: the same approach as `menu-editor.test.tsx` (the keyboard sensor stands for the pointer): a keyboard drag submits `reposition` with the right `parentId` and `afterId`; a drop under another parent asks for confirmation and submits only after "Confirmer"; a refusal shows the alert and keeps the loader's order; the home page has no handle; the up and down buttons still work.

Done when they pass.

## 7. End to end

Commit: `test: move pages by drag and drop end to end`

- One spec in `apps/pwa/e2e/pages.spec.ts`, on pages it creates itself (the `runId` convention): drag a page above its sibling, then under another page and confirm, and check the new order after a reload, the new address of the page, and that the old address redirects to it.
- Mouse drags are timing-sensitive in Playwright: the spec moves the mouse in steps and waits for the indicator before releasing, and does not rely on fixed delays.

Done when the spec passes three runs in a row, locally and in CI.

## 8. Documentation, roadmap and backlog

Commit: `docs: document the page tree drag and drop`

- `documentation/pages.md`: `repositionPage` next to `movePage`, the `invalid_position` error, the drag and drop on the `/admin/pages` row of the routes table, and the confirmation on a change of parent.
- `documentation/roadmap.md`: add 017 to the table and a scope entry. `documentation/plans/index.md`: the list. Set this plan to `Status: done` when everything is merged.
- Backlog: read it first and name the items touched. At the time of writing none of the open items concerns the page tree, so none is expected to be.
- No schema change, so `documentation/database-diagram.mermaid` stays as it is.

## Changes from the plan

- The French message of `invalid_position` was added with `repositionPage` (section 2), not with the route (section 4): the table of messages is typed on the error codes, so the app would not compile without it.
- Section 4 had no route test in the first version: the route tests of the app live in `apps/pwa/test/routes`, and were only found afterwards. The `reposition` intent is covered there (a drop, blank fields, refusals and the reload message).
- The mouse drag is covered end to end, and the keyboard drag by the screen tests with boxes given to the rows (jsdom has no layout). A sideways drag is only covered through `projectDrop`.
- The up and down buttons, kept by the decisions above, were removed afterwards at the request of the team: the drag has a keyboard mode and the parent stays editable in the page form. `movePage`, its `move` intent and the `canMoveUp` and `canMoveDown` flags of the list went with them.
