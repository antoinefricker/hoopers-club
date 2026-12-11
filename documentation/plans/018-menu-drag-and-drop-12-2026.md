# Plan 018 — Menu item drag and drop

Status: done

Source: the request to give the items of a menu the drag and drop of the page list, and to share the code between the two. Plan 017 ([017-page-drag-and-drop-12-2026.md](017-page-drag-and-drop-12-2026.md)) gave `/admin/pages` a handle that moves a page between rows and, with a sideways drag, between levels. Plan 010 ([010-menus-12-2026.md](010-menus-12-2026.md)) gave `/admin/menus` a different gesture: the handle only reorders among siblings, and four buttons per item (up, down, indent, outdent) change the level.

## Goal

On `/admin/menus`, a person drags a menu item by its handle exactly as they drag a page on `/admin/pages`:

- **up or down**: the item changes position, and what is under it follows,
- **sideways**: the item becomes the child of the item above, or goes back to the root, and it can cross from one group to another in the same drag,
- with the keyboard, the arrows up and down pick the row and the arrows left and right pick the level.

The rules are the ones of plan 010, unchanged: two levels, an item with children cannot become a child, 50 items at most. Nothing is sent to the server by a drop: the editor still works on a local copy that « Enregistrer » sends whole.

The pure part of the page drop (which level a drop gives, where the item lands) and the React part (sensors, drag state, handle, announcements) are written once and used by both screens. The page list keeps its own behavior.

## Out of scope

- Any change to what the page list does: same projection, same confirmation, same saving. Its tests pass untouched.
- A change to `packages/core` or to the schema: `saveMenu` already takes the whole tree.
- Collapsing a subtree, or moving several items at once.
- Dragging between the main menu and the footer.
- Moving other lists to the shared drag and drop (the block editor of a layout stays as it is).

## Global constraints

Every section below carries these requirements.

- The pure logic has no React and no dependency on a feature: it is typed on `{ id, parentId, depth }` and takes the maximum depth and the pinned row as parameters. The page list passes 3 levels and the home page, the menus pass `MAX_MENU_DEPTH` and no pinned row.
- Nothing from `packages/core` changes. The rules the editor applies come from `packages/core/src/menus/rules.ts`, as today.
- The drag handle, the sensors, the click-outside drop, the keyboard shift and the live region are written once. A fix to one of them is a fix to both screens.
- User-facing text is French. The shared parts take their wording as parameters: the page list says « page », « prise » and « déposée », the menu editor says « élément », « pris » and « déposé ».
- Documentation, code comments and commit messages are in English.
- Each top-level section below is one commit. The plan file is committed first as `docs: add plan 018 — Menu item drag and drop`. The work is done on `menu-improvements`, cut from `main` at the request of the team, in place of `feat/018-menu-drag-and-drop`.

## Decisions taken in this plan

- **One generic projection for both trees.** `projectDrop`, `applyPlacement`, `currentPlacement` and `descendantIds` move from `features/pages/page-drop.ts` to a shared module and take `{ maxDepth, isPinned }`. The depth rule is already general (not deeper than one under the row above, not shallower than the row below, within `maxDepth` once the height of the dragged subtree is counted), so « an item with children cannot become a child » comes out of it with `maxDepth = 2`, with no menu-specific code. `moveEffects` is about page addresses and stays in `page-drop.ts`.
- **Menu items get a derived `depth`, not a stored one.** The state keeps `parentId` as it does today, and a small function gives the flat list a `depth` of 1 or 2 for the projection. The save format does not change.
- **A drop is one reducer action.** `reposition { id, parentId, afterId }` replaces `move`, `moveOver`, `indent` and `outdent`. It refuses what the rules refuse (a parent that is not a root item, a parent that is the item itself or a child of it, an anchor that is not a child of the parent, a child that would get a parent), as `repositionPage` does on the server.
- **The up, down, indent and outdent buttons are removed**, as the page list removed its own (see the last section of plan 017): the drag has a keyboard mode with the level, so the buttons repeat it. `canMove`, `canIndent` and `canOutdent` go with them. If the team wants to keep them, the reducer actions stay and this decision is the only thing to change.
- **The list is flat and indented**, like the page rows, instead of nested `<ol>`s: a drag across groups and the projected level need one list. The nesting stays readable by screen readers through the path in the label of each row (« Élément 2.1 : … »), as it is today.
- **No confirmation.** The page list asks before a move that changes an address. A menu move changes nothing public until the save, and a mistake is undone by leaving without saving, which the editor already guards.
- **The sensors are those of the page list**: a pointer drag starts after 4px, the keyboard works with the space bar and the arrows, and a click outside the handle drops the item taken with the keyboard.

## 1. Extract the tree drop logic

Commit: `refactor: extract the tree drop logic of the page list`

- New `apps/pwa/app/lib/tree-drop.ts` (next to the other plain helpers of the app) with `Placement`, `Projection`, `descendantIds`, `currentPlacement`, `projectDrop` and `applyPlacement`, typed on `{ id: string; parentId: string | null; depth: number }` and taking an options object `{ maxDepth: number; isPinned?(item): boolean }` for the one thing that differs: the home page, which is never dragged, never an anchor and never has a row above it.
- `features/pages/page-drop.ts` keeps `moveEffects`, and exports the page flavor of the functions (3 levels, the home page pinned) so that `pages-screen.tsx` changes as little as possible in this commit.

Done when the pages tests (`page-drop.test.ts`, `pages-screen.test.tsx`) pass unchanged.

## 2. Tests of the tree drop logic

Commit: `test: cover the tree drop logic with two depth limits`

- Move the cases of `page-drop.test.ts` that are about the projection to `lib/tree-drop.test.ts`, run for both `maxDepth` values where they apply; `page-drop.test.ts` keeps the home page cases and `moveEffects`.
- New cases for `maxDepth = 2`: an item with children cannot go under another item, a child cannot go under another child (a third level), a drop on the first row of the next group, and a drop at the end of a group that outdents the item.

Done when both limits are covered by the same cases and the page list tests are untouched.

## 3. Share the drag and drop of the screen

Commit: `refactor: share the drag and drop of the page list`

- New `apps/pwa/app/components/sortable-tree/` with:
  - `useTreeDrag(items, options)`: the drag state (`activeId`, `overId`, `offsetX`, keyboard `shift`), the two sensors, the click-outside drop, the hidden rows under the dragged one and the projection. It takes `onDrop(id, target)` and leaves to the screen what a drop does.
  - `SortableTree`: the `DndContext` and `SortableContext` of the rows, the sr-only live region that tells the level, and the announcements, with the wording given as a `labels` prop.
  - `useTreeRow(id, { disabled })` and `TreeDragHandle`: the `useSortable` binding (sideways transform removed, accent edge while dragged) and the handle button with its click-to-grab behavior.
- `pages-screen.tsx` uses them in place of its own copy: it keeps the table, the columns, the confirmation dialog, `moveEffects`, the pending state from `useNavigation` and the saving projection.
- `INDENT_PX` is exported once and used by both the hook and the indent of the rows.

Done when `pages-screen.tsx` holds no sensor, no drag state and no announcement of its own, and its tests and `e2e/pages.spec.ts` pass unchanged.

## 4. Menu tree state

Commit: `feat: reposition menu items in the tree state`

- In `tree-state.ts`, add `depthOf` (items as a flat list with a `depth`) and the `reposition` action, built on `applyPlacement`. Remove `move`, `moveOver`, `indent`, `outdent`, `canMove`, `canIndent`, `canOutdent` and the group helpers they used.
- `toSaveInput` and `problemsOf` are unchanged.

## 5. Tests of the menu tree state

Commit: `test: cover repositioning menu items`

- In `tree-state.test.ts`, replace the cases of the removed actions with `reposition` cases: reorder in a group, move to another group, indent under the item above, outdent to the root, an item with children refused as a child, a parent that is not a root item refused, an anchor that is not a sibling refused, `dirty` set only when something moved.

## 6. Menu editor view

Commit: `feat: drag menu items like pages`

- `menu-editor.tsx` draws one flat `<ol>`, each row indented by its depth, with `useTreeRow`, `TreeDragHandle` and `SortableTree`. A drop dispatches `reposition`. The rows under a dragged item fold into it and show « (+ n) ».
- Remove the four move buttons. Keep « Supprimer » and the fields.
- Keep the labels the screen and the tests rely on (`Libellé de l’élément 2.1`, `Élément 2.1 : …`, the handle label); the group list label « Sous-éléments de l’élément 1 » goes with the nested lists.

## 7. Screen and end to end tests

Commit: `test: cover the menu drag and drop`

- `menu-editor.test.tsx`: the keyboard drag with the arrows up, down, left and right (boxes given to the rows, jsdom has no layout), the folded count, the removed buttons, a drop that makes the menu dirty.
- `e2e/menus.spec.ts`: replace the reorder test with a drag that reorders and one that changes the level. The pointer helper of `e2e/support/cms-pages.ts` (`dragPage`, which waits for the accent edge before it moves) is generalized into `e2e/support/drag.ts` and used by `dragItem` too.

## 8. Documentation, roadmap and backlog

Commit: `docs: document the menu item drag and drop`

- `documentation/menus.md`: the « The editor » section describes the drag and drop with the level and the keyboard mode, and no longer mentions the buttons.
- `documentation/roadmap.md`: add 018 to the table and a scope entry. `documentation/plans/index.md`: the list. Set this plan to `Status: done` when everything is merged.
- Backlog: read it first and name the items touched. At the time of writing, the only open item of the menus section is the cache of the menu tree on public requests, which this plan does not touch, and none of the others concerns the page tree or the menu editor.
- No schema change, so `documentation/database-diagram.mermaid` stays as it is.

## Changes from the plan

- The shared files are `lib/tree-drop.ts`, `components/sortable-tree/use-tree-drag.ts`, `sortable-tree.tsx` and `tree-row.tsx` (the handle and `useTreeRow`). `INDENT_PX` lives in `use-tree-drag.ts`, and `PAGE_TREE` and `MENU_TREE` (the depth and the pinned row of each tree) in `page-drop.ts` and `tree-state.ts`.
- The tests of the projection were moved to `lib/tree-drop.test.ts`, run for both depth limits; `page-drop.test.ts` only keeps what the page tree adds (3 levels, the home page) and `moveEffects`.
- The level of a menu item is drawn with a padding on its row, not a margin: a margin moves the box of the item while it is dragged, and the drag and drop library compensates by moving the pointer offset back, which made a sideways drag oscillate and drop at the wrong level.
- The library swallows the first click for a few milliseconds after a drop. The end to end helper `dragByHandle` (`e2e/support/drag.ts`, which `dragPage` and `dragItem` now use) waits 100ms after letting go, so that a test that clicks right after a drag is not ignored. The 100ms is the only fixed delay of the helper.
- The first end to end test of the menus, which built a child with the indent button, now builds it with a sideways drag.
