# Plan 029 — Layout blocks: preview and edit modes

Status: done

Source: in the layout editor every block shows its editor all the time, so a long page is a wall of forms and the person cannot see what the page will look like. Each block gets a **preview** mode (how a visitor sees it) and an **edit** mode, and the card is tidied up around it. Builds on plan [007](007-layouts-12-2026.md) (layouts) and plan [008](008-pages-12-2026.md) (page form and block types screen), and touches the page and post forms.

## Goal

1. Every block has a **preview mode** (the public rendering of the block) and an **edit mode** (today's editor). A button on the card switches between them, per block.
2. All blocks open in **preview** when the form loads. A block that was just added opens in **edit** (see "Open question").
3. The "Visible par" select becomes a **compact badge with a dropdown**, as in the Storybook "Role badges" stories (`RoleBadge compact`).
4. The save button of the page and post forms is a **floating button** at the bottom right of the content area (right of the admin menu, not the right edge of the window).
5. Each block type has an **icon**, shown in the card header before the title, in the "Ajouter un bloc" menu and in the "Types de blocs" screen.

## Out of scope

- A global "preview the whole page" switch (the mode is per block).
- Changing what the public site renders, or the save protocol, or the schema.
- Drag and drop behaviour (handle, keyboard move, shift animation): unchanged.
- The floating button for other forms (users, menus, redirects, plays…): only the two forms that embed the layout editor.

## Backlog items it touches

Read `documentation/backlog.md` before starting. Touched here:

- **The gallery editor shows stored images without their alternative text** (Layouts section). The gallery preview needs the alt text and the sizes of images not picked in this session, so section 2 has the loader return the image details with the layout (or a lookup by ids). If that resolves it, delete the item in the commit of section 2.
- **The excerpt placeholder follows the saved layout, not the one being edited** (posts) is _not_ resolved here, but a preview that reads the editor state makes the fix easier: leave it, and mention it in the PR.

## Global constraints

- Branch `fix/layout-ux` (already cut from a fresh `main`; the name does not follow `<type>/<plan-index>-<topic>`, which is kept as the user chose it). This plan file is committed first as `docs: add plan 029 — Layout blocks: preview and edit modes` (with its `index.md` entry), then one commit per section below.
- No schema change, no migration, no change in the save payload (`toSaveInput` is untouched: the mode is UI state and is never saved). `database-diagram.mermaid` is not touched.
- French-only user text written inline; code, identifiers and comments in English.
- Tests first, each section ends green. Run `pnpm lint` and prettier before each commit, and the suite before the PR.
- `page-form.tsx` and `post-form.tsx` are kept in line: the floating button and its test are changed in both.
- Hidden or not, a block keeps its data: switching mode never loses an edit, and the hidden input still posts every block.
- A block stays reachable by keyboard and screen reader in both modes: the mode button has a name (« Modifier le bloc » / « Aperçu du bloc ») and `aria-pressed` or an equivalent state.
- No change to `apps/pwa/app/features/plays/`, so `make plays-figures` is not required.

## Decisions

- **The mode is local UI state of the card**, not part of `editorReducer` (it is not saved, and not "dirty"). A set of block ids in edit mode lives in `LayoutEditor`, so that a new block can be opened in edit mode when it is added and the state survives a re-render. A reset to a new layout version closes all of them.
- **Preview needs data the editor does not hold.** `BlockUi.View` takes the data _resolved by the server_ (gallery: `images` with URLs and alt text; play: the play document), while the editor holds only ids (`imageIds`, `playId`). So `BlockUi` gains a `Preview` component that takes the editor data and shows the same thing as the public view: markdown and separator reuse `View` as is; gallery and play resolve what they lack on the client (images by id through the media route, as `GalleryEditor` already does for thumbnails; the play document through a read-only resource route that applies the same access rules as the public block). The exact route and the alt-text source are settled in section 2 before any code; the public `*View` components are reused, not copied, so the two renderings cannot drift.
- **An empty or unresolved block still shows something in preview** (« Bloc vide : passez en mode édition pour le remplir »), because the public views render nothing in that case and a card with no content cannot be found nor edited.
- **A locked block** (above the person's role) has no edit mode and no preview: it keeps today's placeholder.
- **Mode button.** An outline icon button in the card header, next to the delete button: pencil « Modifier le bloc » in preview, eye « Aperçu du bloc » in edit.
- **Visibility badge.** The `Select` is replaced by a `DropdownMenu` (`components/ui/dropdown-menu.tsx`) whose trigger is the compact `RoleBadge` of the block's `minRole` (icon only, `title` and screen-reader text = « Visible par : <role> »). The menu lists the roles of `selectableMinRoles` with their icon and label, and marks the current one. A `public` audience uses the same badge, never a text « Public » (see the list-screens rule in `CLAUDE.md`).
- **Floating save button.** Inside the form, a wrapper `sticky bottom-4 z-20 flex justify-end` around the existing `Button type="submit"`, so it follows the scroll inside the content area and stays at the right edge of the content column (the `max-w-[1200px]` container of `AdminLayout`), never under the admin menu and never at the far right of a wide window. It keeps the « Enregistrement… » state and `disabled={saving}`, gets a shadow so it reads as a layer, and leaves room at the end of the form (bottom padding) so it never hides the last block. Navigation guard and form behaviour are unchanged.
- **Block icons live in `blockUi`** (`icon: LucideIcon` next to `label`), because icons are a web concern and the core registry stays free of UI. Proposed: `markdown` → `Type`, `separator` → `Minus`, `gallery` → `Images`, `play` → `Workflow`/`Route` (to be checked against the plays screens so the same glyph is not reused for something else). A shared `BlockTypeIcon` / `BlockTypeLabel` component renders icon + label, so the three places cannot drift. A type missing from `blockUi` falls back to a neutral icon.

## Open question

- You asked that **all** blocks open in preview, and earlier chose "preview, except a new block". The plan assumes the second: a block that has just been added opens in **edit** mode (otherwise the person adds a block and sees an empty placeholder). Say if a new block should open in preview too.

## Sections

### 1. Block icons (`apps/pwa/app/features/layouts/`)

- [x] `block-ui.ts`: add `icon` to `BlockUi` and to the four types. Test (extend the existing registry test): every type of the core registry has a label and an icon.
- [x] `block-type-label.tsx`: icon + label, used by the three places below. Test: renders the label, hides the icon from screen readers.
- [x] Use it in the card header (`block-card.tsx`), in `add-block-menu.tsx` and in `block-types-screen.tsx` (the « Type de bloc » column and the select option text where an icon fits; a native `<option>` cannot hold an icon, so the select keeps the text). Update the existing tests that match these labels.
- [x] Storybook: a story listing the block types with their icons.

### 2. Preview and edit modes (`block-card.tsx`, `layout-editor.tsx`, `blocks/`)

- [x] Settle the data for the gallery and play previews (see Decisions), and write it down in `documentation/layouts.md`.
- [x] `block-ui.ts`: add `Preview` to `BlockUi`; markdown and separator reuse their `View`; gallery and play get a preview that resolves images and the play document.
- [x] A resource route for the play document (`/admin/systemes/apercu/:id`), with the same access rules as the public block and a test for a play the person may not see.
- [x] `LayoutEditor` holds the ids in edit mode; `add` opens the new block in edit mode; a layout reset closes them all. `BlockCard` gets `mode` and `onModeChange`.
- [x] `BlockCard`: the mode button, the preview or the editor under the header, the empty-block message, the locked block unchanged.
- [x] Tests first: all blocks open in preview; the button switches one block only; an edit made in edit mode shows in preview and survives a switch; the hidden input holds the same payload in both modes; a new block opens in edit mode; a locked block has no mode button; the mode is not part of the saved payload and does not mark the form dirty.
- [x] Storybook: the existing `LayoutEditor` stories now show every block in preview, and a block opens in its editor with the pencil button. No separate story per block type and mode was written.

### 3. Visibility badge (`block-card.tsx`)

- [x] Replace the select by the dropdown with the compact `RoleBadge` trigger. Keep « Visible par » as the accessible name.
- [x] Tests first: the trigger shows the current role; choosing another role dispatches `setMinRole`; only the roles of `selectableMinRoles` are offered; no text « Public ».
- [x] Update the end-to-end specs that use the select (`apps/pwa/e2e/`), and the Storybook story of the card.

### 4. Floating save button (`page-form.tsx`, `post-form.tsx`)

- [x] Wrap the submit button as described; add the bottom room.
- [x] Tests first, in both forms: the button is still named « Enregistrer », is disabled and reads « Enregistrement… » while saving, and sits in a sticky wrapper.
- [x] Check in the browser on a long page and on a wide window: the button follows the scroll, stays inside the content column, does not hide the last block, and is reachable by keyboard.

### 5. Documentation and wrap-up

- [x] `documentation/layouts.md`: the two modes, the `Preview` and `icon` members of `BlockUi` in "how to add a block type".
- [ ] `CLAUDE.md` UI section: one short rule for the floating save button of content forms. Not done: it needs the user's agreement.
- [x] Mark the plan `done` in this file and in `index.md`. No backlog item is resolved: the gallery preview uses the same `Image N` alternative text as the gallery editor, so that item stays open.
