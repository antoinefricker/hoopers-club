# Plan 025 — Plays: public block, seed and documentation

Status: in progress

Source: the request to bring the play editor and the play library of [`antoinefricker/phoopers`](https://github.com/antoinefricker/phoopers) into HoopersClub. This is the last of three plans: [023](023-plays-engine-and-data-12-2026.md) built the engine and the data, [024](024-plays-administration-12-2026.md) the administration.

## Goal

An editor adds a **Système de jeu** block to a page or a post, picks one of the published plays they may see, and a visitor who may see that play watches it on the page: the court, the players, the transport (play, pause, step, scrub) and the variants. The demo has a sample play on the coaches page, and the module is documented.

## Out of scope

- A public page of its own for a play (`/systemes/:id`) and a public list of plays. A play is only shown through a block.
- Editing a play from the block editor: the block only picks.
- Embedding outside the site, exporting or printing a play.

## Backlog items it touches

- « A gallery can use an image of another scope » (Layouts): the new block has the same question for a play of another scope than the content. It is answered here for plays (see « Decisions ») and the gallery item stays open.
- The three items of the « Plays » section (English problem messages, save shortcut, end-of-play test) are not touched. The phoopers limitations that remain are moved to the backlog in section 4.

## Global constraints

- Branch `feat/025-plays-public-block`, cut from `feat/024-plays-administration` and not from `main`, because it needs the editor and the view of plan 024, which is not merged yet. The plan file is committed first as `docs: add plan 025 — Plays: public block, seed and documentation`, then one commit per top-level section.
- The server registers the block in `packages/core/src/layouts/blocks`; the web app registers its view and editor in `apps/pwa/app/features/layouts/block-ui.ts`. `registry.test.ts` checks that both list the same types.
- The block data is `{ playId }`. The play document is not copied into the block: a visitor always sees the play as saved, published and visible to them at that moment.
- Nothing from `apps/pwa` goes into `packages/core`. French-only text written inline. The UI rules of `CLAUDE.md` apply to the editor part.

## Decisions taken in this plan

- **Resolve at read time.** `resolve` calls `getPlayForViewer`: the block receives `{ play: { id, title, document } }`, or `{ play: null }` when the play is deleted, not published or out of the viewer's reach. A block with `play: null` renders nothing for a visitor.
- **Scope of the play against the content.** The block does not compare the scope of the play with the scope of the content when saving. The play's own audience and scope decide who sees it, and a viewer who cannot see it gets nothing. The editor picker only lists published plays the **author** may see. This differs from the gallery item on purpose: no data leaks, the worst case is an empty block.
- **Empty or missing play is allowed while editing**, like an empty gallery: `initialData` is `{ playId: null }`, and the editor shows « Choisissez un système ».
- **The view is the read-only player of plan 024** (`PlayView` with its transport and the branch tree), not a new component.

## 1. Block on the server (`packages/core`)

- `packages/core/src/layouts/blocks/play.ts`: `playBlock` with `dataSchema` (`z.strictObject({ playId: z.uuid().nullable() })`), `label` « Système de jeu », `initialData`, `imageIds: () => []`, and `resolve`.
- Register it in `builtInBlocks` and export `PlayData`.
- Tests: the schema, `resolve` for a published play, a draft, a restricted audience, a play of another scope, a deleted play, and `registry.test.ts`.

## 2. Block in the web app (`apps/pwa`)

- `features/layouts/blocks/play-view.tsx`: shows the play with the read-only player; nothing when `play` is null.
- `features/layouts/blocks/play-editor.tsx`: a picker (`NativeSelect`) over the published plays the author may see, with the current choice kept even if it is no longer listed, and a short preview of the title. The list comes from a small resource route, `/admin/systemes/choix` (editor role, `listPublishedPlaysForViewer`), that the picker loads with a fetcher, as the image picker loads `/admin/medias`: the page and post loaders stay untouched.
- Register both in `block-ui.ts`; add stories (`play-view.stories.tsx`, an entry in `block-editors.stories.tsx`) and tests like the gallery.
- Add the type to `allowedTypes` in the story fixtures.

## 3. Demo seed (`packages/seed`)

- A `plays.json` file with the sample play `horns` (from `packages/core/src/plays/samples`), with its scope, audience and status, and the `play` block of the seed (`{ type: 'play', minRole, play: <title> }`), looked up by title as galleries look images up by file name.
- Import, export and their tests (`import.test.ts`, `export.test.ts`) handle plays and the block.
- The coaches page (`coin-des-coachs/systemes`) of the demo gets the block, so the existing redirect `systemes` lands on a page that shows it. The demo end-to-end spec checks it renders.

## 4. Documentation

- `documentation/plays.md`: what a play is, the document, access (scope, audience, status), the editor, the block, and how to seed one.
- Update `documentation/kickoff.md` (modules) and `documentation/layouts.md` (the new block type) and the plans index and roadmap status.
- Move the phoopers limitations that still apply from its `limitations.md` to `documentation/backlog.md`, in the table format.

## Verification

- `pnpm lint`, `pnpm -r typecheck`, `pnpm test` and `pnpm test:e2e` pass. The PR body records the total passing and the tests added.
- In the browser: add the block to a page, pick a play, save, and as a visitor see it play; unpublish the play and see the block disappear for the visitor; as an editor of another scope, confirm the picker does not list it.
