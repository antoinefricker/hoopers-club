# Plan 028 — Collapsible administration menu

Status: planned

Source: the administration menu always takes 296px of the screen, which is a lot for the edit screens (the plays editor, the page layout editor). The person wants to fold it to a thin icon rail and still read the labels when they need them. Builds on plan [003](003-access-module-11-2026.md) (admin shell).

> The "main menu" is the side navigation of the administration (`AdminLayout`). The public site header is a different thing (plans 010 and 015) and is not touched.

## Goal

1. The menu can be **collapsed** on desktop: only the icons stay, in a rail of 3rem.
2. A collapsed menu **half-opens on demand** to show the labels of its items: when the pointer rests on the rail, or when the keyboard focus enters it. It opens **over** the content, which does not move, and folds back when the pointer or the focus leaves.
3. The person **expands** the menu again for good with a toggle button, or with the `Ctrl/Cmd + B` shortcut that the shared sidebar already handles.
4. The choice (expanded or collapsed) is **remembered** between visits and applied on the first render, without a flash of the other state.
5. On small screens nothing changes: the menu stays a drawer opened by the header button.

## Out of scope

- Resizing the menu by dragging its edge, and a "peek only, never expand" setting.
- Nested items, a different order of items, or a different grouping (`navigation.ts` is not touched).
- The public site navigation and the drawer on small screens.
- Remembering the choice per account on the server: it is a per-browser cookie.

## Backlog items it touches

Read `documentation/backlog.md` before starting. No open item concerns the administration menu, so nothing is deleted or reworded. One thing found while reading the code is **resolved here, not added**: `SidebarProvider` writes the `sidebar_state` cookie on every toggle but nothing reads it, so the state is lost on reload (section 1).

## Global constraints

- Branch `feat/collapse-menu` (already cut from `main`; the name does not follow `<type>/<plan-index>-<topic>`, which is kept as the user chose it). This plan file is committed first as `docs: add plan 028 — Collapsible administration menu` (with its `index.md` entry), then one commit per section below.
- No schema change, no migration, no change in `packages/core`. `database-diagram.mermaid` is not touched.
- French-only user text written inline; code, identifiers and comments in English.
- Tests first, each section ends green. Run `pnpm lint` and prettier before each commit, and the suite before the PR (record the passing total and the tests added in the summary).
- The existing end-to-end specs find the menu by role and name (`getByRole('list', { name: 'Administration' })`, links by label). The labels must therefore stay in the **accessible tree** when the menu is collapsed (clipped, not `display: none`), so a screen reader still hears them and these specs keep working.
- No change to `apps/pwa/app/features/plays/`, so `make plays-figures` is not required.

## Decisions

- **Use the shared sidebar's own mode.** `components/ui/sidebar.tsx` already supports `collapsible="icon"` (3rem rail, labels clipped, section titles hidden, tooltip support) and a provider that toggles, exposes `Ctrl/Cmd + B` and writes a cookie. `AdminLayout` today uses the default `offcanvas` mode, which hides the menu completely, and its toggle button is shown on small screens only. The plan switches `AdminLayout` to `collapsible="icon"` rather than writing a second collapsing mechanism.
- **The peek is a third visual state, not a third value of `state`.** `state` stays `'expanded' | 'collapsed'` (it is what the cookie stores). A separate `peek` boolean lives in the provider and is true only while `state === 'collapsed'`. While peeking, the sidebar renders with its expanded styles; `data-state` stays `collapsed`.
- **The content does not move.** The sidebar is `position: fixed` and a "gap" element reserves its width in the layout. The gap's width is today driven by `data-collapsible`, which the peek would clear. Key the gap on `data-state` instead (`group-data-[state=collapsed]:w-(--sidebar-width-icon)`), so the gap stays 3rem while the fixed container grows to the full width over the content. The container gets a higher `z-index` than the content and a shadow while peeking, so it reads as a layer.
- **Opening and closing.** Pointer enter on the sidebar container opens the peek after 150ms (so a pointer crossing the rail does not flash it); leave closes it after 250ms (so leaving by a pixel does not drop it); a new enter cancels a pending close. `focusin` inside opens at once, `focusout` to outside closes. `Escape` closes it. Pointer events of type `touch` are ignored (a tap on a touch tablet would open then close at once): on touch the toggle button is the way to expand.
- **Toggle button.** An outline icon button at the **left** of the sidebar header, before the « HoopersClub » title, visible on desktop (`hidden md:inline-flex`), with a chevron that points left when expanded and right when collapsed. `aria-label` and `title` « Réduire le menu » / « Déployer le menu », `aria-expanded` set. It sits at the same place in the rail and when the rail half-opens: a button that moved when the peek opens (the first design stacked it under a short « H » mark, then put it at the right of the title) slips from under the pointer, and the click is lost. The mobile header trigger (« Ouvrir ou fermer le menu ») stays as it is. In the rail the title is clipped, not removed, so the link keeps its name and shows with the peek; there is no « H » mark.
- **Nothing moves when the peek opens.** The rows under the header keep the same vertical position and the same icon column in the rail and in the peek (same heights for the header, the section titles and the items), so an icon aimed at stays under the pointer. An end-to-end test compares the positions.
- **The focus opens the peek only from the keyboard.** The handler checks `:focus-visible`: a tap or a click on a button gives it the focus too, and opening then would move the layout between the press and the release.
- **Collapsed content.** Each item keeps its icon centred and its label clipped. The section titles (« Contenu », « Système »…) become a short horizontal rule in the rail so the groups stay visible, and show their text again while peeking. The footer's user name is hidden in the rail and shown while peeking. Because the labels are clipped and not hidden, no tooltip is added: the peek is the way to read them.
- **Active item.** The active item keeps its `text-brand` icon and background in every state, so the person knows where they are even with labels folded.
- **Remembered choice.** The cookie `sidebar_state` already exists (`true` = expanded, one week). Two changes: its lifetime goes to one year, and the admin layout route loader reads it from the `Cookie` request header and returns `sidebarOpen` (default `true` when absent or invalid), which `AdminLayout` passes as `defaultOpen`. Reading it on the server means the first render is already right, so there is no flash and no hydration mismatch. A pure helper `parseSidebarCookie(header)` does the parsing, so it is tested without a request.
- **Transition.** Width animates over the existing 200ms linear transition; honour `prefers-reduced-motion` (no transition). The peek must not animate the gap, only the container.
- **Mobile.** Unchanged: below `md` the sidebar is a `Sheet`, the peek and the toggle are not rendered, and the cookie is ignored there.

## Sections

### 1. Remembered state (`apps/pwa/app/features/admin/`, `apps/pwa/app/routes/admin.tsx`)

- [x] `components/ui/sidebar-state.ts` (in `ui/` so that the component does not import from a feature): `SIDEBAR_COOKIE_NAME` shared with the sidebar, and `parseSidebarCookie(header: string | null): boolean`.
- [x] Tests first: absent cookie and an invalid value mean `true`; `sidebar_state=false` means `false`; the cookie among others in the same header; the last value wins when repeated.
- [x] `routes/admin.tsx`: the loader returns `sidebarOpen` from the request header; the route passes it to `AdminLayout`.
- [x] `ui/sidebar.tsx`: cookie lifetime to one year.

### 2. Peek behaviour (`apps/pwa/app/components/ui/sidebar.tsx`)

- [x] `SidebarProvider`: `peek` state and `setPeek`, exposed by `useSidebar()`; forced to `false` when the sidebar is expanded or on mobile.
- [x] `Sidebar` (desktop branch): pointer and focus handlers as decided, with the two delays in constants and cleared on unmount; `Escape` closes; touch pointers ignored.
- [x] Styles: while peeking, `data-collapsible` is cleared on the group so the expanded styles apply, the gap keys on `data-state`, the container gets the shadow and `z-index`.
- [x] Tests (fake timers): hover opens after 150ms and not before; leaving closes after 250ms; re-entering before that keeps it open; focus opens at once and blur outside closes; `Escape` closes; a touch pointer does not open; the peek is never on when expanded; toggling while peeking collapses or expands without a stuck peek.

### 3. Collapsed layout (`apps/pwa/app/features/admin/admin-layout.tsx`)

- [x] `AdminLayout`: `collapsible="icon"`, `defaultOpen` prop, the toggle button at the left of the header, before the title, which is clipped in the rail.
- [x] The section titles and the user name: rule only in the rail, text while peeking (adapt `SECTION_TITLE_CLASS`).
- [x] Tests first in `admin-layout.test.tsx`: the toggle collapses and expands and flips its label and `aria-expanded`; a collapsed menu keeps every link reachable by its accessible name; hovering the collapsed menu shows the labels and leaving hides them; the active item stays marked while collapsed; `defaultOpen={false}` renders collapsed on the first render; the toggle is the only new button (the mobile trigger keeps its own label).

### 4. End-to-end

- [x] `e2e/access.spec.ts` or a new `e2e/admin-menu.spec.ts`: collapse, check that the page content does not move when the menu peeks (bounding box of `main` before and after the hover), reload and see the menu still collapsed, expand it again, and reach a page from the collapsed menu by its link name.
- [x] Check at 768px (just above `md`) and on a touch emulation that the rail and the toggle work.

### 5. Documentation

- [ ] `documentation/kickoff.md`, « Admin » paragraph (line about the navigation): say that the navigation folds to an icon rail that half-opens on hover or focus, and that the choice is a cookie read by the layout loader.
- [ ] `documentation/plans/index.md`: set the status to « Done » in the last commit.
- [ ] Keyboard and accessibility note in the PR: the `Ctrl/Cmd + B` shortcut, labels kept in the accessible tree, `aria-expanded` on the toggle.

## Risks

- **Hover on the edge of the rail.** A pointer that grazes the rail on its way to the content would open the peek; the 150ms delay is the guard. If it still feels twitchy in use, raise it before adding any other rule.
- **Focus order.** The peek opens on `focusin`, so tabbing through a collapsed menu opens it for the whole walk; it closes when focus leaves to the content. This is wanted (a keyboard user reads the labels), but check that it does not cover a focused field of the page.
- **Shortcut clash.** `Ctrl/Cmd + B` is « bold » in some editors. The layout editor and text fields must not lose it: check that the existing handler already ignores events from editable elements, and add that guard in the provider if it does not.
