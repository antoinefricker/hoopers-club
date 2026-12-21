# Plan 024 — Plays: administration (library and editor)

Status: in progress

Source: the request to bring the play editor and the play library of [`antoinefricker/phoopers`](https://github.com/antoinefricker/phoopers) into HoopersClub. This is the second of three plans: [023](023-plays-engine-and-data-12-2026.md) built the engine and the data, 025 adds the public layout block, the demo seed and the documentation.

## Goal

An editor opens **Systèmes de jeu** in the administration, finds the plays they may edit in a library list, creates one, draws it in the timeline editor (players, ball, keyframes, steps, screens, branches), plays it back on the court, saves it with its scope, audience and status, duplicates it and deletes it. Everything is in French and built with the project's own components.

## Out of scope

- The public layout block and the public page of a play (plan 025), the demo seed, `documentation/plays.md`.
- The 3D view, accounts and profiles, the localStorage draft and its « resume » dialog, any language switch.
- Printing or exporting a play as an image.

## Backlog items it touches

Read in `documentation/backlog.md` before starting: no open item concerns plays. The rule that the page and post forms stay in line applies to the new form, which uses the same tabbed `Callout` and publication panel. Nothing is deleted from the backlog.

## Global constraints

- Branch `feat/024-plays-administration`. It is cut from `feat/023-plays-data-and-engine` and not from `main`, because it needs the domain module of plan 023, which is not merged yet. The plan file is committed first as `docs: add plan 024 — Plays: administration`, then one commit per top-level section.
- The UI rules of `CLAUDE.md` apply: list rules (180px audience and scope columns, hidden actions header, `SearchInput`, `Pagination`), `BackButton`, `DeleteItemButton`, the delete confirmation modal in the light destructive variant, `HelpDialog`, toasts through `useActionToast` and `useFlashToast`, the French-only text written inline, `fr-FR` dates in `DD/MM/YYYY`.
- Loaders and actions stay thin and call `@hoopers-club/core/plays/*`. Nothing from `apps/pwa` goes into `packages/core`.
- No Mantine, no `react-i18next`, no TanStack Query and no new state library. Components that Mantine gave and the project lacks are added to `app/components/ui` in the shadcn way (built on the `radix-ui` package already installed).
- phoopers' English strings are not carried over: the French ones come from its `fr/common.json`, adapted to the project's wording (« système » is kept for a play, as in the phoopers UI).

## What is ported and how

phoopers' `apps/pwa/src` is read from a local clone, never from a dependency. Sizes are the non-test lines.

| phoopers                                                                                                                                                                                                                     | Here                              | Size   | Work                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editor/` pure logic: `mutations/`, `constraints`, `bounds`, `timelineGeometry`, `timelineScale`, `timelineScroll`, `pointer`, `entityName`, `lineups`, `editorShortcuts`, `shortcutGuards`, `inputModality` and their tests | `features/plays/editor/`          | ~2,000 | Copy, fix imports to `@hoopers-club/core/plays/engine`.                                                                                                                                   |
| `play2d/geometry/`, `transportMath`, `pathSymbols`, `branchTreeData` and tests                                                                                                                                               | `features/plays/view/`            | ~900   | Copy.                                                                                                                                                                                     |
| `play2d/` components: `Court`, `PlayCanvas`, `PlayView`, `TokenLayer`, `PathLayer`, `PlayerSymbol`, `PlaybackTransport`, `StepCaption`, `BranchTree`, contexts                                                               | `features/plays/view/`            | ~2,500 | Rewrite the Mantine parts (`Box`, `Group`, `ActionIcon`, `Slider`, `Text`, `Tooltip`) with Tailwind and the shared UI; keep the SVG and the `requestAnimationFrame` playback as they are. |
| `editor/` components: timeline, rows, bars, ruler, zoom, scrollbar, selection actions, issues, rename, create and clear dialogs, menus                                                                                       | `features/plays/editor/`          | ~5,000 | Same rewrite. Dialogs become `Dialog` / `AlertDialog`, menus `DropdownMenu`, popovers `Popover`.                                                                                          |
| `library/`, `mine/`, `home/`, `plays/PlayCard`                                                                                                                                                                               | `features/plays/plays-screen.tsx` | —      | Replaced by one list screen, as for posts.                                                                                                                                                |
| `plays/serialize`, `playsApi`, `supabase/`, `auth/`, `draft/`, `i18n/`, `app/`, `settings/`, `theme.ts`                                                                                                                      | —                                 | —      | Not ported.                                                                                                                                                                               |

## Decisions taken in this plan

- **Route names are French and follow the articles**: `/admin/systemes` (list), `/admin/systemes/nouveau`, `/admin/systemes/:id`. The navigation item is « Systèmes de jeu » in the « Contenus » section, for `editor` and above, like the articles.
- **One screen for create and edit.** A new play opens the editor on an empty court, with a lineup chosen in the create dialog as in phoopers (`lineups.ts`, `mutations/create.ts`). Nothing is stored until the first save, which posts the document, the title, the scope, the audience and the status in one request to the route action (`createPlay` or `updatePlay`). A new play is therefore never half-saved.
- **The form follows the posts form**: the three-tab `Callout` is cut down to two tabs, « Système » (title, court, extent) and « Publication et accès » (status, scope, « Visible par », with the `PublicationBadge`), open on « Système » for a new play and closed for an existing one. The editor and the save button stay below the tabs. The two panels stay mounted and a refused field opens its tab, as in the post form.
- **The editor state stays client-side** in the existing `EditorContextProvider` (a document and its undo history, as in phoopers). The route holds the saved version; saving sends `expectedVersion` and a stale one answers « modifié par une autre personne » (`conflict`). Leaving with unsaved changes asks first with an `AlertDialog` (React Router `useBlocker`), because there is no draft storage.
- **The issues of the engine** are shown by the issues button, as in phoopers, and a play with issues can be saved as a draft; the save with the status « Publié » answers `document_has_issues`, which the action turns into a toast naming the first issue.
- **Missing UI primitives** are added once, under `app/components/ui`, and reused: `dropdown-menu`, `popover`, `slider`, `radio-group`, `scroll-area`, each with a story or a test like the others.
- **The player is built once and reused** by the editor (preview and playback) and by plan 025 (public block), so it lives in `features/plays/view/` and knows nothing about forms or routes.
- **Tests are ported, not skipped.** The 21 phoopers component tests that render through `MantineProvider` are rewritten on the project's `render` and `findToast()`; the pure tests are copied as they are. Pointer and drag tests that jsdom cannot do keep the same fakes as phoopers.
- **Delivered in order, each section usable on its own**: the list and the metadata form first (a play can be created from a JSON-less empty document), then the player, then the editor on top of it.

## 1. Primitives and navigation

- Add the five UI primitives above, and `dropdown-menu` with the same destructive variant as the buttons.
- `adminPermissions` and `adminNavigation` get a `plays` item (« Systèmes de jeu », description for the dashboard) and `navigation.test.ts` is extended.

## 2. Library and routes

- `features/plays/plays-errors.ts`: French messages for each `PlayErrorCode` and denial reason, and `playActionError` (as `post-errors.ts`).
- `features/plays/plays-screen.tsx`: the list (title link `a.font-medium`, court and extent, status badge, scope and « Visible par » columns at 180px, updated date, actions column with duplicate and delete), the `SearchInput`, status and scope filters, `Pagination`, `HelpDialog` (« Aide sur les systèmes de jeu »).
- Routes `admin.systemes._index.tsx` (loader with `listPlaysForAdmin`, actions `delete` and `duplicate`), `admin.systemes.nouveau.tsx` and `admin.systemes.$id.tsx` (loaders `getNewPlayChoices` / `getPlayForEditing`, action `createPlay` / `updatePlay` / `deletePlay` / `duplicatePlay`, redirects with `?deleted=1`).
- `features/plays/play-form.tsx` with the two tabs and `form-values.ts`, kept in line with `post-form.tsx`.
- Tests: screen, form, errors and routes, in the style of `posts-screen.test.tsx` and `post-form.test.tsx`.

## 3. Player (`features/plays/view/`)

- Port of the geometry, the court, the tokens, the paths, the playback context and transport, the step caption and the branch tree, with their tests.
- `PlayView` takes a `Play` and nothing else: it is what the editor and the public block render.

## 4. Editor (`features/plays/editor/`)

- Port of the pure logic with its tests, then of the components: timeline, rows, bars, ruler, zoom and scroll, selection actions, rename, clear, create dialog, play menu, issues button.
- Keyboard shortcuts as in phoopers (guards for focused fields kept).
- Saving, conflict handling, the leave guard and the `useActionToast` feedback.

## 5. End-to-end and checks

- A Playwright spec `e2e/plays.spec.ts` (create, draw a keyframe, save, reload, play, duplicate, publish as a manager, delete), with a `e2e/support/cms-plays.ts` helper like `cms-posts.ts`.
- A manual pass in the browser on desktop and a narrow screen.

## Verification

- `pnpm lint`, `pnpm -r typecheck`, `pnpm test` and `pnpm test:e2e` pass. The PR body records the total passing and the tests added.
- In the browser: create a play, add players, keyframes, steps, a screen and a branch, save, reload, play it back, duplicate it, and as an editor of another scope confirm the play is neither listed nor reachable (404 or refusal).
